import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const testDirectory = path.dirname(fileURLToPath(import.meta.url));

const repo = process.env.SIFUP_REPO_ROOT || path.resolve(testDirectory, '../..');
const serviceFile = process.env.SIFUP_SERVICE_UNDER_TEST || path.join(repo, 'src/lib/sifup-service.ts');
const serviceRequire = createRequire(path.join(repo, 'src/lib/sifup-service.ts'));
const ts = serviceRequire('typescript');
const compiled = ts.transpileModule(fs.readFileSync(serviceFile, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

function fixture() {
  const match = { id: 'test-match', date: '2026-10-06', time: '21:00', location: 'Test', monthKey: '2026-10', status: 'confirmed', weekLabel: 'Test', courtCost: 35000, courtPrepaid: true, totalCost: 35000, notes: '', matchFormat: 'clasico', squadTarget: 12 };
  const players = [
    { id: 'monthly', name: 'Mensual Test', nickname: 'Mensual', paymentPlan: 'perMatch', active: true },
    { id: 'guest', name: 'Galleta Test', nickname: 'Galleta', paymentPlan: 'perMatch', active: true },
  ];
  const data = { matches: [match], players, matchPlayers: [], results: [], monthlyPayments: [{ id: 'monthly-fee', playerId: 'monthly', monthKey: '2026-10', paymentStatus: 'paid', expectedAmount: 20000, amountPaid: 20000 }] };
  const repository = {
    getSifupData: async () => structuredClone(data),
    readBalanceRules: async () => [],
    savePlayer: async (player) => {
      const idx = data.players.findIndex((item) => item.id === player.id);
      if (idx >= 0) data.players[idx] = structuredClone(player);
      else data.players.push(structuredClone(player));
    },
    saveMatchPlayers: async (matchId, rows) => {
      assert.equal(matchId, match.id);
      data.matchPlayers = structuredClone(rows);
    },
    saveMatchWithPlayers: async (newMatch, rows) => {
      const idx = data.matches.findIndex((item) => item.id === newMatch.id);
      if (idx >= 0) data.matches[idx] = structuredClone(newMatch);
      else data.matches = [structuredClone(newMatch), ...data.matches];
      data.matchPlayers = structuredClone(rows);
    },
  };
  const fixtureModule = { exports: {} };
  const run = vm.runInThisContext(`(function(require,module,exports){${compiled}\n})`, { filename: serviceFile });
  // Load the real pure TypeScript dependencies; repository and cache stay isolated.
  const previousTsLoader = serviceRequire.extensions['.ts'];
  serviceRequire.extensions['.ts'] = (loaded, filename) => loaded._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, filename);
  try {
  run((name) => {
    if (name === 'server-only') return {};
    if (name === 'next/cache') return { revalidatePath() {} };
    if (name === './repository') return repository;
    return serviceRequire(name);
  }, fixtureModule, fixtureModule.exports);
  } finally {
    if (previousTsLoader) serviceRequire.extensions['.ts'] = previousTsLoader;
    else delete serviceRequire.extensions['.ts'];
  }
  return { data, service: fixtureModule.exports, matchId: match.id, repository };
}

function balancingFixture(goalkeeperIndexes = []) {
  const context = fixture();
  const { data, matchId, repository } = context;
  data.matches[0].matchFormat = '7x7';
  data.matches[0].squadTarget = 14;
  data.matchTeams = [];
  const scores = [20, 17, 16, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4];
  data.players = scores.map((score, index) => ({ id: `fixture-${index}`, name: `Fixture ${index + 1}`,
    nickname: '', paymentPlan: 'perMatch', active: true, isGoalkeeper: goalkeeperIndexes.includes(index) }));
  const targetRows = data.players.map((player, index) => ({ id: `target-${index}`, matchId,
    playerId: player.id, name: player.name, attendanceStatus: 'confirmed', team: 'none',
    whatsappOrder: index + 1, note: 'fixture manual', amountDue: 5000, amountPaid: index * 100,
    paymentStatus: 'unpaid', paidAt: null, paidDate: null, updatedAt: 'before' }));
  data.matchPlayers = [...targetRows];
  data.monthlyPayments = [];
  const combinations = (score, slots = 5) => {
    if (slots === 0) return score === 0 ? [] : null;
    for (const points of [4, 1, 0]) {
      const rest = combinations(score - points, slots - 1);
      if (rest !== null) return [points, ...rest];
    }
    return null;
  };
  const histories = scores.map(score => combinations(score));
  for (let game = 0; game < 5; game++) {
    const id = `fixture-history-${game}`;
    data.matches.push({ ...data.matches[0], id, date: `2026-09-0${game + 1}`, matchFormat: 'clasico', status: 'played' });
    data.results.push({ id: `result-${game}`, matchId: id, winner: 'A', scoreA: 1, scoreB: 0 });
    targetRows.forEach((row, index) => data.matchPlayers.push({ ...row, id: `history-${game}-${index}`,
      matchId: id, team: histories[index][game] === 4 ? 'A' : histories[index][game] === 1 ? 'B' : 'none' }));
  }
  for (const status of ['banca', 'out']) {
    const player = { ...data.players[0], id: `fixture-${status}`, name: `Fixture ${status}`, isGoalkeeper: true };
    data.players.push(player);
    data.matchPlayers.push({ ...targetRows[0], id: `target-${status}`, playerId: player.id,
      name: player.name, attendanceStatus: status, team: 'B', whatsappOrder: status === 'banca' ? 15 : 16 });
  }
  // Preserve the historical rows exactly like the real repository, without importing it.
  repository.saveMatchPlayers = async (id, rows) => {
    assert.equal(id, matchId);
    data.matchPlayers = [...data.matchPlayers.filter(row => row.matchId !== id), ...structuredClone(rows)];
  };
  return { ...context, scores, histories };
}

function closingFixture() {
  const context = balancingFixture([13]);
  const { data, matchId, repository } = context;
  Object.assign(data.matches[0], { notes: 'Preservar nota manual', time: '20:15', updatedAt: 'match-before' });
  data.matchPlayers.filter(row => row.matchId === matchId).forEach((row, index) => {
    row.team = row.attendanceStatus === 'confirmed' ? (index % 2 ? 'B' : 'A') : 'none';
  });
  let writes = 0;
  repository.saveMatch = async match => {
    writes++;
    data.matches[data.matches.findIndex(item => item.id === match.id)] = structuredClone(match);
  };
  return { ...context, writes: () => writes };
}

test('explicit roster closure preserves all data except native status/timestamp and reapplication is a no-op', async () => {
  const { data, service, matchId, repository, writes } = closingFixture();
  const before = structuredClone(data);
  const rankingBefore = await service.getPlayerStandings({ minPlayed: 0 });
  assert.equal(data.matches[0].status, 'confirmed'); // A full squad alone never closes it.
  const result = await service.closeMatchRoster({ matchId });
  assert.equal(result.match.id, matchId);
  assert.equal(result.match.status, 'roster_locked');
  assert.equal(result.rosterClosed, true);
  assert.equal(result.changed, true);
  assert.equal(result.confirmedCount, 14);
  assert.equal(result.squadTarget, 14);
  assert.equal(writes(), 1);
  const after = await repository.getSifupData();
  assert.equal(after.matches[0].status, 'roster_locked');
  assert.deepEqual({ ...after, matches: [{ ...after.matches[0], status: before.matches[0].status,
    updatedAt: before.matches[0].updatedAt }, ...after.matches.slice(1)] }, before);
  assert.deepEqual(await service.getPlayerStandings({ minPlayed: 0 }), rankingBefore);
  const repeated = await service.closeMatchRoster({ matchId });
  assert.equal(repeated.changed, false);
  assert.deepEqual(repeated.match, result.match);
  assert.deepEqual(data, after);
  assert.equal(writes(), 1);
});

test('explicit roster closure rejects missing/exact unknown ID, played/suspended and overflow without writing', async () => {
  const { data, service, matchId, writes } = closingFixture();
  for (const input of [{}, { matchId: '' }, { matchId: 'missing' }]) {
    const before = structuredClone(data);
    await assert.rejects(() => service.closeMatchRoster(input));
    assert.deepEqual(data, before);
  }
  for (const status of ['played', 'suspended']) {
    data.matches[0].status = status;
    const before = structuredClone(data);
    await assert.rejects(() => service.closeMatchRoster({ matchId }), /jugado|suspendido/);
    assert.deepEqual(data, before);
  }
  data.matches[0].status = 'confirmed';
  data.matchPlayers.find(row => row.id === 'target-banca').attendanceStatus = 'confirmed';
  const before = structuredClone(data);
  await assert.rejects(() => service.closeMatchRoster({ matchId }), /cupo/);
  assert.deepEqual(data, before); // No overflow moved to banca, no team/payment changes.
  assert.equal(writes(), 0);
});

test('explicit roster closure follows UI capacity constants without requiring a full or assigned squad', async () => {
  for (const [format, target] of [['clasico', 12], ['7x7', 14], ['rey_de_la_cancha', 18]]) {
    const { data, service, matchId } = closingFixture();
    Object.assign(data.matches[0], { status: 'open', matchFormat: format, squadTarget: undefined });
    data.matchPlayers = data.matchPlayers.filter(row => row.matchId !== matchId || row.whatsappOrder <= 2);
    data.matchPlayers.filter(row => row.matchId === matchId).forEach(row => { row.team = 'none'; });
    const result = await service.closeMatchRoster({ matchId });
    assert.equal(result.squadTarget, target);
    assert.equal(result.confirmedCount, 2);
    assert.equal(result.match.status, 'roster_locked');
  }
});

function renamingFixture() {
  const context = closingFixture();
  const { data, matchId, repository } = context;
  const player = data.players[0];
  Object.assign(player, { name: 'Ignacio Galaz', nickname: 'Ignacio', shortName: 'IGN', updatedAt: 'player-before' });
  Object.assign(data.matches[0], { status: 'roster_locked', matchFormat: 'clasico' });
  data.matchPlayers = data.matchPlayers.filter(row => row.playerId !== player.id || row.matchId === matchId);
  const current = data.matchPlayers.find(row => row.playerId === player.id);
  data.matchPlayers.find(row => row.matchId === matchId && row.team === 'B').team = 'A';
  Object.assign(current, { name: player.name, team: 'B', paymentStatus: 'paid', amountDue: 0, amountPaid: 0 });
  for (let index = 0; index < 5; index++) {
    const historyId = `rename-history-${index}`;
    data.matches.push({ ...data.matches[0], id: historyId, date: `2026-10-0${index + 1}`, status: 'played' });
    data.results.push({ matchId: historyId, winner: index < 3 ? 'A' : 'B' });
    data.matchPlayers.push({ ...current, id: `${historyId}-row`, matchId: historyId, team: 'A', note: `history-${index}` });
  }
  data.matchPlayers.push({ ...current, id: 'unlinked-name-only', matchId: 'rename-history-0', playerId: undefined, attendanceStatus: 'out' });
  data.players.push({ ...player, id: 'merged-source', name: 'Nacho', active: false });
  let writes = 0;
  repository.savePlayer = async (...args) => {
    assert.equal(args.length, 1); // Never pass guestName: no linking by a name selector.
    writes++;
    const [updated] = args;
    Object.assign(data.players.find(item => item.id === updated.id), updated);
    data.matchPlayers.filter(row => row.playerId === updated.id).forEach(row => {
      row.name = updated.name;
      row.updatedAt = updated.updatedAt;
    });
  };
  return { ...context, playerId: player.id, playerWrites: () => writes };
}

test('explicit player rename reuses official savePlayer, preserves history/roster/payments/teams and is idempotent', async () => {
  const { data, service, playerId, playerWrites } = renamingFixture();
  const before = structuredClone(data);
  const metrics = async () => (await service.getPlayerStandings({ minPlayed: 0, limit: 100 })).standings
    .map(record => ({ ...record, name: undefined, rank: undefined })).sort((a, b) => a.id.localeCompare(b.id));
  const rankingBefore = await metrics();
  const history = rankingBefore.find(item => item.id === playerId);
  assert.equal(history.points, 14);
  assert.equal(history.played, 5);
  assert.equal(history.wins, 3);
  assert.equal(history.losses, 2);
  const renamed = await service.renamePlayer({ playerId, name: 'Nacho Galaz' });
  assert.deepEqual(renamed, { playerId, name: 'Nacho Galaz', previousName: 'Ignacio Galaz', changed: true });
  const after = structuredClone(data);
  const normalized = structuredClone(after);
  for (const player of normalized.players) if (player.id === playerId) {
    const original = before.players.find(item => item.id === playerId);
    player.name = original.name;
    player.updatedAt = original.updatedAt;
  }
  for (const row of normalized.matchPlayers) if (row.playerId === playerId) {
    const original = before.matchPlayers.find(item => item.id === row.id);
    row.name = original.name;
    row.updatedAt = original.updatedAt;
  }
  assert.deepEqual(normalized, before); // EVERY other field, and all unrelated names, unchanged.
  assert.deepEqual(await metrics(), rankingBefore); // Ordinal ties may naturally sort by the new name.
  const readback = (await service.getPlayerStandings({ minPlayed: 0, limit: 100 })).standings.find(item => item.id === playerId);
  assert.equal(readback.name, 'Nacho Galaz');
  assert.equal(readback.points, 14);
  const repeated = await service.renamePlayer({ playerId, name: 'Nacho Galaz' });
  assert.equal(repeated.changed, false);
  assert.deepEqual(data, after);
  assert.equal(playerWrites(), 1);
});

test('explicit player rename rejects missing or unknown exact ID and invalid names without creating or merging', async () => {
  const { data, service, playerId, playerWrites } = renamingFixture();
  for (const input of [{ name: 'Nacho Galaz' }, { playerId: '', name: 'Nacho Galaz' },
    { playerId: ` ${playerId}`, name: 'Nacho Galaz' }, { playerId: 'missing', name: 'Nacho Galaz' },
    { playerId }, { playerId, name: '' }, { playerId, name: '  ' }, { playerId, name: ' Nacho Galaz ' }]) {
    const before = structuredClone(data);
    await assert.rejects(() => service.renamePlayer(input));
    assert.deepEqual(data, before);
  }
  assert.equal(playerWrites(), 0);
});

test('explicit player rename rejects conflicting identities or name-only scored history without changing points', async () => {
  for (const conflict of ['name-only-old', 'name-only-new', 'existing-player']) {
    const { data, service, playerId, playerWrites } = renamingFixture();
    if (conflict === 'existing-player') data.players[1].name = 'Nacho Galaz';
    else {
      const row = data.matchPlayers.find(item => item.id === 'unlinked-name-only');
      Object.assign(row, { attendanceStatus: 'confirmed', name: conflict === 'name-only-new' ? 'Nacho Galaz' : 'Ignacio Galaz' });
    }
    const before = structuredClone(data);
    await assert.rejects(() => service.renamePlayer({ playerId, name: 'Nacho Galaz' }), /ambiguo|historial/);
    assert.deepEqual(data, before);
    assert.equal(playerWrites(), 0);
  }
});

function rosterRoute(service, order = {}) {
  const filename = process.env.SIFUP_ROUTE_UNDER_TEST || path.join(repo, 'src/app/mcp/route.ts');
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const routeModule = { exports: {} };
  vm.runInThisContext(`(function(require,module,exports){${output}\n})`, { filename })((name) => {
    if (name === '@/lib/auth') return { authorizeMcp: req => req.headers.get('authorization') === 'Bearer fixture-admin' };
    if (name === '@/lib/sifup-service') return service;
    if (name === '@/lib/roster-order') return order;
    if (name === '@/lib/court-payment-service') return {};
    if (name === '@/lib/sifup-constants') return serviceRequire('./sifup-constants.ts');
    if (name === '@/lib/payment-receipt') return serviceRequire('./payment-receipt.ts');
    return serviceRequire(name);
  }, routeModule, routeModule.exports);
  return routeModule.exports;
}

test('explicit player rename MCP descriptor and auth preserve the current official transport', async () => {
  const { data, service, playerId, playerWrites } = renamingFixture();
  const route = rosterRoute(service);
  const localTestToken = 'fixture-admin';
  const request = (method, params, token = localTestToken) => new Request('http://localhost/mcp', {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream',
      authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  assert.equal((await route.POST(request('tools/list', {}, ''))).status, 401);
  assert.equal((await route.POST(request('tools/call', { name: 'rename_player', arguments: { playerId, name: 'Nacho Galaz' } }, 'wrong'))).status, 401);
  const listed = await (await route.POST(request('tools/list', {}))).json();
  const descriptor = listed.result.tools.find(tool => tool.name === 'rename_player');
  assert.ok(descriptor);
  assert.deepEqual(descriptor.inputSchema.required, ['playerId', 'name']);
  assert.deepEqual(Object.keys(descriptor.inputSchema.properties), ['playerId', 'name']);
  assert.equal(descriptor.annotations.idempotentHint, true);
  const missing = await (await route.POST(request('tools/call', { name: 'rename_player', arguments: { name: 'Nacho Galaz' } }))).json();
  assert.equal(missing.result.isError, true);
  assert.equal(playerWrites(), 0);
  const call = () => route.POST(request('tools/call', { name: 'rename_player', arguments: { playerId, name: 'Nacho Galaz' } }));
  const renamed = (await (await call()).json()).result.structuredContent;
  assert.equal(renamed.name, 'Nacho Galaz');
  assert.equal(renamed.playerId, playerId);
  assert.equal(renamed.changed, true);
  const readback = (await service.getPlayerStandings({ minPlayed: 0 })).standings.find(item => item.id === playerId);
  assert.equal(readback.name, 'Nacho Galaz');
  assert.equal(readback.points, 14);
  const repeated = (await (await call()).json()).result.structuredContent;
  assert.equal(repeated.changed, false);
  assert.equal(playerWrites(), 1);
  assert.equal(data.matches[0].status, 'roster_locked');
});

test('official MCP roster closure descriptor, authentication, readback and idempotence use the real SDK route', async () => {
  const { data, service, matchId, writes } = closingFixture();
  const route = rosterRoute(service);
  const localTestToken = 'fixture-admin';
  const request = (method, params, token = localTestToken) => new Request('http://localhost/mcp', {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream',
      authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  assert.equal((await route.POST(request('tools/list', {}, ''))).status, 401);
  assert.equal((await route.POST(request('tools/call', { name: 'close_match_roster', arguments: { matchId } }, 'wrong'))).status, 401);
  assert.equal(writes(), 0);
  const listed = await (await route.POST(request('tools/list', {}))).json();
  const descriptor = listed.result.tools.find(tool => tool.name === 'close_match_roster');
  assert.ok(descriptor);
  assert.deepEqual(descriptor.inputSchema.required, ['matchId']);
  assert.deepEqual(Object.keys(descriptor.inputSchema.properties), ['matchId']);
  assert.equal(descriptor.annotations.idempotentHint, true);
  const missing = await (await route.POST(request('tools/call', { name: 'close_match_roster', arguments: {} }))).json();
  assert.equal(missing.result.isError, true);
  assert.equal(writes(), 0);
  const before = structuredClone(data);
  const call = () => route.POST(request('tools/call', { name: 'close_match_roster', arguments: { matchId } }));
  const closed = (await (await call()).json()).result.structuredContent;
  assert.equal(closed.match.status, 'roster_locked');
  assert.equal(closed.changed, true);
  const second = (await (await call()).json()).result.structuredContent;
  assert.equal(second.changed, false);
  assert.deepEqual(second.match, closed.match);
  assert.equal(writes(), 1);
  assert.deepEqual(data.matchPlayers, before.matchPlayers);
  assert.deepEqual(data.monthlyPayments, before.monthlyPayments);
  assert.deepEqual(data.results, before.results);
  assert.equal((await route.GET()).status, 405);
  assert.equal((await route.DELETE()).status, 405);
});

function orderFixture() {
  const { data, matchId } = fixture();
  Object.assign(data.matches[0], { status: 'open', squadTarget: 14 });
  const confirmedOrders = [1, 12, 13, 2, 3, 4, 5, 6, 7, 8];
  data.matchPlayers = confirmedOrders.map((order, index) => ({ id: `row-${index}`, matchId,
    playerId: `player-${index}`, name: `Ordered ${index + 1}`, attendanceStatus: 'confirmed',
    whatsappOrder: order, team: index % 2 ? 'B' : 'A', amountDue: index * 100,
    amountPaid: index * 30, paymentStatus: 'promised', note: `manual-${index}`, updatedAt: 'preserve' }));
  data.players = data.matchPlayers.map(row => ({ id: row.playerId, name: row.name, paymentPlan: 'monthly', active: true }));
  data.monthlyPayments = [];
  data.matchPlayers.push(...['galleta', 'out', 'out'].map((status, index) => ({ ...data.matchPlayers[0],
    id: `excluded-${index}`, playerId: `excluded-player-${index}`, name: `Excluded ${index}`,
    attendanceStatus: status, whatsappOrder: index + 9 })));
  data.matchPlayers.push({ ...data.matchPlayers[0], id: 'other-match-row', matchId: 'other-match' });
  const wanted = data.matchPlayers.filter(row => row.matchId === matchId && row.attendanceStatus === 'confirmed').map(row => row.id);
  const queries = [];
  let failUpdate = 0;
  let updates = 0;
  const tx = async (parts, ...values) => {
    const query = parts.join('?').replace(/\s+/g, ' ').trim();
    queries.push(query);
    if (query === 'select status from matches where id = ? for update') {
      return data.matches.filter(match => match.id === values[0]).map(match => ({ status: match.status }));
    }
    if (query === 'select id, attendance_status, whatsapp_order from match_players where match_id = ? for update') {
      return data.matchPlayers.filter(row => row.matchId === values[0]).map(row => ({ id: row.id,
        attendance_status: row.attendanceStatus, whatsapp_order: row.whatsappOrder }));
    }
    assert.equal(query, 'update match_players set whatsapp_order = ? where match_id = ? and id = ?');
    updates++;
    if (failUpdate === updates) throw new Error('synthetic update failure');
    const row = data.matchPlayers.find(row => row.matchId === values[1] && row.id === values[2]);
    assert.ok(row);
    row.whatsappOrder = values[0];
    return [];
  };
  const sql = { begin: async callback => {
    const before = structuredClone(data);
    try { return await callback(tx); }
    catch (error) { Object.assign(data, before); throw error; }
  } };
  const load = (file, requireFn) => {
    const filename = path.join(process.env.SIFUP_ORDER_ROOT || repo, file);
    const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    const loaded = { exports: {} };
    vm.runInThisContext(`(function(require,module,exports){${output}\n})`, { filename })(requireFn, loaded, loaded.exports);
    return loaded.exports;
  };
  const actualRepository = load('src/lib/repository.ts', name => name === './db'
    ? { hasDatabaseUrl: () => true, getSql: () => sql } : {});
  const repository = { ...actualRepository, getSifupData: async () => structuredClone(data) };
  const service = load('src/lib/roster-order.ts', name => {
    if (name === './repository') return repository;
    if (name === './sifup-service') return { revalidateSifupViews() {} };
    if (name === 'next/cache') return { revalidatePath() {} };
    throw new Error(`Unexpected dependency ${name}`);
  });
  return { data, matchId, wanted, service, repository, queries, updates: () => updates,
    failAt: count => { failUpdate = count; } };
}

test('explicit roster order changes only whatsappOrder, preserves IDs and all metadata, and is a no-op on repeat', async () => {
  const { data, matchId, wanted, service, updates } = orderFixture();
  const before = structuredClone(data);
  const result = await service.reorderMatchRoster({ matchId, orderedMatchPlayerIds: wanted });
  assert.equal(result.changed, true);
  assert.deepEqual(result.orderedConfirmed.map(row => row.matchPlayerId), wanted);
  assert.deepEqual(result.orderedConfirmed.map(row => row.whatsappOrder), wanted.map((_, index) => index + 1));
  const normalized = structuredClone(data);
  for (const row of normalized.matchPlayers) row.whatsappOrder = before.matchPlayers.find(item => item.id === row.id).whatsappOrder;
  assert.deepEqual(normalized, before);
  assert.deepEqual(data.matchPlayers.filter(row => !wanted.includes(row.id)), before.matchPlayers.filter(row => !wanted.includes(row.id)));
  const after = structuredClone(data);
  const count = updates();
  assert.equal((await service.reorderMatchRoster({ matchId, orderedMatchPlayerIds: wanted })).changed, false);
  assert.equal(updates(), count);
  assert.deepEqual(data, after);
});

test('explicit roster order validates exact complete confirmed set in service and live locked repository', async () => {
  for (const invalid of ['empty', 'duplicate', 'missing', 'out', 'other-match', 'unknown', 'closed']) {
    const { data, matchId, wanted, service, repository, updates } = orderFixture();
    let ids = [...wanted];
    if (invalid === 'empty') ids = [];
    if (invalid === 'duplicate') ids[1] = ids[0];
    if (invalid === 'missing') ids.pop();
    if (invalid === 'out') ids[1] = 'excluded-1';
    if (invalid === 'other-match') ids[1] = 'other-match-row';
    if (invalid === 'unknown') ids[1] = 'unknown';
    if (invalid === 'closed') data.matches[0].status = 'roster_locked';
    const before = structuredClone(data);
    await assert.rejects(() => service.reorderMatchRoster({ matchId, orderedMatchPlayerIds: ids }));
    await assert.rejects(() => repository.reorderConfirmedMatchPlayers(matchId, ids));
    assert.equal(updates(), 0);
    assert.deepEqual(data, before);
  }
  const { data, matchId, wanted, service, repository, updates } = orderFixture();
  await assert.rejects(() => service.reorderMatchRoster({ orderedMatchPlayerIds: wanted }));
  await assert.rejects(() => service.reorderMatchRoster({ matchId: 'missing', orderedMatchPlayerIds: wanted }));
  const before = structuredClone(data);
  repository.getSifupData = async () => { const snapshot = structuredClone(data); data.matchPlayers[0].attendanceStatus = 'out'; return snapshot; };
  await assert.rejects(() => service.reorderMatchRoster({ matchId, orderedMatchPlayerIds: wanted }));
  before.matchPlayers[0].attendanceStatus = 'out';
  assert.deepEqual(data, before);
  assert.equal(updates(), 0);
});

test('explicit roster order transaction rolls back partial errors without delete/insert or repricing', async () => {
  const { data, matchId, wanted, service, failAt, queries } = orderFixture();
  const before = structuredClone(data);
  failAt(2);
  await assert.rejects(() => service.reorderMatchRoster({ matchId, orderedMatchPlayerIds: wanted }), /synthetic/);
  assert.deepEqual(data, before);
  assert.ok(queries.every(query => !/delete|insert|updated_at|amount_|payment|note|set attendance|set team/.test(query)));
});

test('explicit roster order summary has slots11-14 empty without Libre and keeps galleta/out separate', async () => {
  const { data, matchId, wanted, service } = orderFixture();
  await service.reorderMatchRoster({ matchId, orderedMatchPlayerIds: wanted });
  const { matchSummaryMessage } = serviceRequire('./whatsapp.ts');
  const text = matchSummaryMessage(data.matches[0], data.matchPlayers.filter(row => row.matchId === matchId), data.players, data.monthlyPayments);
  assert.doesNotMatch(text, /libre/i);
  for (let index = 1; index <= 10; index++) assert.match(text, new RegExp(`(?:^|\\n) *${index}· Ordered ${index}(?:\\n|$)`));
  for (let index = 11; index <= 14; index++) assert.match(text, new RegExp(`(?:^|\\n)${index}· *(?:\\n|$)`));
  assert.ok(text.indexOf('Ordered 10') < text.indexOf('Galletas abiertas'));
  assert.ok(text.indexOf('Galletas abiertas') < text.indexOf('Excluded 0'));
  assert.ok(text.indexOf('No pueden') < text.indexOf('Excluded 1'));
});

test('explicit roster order real SDK descriptor requires exact IDs and authenticates before writing', async () => {
  const { matchId, wanted, service, updates } = orderFixture();
  const route = rosterRoute({}, service);
  const token = 'fixture-admin';
  const request = (method, params, auth = token) => new Request('http://localhost/mcp', {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${auth}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  assert.equal((await route.POST(request('tools/list', {}, 'wrong'))).status, 401);
  assert.equal(updates(), 0);
  const listed = (await (await route.POST(request('tools/list', {}))).json()).result.tools;
  const descriptor = listed.find(tool => tool.name === 'reorder_match_roster');
  assert.deepEqual(descriptor.inputSchema.required, ['matchId', 'orderedMatchPlayerIds']);
  assert.deepEqual(Object.keys(descriptor.inputSchema.properties), ['matchId', 'orderedMatchPlayerIds']);
  assert.equal(descriptor.annotations.idempotentHint, true);
  const call = async args => (await (await route.POST(request('tools/call', { name: 'reorder_match_roster', arguments: args }))).json()).result;
  assert.equal((await call({ orderedMatchPlayerIds: wanted })).isError, true);
  assert.equal(updates(), 0);
  assert.equal((await call({ matchId, orderedMatchPlayerIds: wanted })).structuredContent.changed, true);
  assert.equal((await call({ matchId, orderedMatchPlayerIds: wanted })).structuredContent.changed, false);
});

for (const keepers of [[], [13], [12, 13]]) {
  test(`balanced teams use one effective ranking with ${keepers.length} confirmed goalkeepers, preserving pairs and data`, async (t) => {
    const { data, service, matchId, scores, histories } = balancingFixture(keepers);
    const before = structuredClone(data);
    const standingsBefore = await service.getPlayerStandings({ minPlayed: 0 });
    const result = await service.generateBalancedTeams({ matchId });
    assert.deepEqual([result.teams.A.length, result.teams.B.length, result.teams.none.length], [7, 7, 0]);
    const assigned = [...result.teams.A, ...result.teams.B];
    assert.equal(new Set(assigned.map(row => row.id)).size, 14);
    assert.ok(!result.messages.teams.includes('Fixture banca'));
    assert.ok(!result.messages.teams.includes('Fixture out'));
    if (keepers.length === 1) t.diagnostic(JSON.stringify({ syntheticOnly: true,
      goalkeeper: { name: 'Fixture 14', points: scores[13] },
      A: result.teams.A.map(row => row.name), B: result.teams.B.map(row => row.name) }));
    assert.deepEqual(assigned.map(row => row.id).sort(), Array.from({ length: 14 }, (_, i) => `target-${i}`).sort());
    // This fixture has at most five appearances, so recent and historical averages coincide.
    const ranked = histories.map((games, index) => {
      const played = games.filter(Boolean);
      const wins = games.filter(score => score === 4).length;
      const stars = Math.round(10 * (0.6 * 3 + 0.4 * (1 + 4 * wins / played.length)));
      return { index, stars, points: scores[index] };
    }).sort((a, b) => Number(keepers.includes(b.index)) - Number(keepers.includes(a.index))
      || b.stars - a.stars || b.points - a.points);
    // The versatile opponent of a lone keeper is the closest in ability.
    if (keepers.length === 1) {
      const gap = p => Math.abs(p.stars - ranked[0].stars);
      const closest = ranked.slice(1).sort((a, b) => gap(a) - gap(b))[0];
      ranked.splice(ranked.indexOf(closest), 1);
      ranked.splice(1, 0, closest);
    }
    const assignments = new Map(assigned.map(row => [row.id, row.team]));
    const totals = { A: 0, B: 0 };
    for (let i = 0; i < ranked.length; i += 2) {
      const first = assignments.get('target-' + ranked[i].index);
      const second = assignments.get('target-' + ranked[i + 1].index);
      assert.notEqual(first, second);
      assert.ok(totals[first] <= totals[second]);
      totals[first] += ranked[i].stars;
      totals[second] += ranked[i + 1].stars;
    }
    assert.deepEqual(await service.getPlayerStandings({ minPlayed: 0 }), standingsBefore);
    assert.deepEqual(data.players, before.players);
    assert.deepEqual(data.results, before.results);
    assert.deepEqual(data.monthlyPayments, before.monthlyPayments);
    for (const old of before.matchPlayers) {
      const actual = data.matchPlayers.find(row => row.id === old.id);
      if (old.matchId === matchId && old.attendanceStatus === 'confirmed') {
        assert.deepEqual({ ...actual, team: old.team, updatedAt: old.updatedAt }, old);
      } else assert.deepEqual(actual, old);
    }
    const second = await service.generateBalancedTeams({ matchId });
    assert.deepEqual(second.teams, result.teams);
  });
}

test('one goalkeeper with no scored history cannot turn thirteen field players into 8/6', async () => {
  const { data, service, matchId } = balancingFixture([13]);
  data.results = [];
  const result = await service.generateBalancedTeams({ matchId });
  assert.deepEqual([result.teams.A.length, result.teams.B.length], [7, 7]);
  assert.equal(result.teams.A.find(row => row.id === 'target-13')?.team, 'A');
});

test('team and bench cookie labels resolve the effective month roster, not global plan or stale notes', async () => {
  const { data, service, matchId } = balancingFixture([13]);
  const monthly = data.players[0];
  const guest = data.players[13];
  guest.paymentPlan = 'monthly'; // Global default cannot override an explicit per-match month.
  data.monthlyPayments = [
    { id: 'fee-monthly', playerId: monthly.id, monthKey: '2026-10', paymentStatus: 'unpaid', expectedAmount: 20000, amountPaid: 0 },
  ];
  data.matchPlayers.find(row => row.id === 'target-0').note = 'galleta antigua';
  data.matchPlayers.find(row => row.id === 'target-13').note = 'mensualidad antigua';
  const bench = data.matchPlayers.find(row => row.id === 'target-banca');
  const monthlyBench = { ...bench, id: 'monthly-bench', playerId: monthly.id, name: monthly.name + ' banca' };
  data.matchPlayers.push(monthlyBench);
  const before = structuredClone(data);
  const result = await service.generateBalancedTeams({ matchId });
  const read = await service.getMatchTeams({ matchId });
  assert.equal(result.messages.teams, read.messages.teams);
  const monthlyLine = result.messages.teams.split('\n').find(line => line.includes('#1 '));
  const guestLine = result.messages.teams.split('\n').find(line => line.includes('#14 '));
  assert.ok(monthlyLine && !monthlyLine.includes('🍪'));
  assert.ok(guestLine && guestLine.includes('🍪'));
  const summary = await service.getNextMatchSummary({ matchId });
  const benchLines = summary.messages.matchSummary.split('*Banca*')[1].split('❌')[0];
  assert.ok(benchLines.split('\n').find(line => line.includes('Fixture banca')).includes('🍪'));
  assert.ok(!benchLines.split('\n').find(line => line.includes(monthlyBench.name)).includes('🍪'));
  assert.deepEqual(data.monthlyPayments, before.monthlyPayments);
});

test('pending payment buckets separate match dates without changing balances or the legacy total', async () => {
  const { data, service } = fixture();
  data.matches = ['2026-09-29', '2026-10-27', '2026-11-03'].map(date => ({ ...data.matches[0], id: date, date, monthKey: '2020-01' }));
  data.matchPlayers = [...data.matches.map((match, index) => ({ id: `row-${index}`, matchId: match.id, name: `Guest ${index}`, amountDue: 5000, amountPaid: 1000, paymentStatus: 'unpaid' })), { id: 'unknown', matchId: 'missing', name: 'Unknown', amountDue: 5000, amountPaid: 0, paymentStatus: 'unpaid' }];
  const before = structuredClone(data);
  const result = await service.getPendingPayments({ monthKey: '2026-10' });
  assert.equal(result.totals.perMatch, 17000);
  assert.equal(result.totals.perMatchCurrent, 4000);
  assert.equal(result.totals.perMatchHistorical, 4000);
  assert.equal(result.totals.perMatchFuture, 4000);
  assert.equal(result.totals.perMatchUndated, 5000);
  assert.deepEqual(result.perMatchCurrent.map(row => row.date), ['2026-10-27']);
  assert.equal(result.perMatchPending.length, 4);
  assert.deepEqual(data, before);
  await assert.rejects(service.getPendingPayments({ monthKey: '2026-13' }));
});

test('monthly additions remain free, including explicit per-match tariff and repeated calls', async () => {
  const { data, service, matchId } = fixture();
  const input = { matchId, name: 'Mensual Test', attendanceStatus: 'confirmed', amountDue: 5000 };
  await service.addPlayerToMatch(input);
  const id = data.matchPlayers[0].id;
  await service.addPlayerToMatch(input);
  assert.equal(data.matchPlayers.length, 1);
  assert.equal(data.matchPlayers[0].id, id);
  assert.equal(data.matchPlayers[0].amountDue, 0);
  assert.equal(data.matchPlayers[0].paymentStatus, 'paid');
  assert.equal(data.monthlyPayments[0].amountPaid, 20000);
});

test('monthly existing rows lose stale debt on either incremental tool without touching others', async () => {
  for (const method of ['addPlayerToMatch', 'updateMatchPlayer']) {
    const { data, service, matchId } = fixture();
    await service.addPlayerToMatch({ matchId, name: 'Mensual Test' });
    await service.addPlayerToMatch({ matchId, name: 'Galleta Test', attendanceStatus: 'confirmed' });
    const other = structuredClone(data.matchPlayers[1]);
    Object.assign(data.matchPlayers[0], { amountDue: 5000, paymentStatus: 'unpaid', team: 'A', note: 'manual' });
    await service[method]({ matchId, name: 'Mensual Test', attendanceStatus: 'confirmed' });
    assert.equal(data.matchPlayers[0].amountDue, 0, method);
    assert.equal(data.matchPlayers[0].paymentStatus, 'paid', method);
    assert.equal(data.matchPlayers[0].team, 'A');
    assert.equal(data.matchPlayers[0].note, 'manual');
    assert.deepEqual(data.matchPlayers[1], other);
    assert.equal(data.matchPlayers.length, 2);
  }
});

test('monthly edits cannot create a second charge or invent a per-match payment', async () => {
  const { data, service, matchId } = fixture();
  await service.addPlayerToMatch({ matchId, name: 'Mensual Test' });
  for (let i = 0; i < 2; i++) {
    await service.updateMatchPlayer({ matchId, name: 'Mensual Test', attendanceStatus: 'confirmed', amountDue: 5000, paymentStatus: 'unpaid' });
  }
  assert.equal(data.matchPlayers.length, 1);
  assert.equal(data.matchPlayers[0].amountDue, 0);
  assert.equal(data.matchPlayers[0].amountPaid, 0);
  assert.equal(data.matchPlayers[0].paymentStatus, 'paid');
  assert.equal(data.monthlyPayments[0].amountPaid, 20000);
});

test('monthly normalization preserves an actual prior payment', async () => {
  const { data, service, matchId } = fixture();
  await service.addPlayerToMatch({ matchId, name: 'Mensual Test' });
  data.matchPlayers[0].amountPaid = 2500;
  await service.updateMatchPlayer({ matchId, name: 'Mensual Test', amountDue: 5000 });
  assert.equal(data.matchPlayers[0].amountDue, 0);
  assert.equal(data.matchPlayers[0].amountPaid, 2500);
});

test('confirmed guests owe 5000 once; paid amounts and teams survive repeated calls', async () => {
  const { data, service, matchId } = fixture();
  const input = { matchId, name: 'Galleta Test', attendanceStatus: 'confirmed' };
  await service.addPlayerToMatch(input);
  Object.assign(data.matchPlayers[0], { amountPaid: 5000, paymentStatus: 'paid', team: 'B' });
  const id = data.matchPlayers[0].id;
  await service.addPlayerToMatch(input);
  await service.updateMatchPlayer(input);
  assert.equal(data.matchPlayers.length, 1);
  assert.equal(data.matchPlayers[0].id, id);
  assert.equal(data.matchPlayers[0].amountDue, 5000);
  assert.equal(data.matchPlayers[0].amountPaid, 5000);
  assert.equal(data.matchPlayers[0].paymentStatus, 'paid');
  assert.equal(data.matchPlayers[0].team, 'B');
});

test('guest promotion from a free reserve uses 5000; an explicit free amount is respected', async () => {
  const { data, service, matchId } = fixture();
  await service.addPlayerToMatch({ matchId, name: 'Galleta Test', attendanceStatus: 'galleta', amountDue: 0 });
  await service.updateMatchPlayer({ matchId, name: 'Galleta Test', attendanceStatus: 'confirmed' });
  assert.equal(data.matchPlayers[0].amountDue, 5000);
  await service.updateMatchPlayer({ matchId, name: 'Galleta Test', amountDue: 0 });
  assert.equal(data.matchPlayers[0].amountDue, 0);
});

test('add_player_to_match reprices an out guest with a prior payment back to confirmed exactly like update_match_player: 5000 when omitted (payment kept, same id, retry stable), 0 when explicit, 3500 when explicit (retry preserves it)', async () => {
  for (const method of ['addPlayerToMatch', 'updateMatchPlayer']) {
    const { data, service, matchId } = fixture();
    await service.addPlayerToMatch({ matchId, name: 'Galleta Test', attendanceStatus: 'out' });
    Object.assign(data.matchPlayers[0], { amountPaid: 2000 });
    const rowId = data.matchPlayers[0].id;

    await service[method]({ matchId, name: 'Galleta Test', attendanceStatus: 'confirmed' });
    assert.equal(data.matchPlayers.length, 1, method);
    assert.equal(data.matchPlayers[0].id, rowId, method);
    assert.equal(data.matchPlayers[0].amountDue, 5000, method);
    assert.equal(data.matchPlayers[0].amountPaid, 2000, method);
    assert.equal(data.matchPlayers[0].paymentStatus, 'unpaid', method);

    await service[method]({ matchId, name: 'Galleta Test', attendanceStatus: 'confirmed' });
    assert.equal(data.matchPlayers.length, 1, method);
    assert.equal(data.matchPlayers[0].id, rowId, method);
    assert.equal(data.matchPlayers[0].amountDue, 5000, method);

    await service[method]({ matchId, name: 'Galleta Test', amountDue: 0 });
    assert.equal(data.matchPlayers[0].amountDue, 0, method);

    await service[method]({ matchId, name: 'Galleta Test', amountDue: 3500 });
    assert.equal(data.matchPlayers[0].amountDue, 3500, method);
    await service[method]({ matchId, name: 'Galleta Test', attendanceStatus: 'confirmed', amountDue: 3500 });
    assert.equal(data.matchPlayers.length, 1, method);
    assert.equal(data.matchPlayers[0].id, rowId, method);
    assert.equal(data.matchPlayers[0].amountDue, 3500, method);
  }
});

test('monthly membership applies only to the match month; paid monthly fallback is not fabricated', async () => {
  const { data, service, matchId } = fixture();
  data.monthlyPayments[0].monthKey = '2026-09';
  await service.addPlayerToMatch({ matchId, name: 'Mensual Test', attendanceStatus: 'confirmed' });
  assert.equal(data.matchPlayers[0].amountDue, 5000);
  assert.equal(data.players[0].paymentPlan, 'perMatch');
});

test('add_player_to_match: monthly players always owe 0 whether amountDue is omitted, zero, or a forced positive value', async () => {
  for (const amountDue of [undefined, 0, 5000, 12345]) {
    const { data, service, matchId } = fixture();
    const input = { matchId, name: 'Mensual Test', attendanceStatus: 'confirmed' };
    if (amountDue !== undefined) input.amountDue = amountDue;
    await service.addPlayerToMatch(input);
    assert.equal(data.matchPlayers[0].amountDue, 0, `amountDue input ${amountDue}`);
    assert.equal(data.matchPlayers[0].paymentStatus, 'paid', `amountDue input ${amountDue}`);
  }
});

test('add_player_to_match: a guest with an unresolved roster-unpaid monthly entry is still charged 0 (roster membership, not payment status, drives it)', async () => {
  const { data, service, matchId } = fixture();
  data.monthlyPayments[0].paymentStatus = 'unpaid';
  data.monthlyPayments[0].amountPaid = 0;
  await service.addPlayerToMatch({ matchId, name: 'Mensual Test', attendanceStatus: 'confirmed' });
  assert.equal(data.matchPlayers[0].amountDue, 0);
  assert.equal(data.matchPlayers[0].paymentStatus, 'paid');
});

test('add_player_to_match and update_match_player reject negative, fractional, NaN, and Infinity amountDue before persisting anything', async () => {
  for (const bad of [-1, 2.5, NaN, Infinity, -Infinity]) {
    const { data, service, matchId } = fixture();
    await assert.rejects(() => service.addPlayerToMatch({ matchId, name: 'Galleta Test', amountDue: bad }), `addPlayerToMatch amountDue=${bad}`);
    assert.equal(data.matchPlayers.length, 0, `addPlayerToMatch amountDue=${bad} must not write`);

    await service.addPlayerToMatch({ matchId, name: 'Galleta Test', attendanceStatus: 'confirmed' });
    await assert.rejects(() => service.updateMatchPlayer({ matchId, name: 'Galleta Test', amountDue: bad }), `updateMatchPlayer amountDue=${bad}`);
    await assert.rejects(() => service.updateMatchPlayer({ matchId, name: 'Galleta Test', amountPaid: bad }), `updateMatchPlayer amountPaid=${bad}`);
    assert.equal(data.matchPlayers[0].amountDue, 5000, `amountDue=${bad} must leave the row untouched`);
  }
});

test('add_player_to_match transitioning an already-listed guest to "out" clears debt/team but preserves a real prior payment, matches update_match_player, and survives retries', async () => {
  for (const method of ['addPlayerToMatch', 'updateMatchPlayer']) {
    const { data, service, matchId } = fixture();
    await service.addPlayerToMatch({ matchId, name: 'Galleta Test', attendanceStatus: 'confirmed', team: 'A' });
    Object.assign(data.matchPlayers[0], { amountPaid: 2000 });
    await service[method]({ matchId, name: 'Galleta Test', attendanceStatus: 'out' });
    await service[method]({ matchId, name: 'Galleta Test', attendanceStatus: 'out' });
    const row = data.matchPlayers[0];
    assert.equal(row.amountDue, 0, method);
    assert.equal(row.amountPaid, 2000, method);
    assert.equal(row.team, 'none', method);
    assert.equal(row.paymentStatus, 'paid', method);
    assert.equal(row.note, 'No puede', method);
  }
});

test('add_player_to_match: retrying via a nickname alias resolves to the same existing player and row instead of duplicating it', async () => {
  const { data, service, matchId } = fixture();
  await service.addPlayerToMatch({ matchId, name: 'Galleta Test', attendanceStatus: 'confirmed' });
  const rowId = data.matchPlayers[0].id;
  const playerId = data.matchPlayers[0].playerId;
  await service.addPlayerToMatch({ matchId, name: 'Galleta', attendanceStatus: 'confirmed' });
  assert.equal(data.matchPlayers.length, 1);
  assert.equal(data.matchPlayers[0].id, rowId);
  assert.equal(data.matchPlayers[0].playerId, playerId);
});

test('add_player_to_match: a new guest row rejects invalid amountDue at the service boundary even when the player would be monthly', async () => {
  const { data, service, matchId } = fixture();
  await assert.rejects(() => service.addPlayerToMatch({ matchId, name: 'Mensual Test', amountDue: -5000 }));
  assert.equal(data.matchPlayers.length, 0);
});

test('resolveMatch: an unknown matchId never falls back to the next match for reads or writes', async () => {
  const { service, matchId } = fixture();
  await assert.rejects(() => service.addPlayerToMatch({ matchId: `${matchId}-does-not-exist`, name: 'Galleta Test' }));
  await assert.rejects(() => service.getNextMatchSummary({ matchId: `${matchId}-does-not-exist` }));
});

test('find_player exposes effectivePaymentPlan/monthKey driven by the roster for an explicit matchId, date, or monthKey, and never silently resolves an unknown matchId', async () => {
  const { service, matchId } = fixture();

  const byMatchId = await service.findPlayer({ query: 'Mensual', matchId });
  assert.equal(byMatchId.effectiveContext.monthKey, '2026-10');
  assert.equal(byMatchId.matches[0].effectivePaymentPlan, 'monthly');
  assert.equal(byMatchId.matches[0].effectiveSource, 'roster');

  const byDate = await service.findPlayer({ query: 'Mensual', date: '2026-10-06' });
  assert.equal(byDate.effectiveContext.monthKey, '2026-10');
  assert.equal(byDate.matches[0].effectivePaymentPlan, 'monthly');

  // Another month with no roster snapshot at all: falls back to the player's global
  // paymentPlan, which the fixture sets to 'perMatch' for both players.
  const otherMonth = await service.findPlayer({ query: 'Mensual', monthKey: '2026-09' });
  assert.equal(otherMonth.matches[0].effectivePaymentPlan, 'perMatch');
  assert.equal(otherMonth.matches[0].effectiveSource, 'global');

  await assert.rejects(() => service.findPlayer({ query: 'Mensual', matchId: `${matchId}-does-not-exist` }));
  await assert.rejects(() => service.findPlayer({ query: 'Mensual', date: 'not-a-date' }));
  await assert.rejects(() => service.findPlayer({ query: 'Mensual', monthKey: 'not-a-month' }));
  // Calendar roundtrip, not just a digit-shaped regex: Feb 30 and month 13 don't exist.
  await assert.rejects(() => service.findPlayer({ query: 'Mensual', date: '2026-02-30' }));
  await assert.rejects(() => service.findPlayer({ query: 'Mensual', date: '2026-13-01' }));
  await assert.rejects(() => service.findPlayer({ query: 'Mensual', monthKey: '2026-99' }));
  await assert.rejects(() => service.findPlayer({ query: 'Mensual', monthKey: '2026-00' }));
});

test('find_player and the match summary payload agree on effectivePaymentPlan for the same player and month', async () => {
  const { service, matchId } = fixture();
  await service.addPlayerToMatch({ matchId, name: 'Mensual Test', attendanceStatus: 'confirmed' });

  const summary = await service.getNextMatchSummary({ matchId });
  const rowInSummary = summary.players.all.find((row) => row.name === 'Mensual Test');
  const found = await service.findPlayer({ query: 'Mensual', matchId });

  assert.equal(rowInSummary.effectivePaymentPlan, 'monthly');
  assert.equal(found.matches[0].effectivePaymentPlan, 'monthly');
});

test('a stored match.monthKey desynced from match.date is normalized from date everywhere: add/update/find/summary all see the October roster', async () => {
  const { data, service, matchId } = fixture();
  // Simulate stale/corrupted storage: date stays 2026-10-06 (October roster has
  // the monthly player), but the stored monthKey wrongly says September.
  data.matches[0].monthKey = '2026-09';

  await service.addPlayerToMatch({ matchId, name: 'Mensual Test', attendanceStatus: 'confirmed' });
  assert.equal(data.matchPlayers[0].amountDue, 0, 'addPlayerToMatch must follow the date-derived month');

  await service.updateMatchPlayer({ matchId, name: 'Mensual Test', amountDue: 5000, attendanceStatus: 'confirmed' });
  assert.equal(data.matchPlayers[0].amountDue, 0, 'updateMatchPlayer must follow the date-derived month too');

  const found = await service.findPlayer({ query: 'Mensual', matchId });
  assert.equal(found.effectiveContext.monthKey, '2026-10');
  assert.equal(found.matches[0].effectivePaymentPlan, 'monthly');

  const summary = await service.getNextMatchSummary({ matchId });
  assert.equal(summary.match.monthKey, '2026-10', 'the summary payload must expose the normalized monthKey');
  const rowInSummary = summary.players.all.find((row) => row.name === 'Mensual Test');
  assert.equal(rowInSummary.effectivePaymentPlan, 'monthly');
});

test('setMonthlyRoster respects linked IDs before matching names or aliases when cancelling balances', async () => {
  const { data, service, repository, matchId } = fixture();
  const row = { matchId, name: 'Mensual Test', attendanceStatus: 'confirmed', amountDue: 5000, amountPaid: 0, note: '' };
  data.players[0].nickname = 'Mensual, Nico';
  data.players[1].nickname = 'Nico';
  data.matchPlayers = [
    { ...row, id: 'other', playerId: 'guest' },
    { ...row, id: 'own', playerId: 'monthly', name: 'Nombre anterior' },
    { ...row, id: 'alias', name: 'Mensual' },
    { ...row, id: 'shared', name: 'Nico' },
    { ...row, id: 'partial', name: 'Mensu' },
  ];
  let changed;
  repository.applyRosterChange = async ({ rowUpdates }) => { changed = rowUpdates.map(item => item.id); };
  await service.setMonthlyRoster({ playerId: 'monthly', monthKey: '2026-10', monthly: true, cancelGalletas: true });
  assert.deepEqual(changed, ['own', 'alias']);
});

test('setMonthlyRoster and registerMonthlyPayment reject a malformed monthKey (wrong separator or out-of-range month) instead of writing', async () => {
  const { data, service } = fixture();
  await assert.rejects(() => service.setMonthlyRoster({ name: 'Galleta Test', monthly: true, monthKey: '2026/10' }));
  await assert.rejects(() => service.setMonthlyRoster({ name: 'Galleta Test', monthly: true, monthKey: '2026-99' }));
  await assert.rejects(() => service.setMonthlyRoster({ name: 'Galleta Test', monthly: true, monthKey: '2026-00' }));
  assert.equal(data.monthlyPayments.length, 1);
  await assert.rejects(() => service.registerMonthlyPayment({ name: 'Mensual Test', monthKey: 'bogus' }));
});

test('assertValidAmount rejects values above Number.MAX_SAFE_INTEGER', async () => {
  const { data, service, matchId } = fixture();
  await assert.rejects(() => service.addPlayerToMatch({ matchId, name: 'Galleta Test', amountDue: Number.MAX_SAFE_INTEGER + 2 }));
  assert.equal(data.matchPlayers.length, 0);
});

test('MCP contract: add_player_to_match.amountDue is a real zod schema — optional, 0 and positive allowed, negative/fractional/non-finite rejected, JSON schema has minimum:0 with no exclusiveMinimum', async () => {
  const routeFile = path.join(repo, 'src/app/mcp/route.ts');
  const routeCompiled = ts.transpileModule(fs.readFileSync(routeFile, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  // createServer() isn't exported by route.ts; expose it only inside this compiled
  // in-memory copy (the real file on disk is never touched).
  const patchedRouteCompiled = `${routeCompiled}\nif (typeof createServer === "function") { exports.__createServerForTest = createServer; }\n`;

  class FakeMcpServer {
    constructor(opts) { this.opts = opts; this.tools = new Map(); }
    registerTool(name, config, handler) { this.tools.set(name, { config, handler }); }
  }
  class FakeTransport {}
  const noopToolStub = new Proxy({}, { get: () => async () => ({}) });

  const routeModule = { exports: {} };
  const runRoute = vm.runInThisContext(`(function(require,module,exports){${patchedRouteCompiled}\n})`, { filename: routeFile });
  runRoute((name) => {
    if (name === '@modelcontextprotocol/sdk/server/mcp.js') return { McpServer: FakeMcpServer };
    if (name === '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js') return { WebStandardStreamableHTTPServerTransport: FakeTransport };
    if (name === 'zod') return serviceRequire('zod');
    if (name === '@/lib/sifup-service' || name === '@/lib/court-payment-service' || name === '@/lib/roster-order') return noopToolStub;
    if (name === '@/lib/sifup-constants') return { PER_MATCH_AMOUNT: 5000, PUBLIC_BASE_URL: 'https://example.test' };
    if (name === '@/lib/auth') return { authorizeMcp: () => false };
    return serviceRequire(name);
  }, routeModule, routeModule.exports);

  const createServerForTest = routeModule.exports.__createServerForTest;
  assert.equal(typeof createServerForTest, 'function');
  const server = createServerForTest();
  const tool = server.tools.get('add_player_to_match');
  assert.ok(tool, 'add_player_to_match must be registered');

  const amountDueSchema = tool.config.inputSchema.amountDue;
  assert.equal(amountDueSchema.safeParse(undefined).success, true);
  assert.equal(amountDueSchema.safeParse(0).success, true);
  assert.equal(amountDueSchema.safeParse(5000).success, true);
  assert.equal(amountDueSchema.safeParse(-1).success, false);
  assert.equal(amountDueSchema.safeParse(2.5).success, false);
  assert.equal(amountDueSchema.safeParse(NaN).success, false);
  assert.equal(amountDueSchema.safeParse(Infinity).success, false);

  const { z } = serviceRequire('zod');
  const jsonSchema = z.toJSONSchema(amountDueSchema.unwrap());
  assert.equal(jsonSchema.minimum, 0);
  assert.equal('exclusiveMinimum' in jsonSchema, false);

  const provisionalGuestSchema = tool.config.inputSchema.provisionalGuest;
  assert.ok(provisionalGuestSchema, 'provisionalGuest must be registered');
  assert.equal(provisionalGuestSchema.safeParse(undefined).success, true);
  assert.equal(provisionalGuestSchema.safeParse(true).success, true);
  assert.equal(provisionalGuestSchema.safeParse(false).success, true);
  assert.equal(provisionalGuestSchema.safeParse('true').success, false);
  assert.equal(provisionalGuestSchema.safeParse(1).success, false);
  assert.equal(typeof provisionalGuestSchema.description, 'string');
  assert.ok(provisionalGuestSchema.description.length > 0);

  // Test exact resolution: provisionalGuest exact resolution does not match Cooper and is distinct from Hans.
  const playersForFuzzyCheck = [
    { id: 'player-cooper', name: 'Cooper', nickname: 'Cooper', paymentPlan: 'perMatch', active: true },
    { id: 'player-hans', name: 'Hans', nickname: 'Hans', paymentPlan: 'perMatch', active: true },
  ];
  const { service } = fixture();
  const exactCooperMatch = playersForFuzzyCheck.filter((p) => service.normalizeName(p.name) === service.normalizeName('H galleta cooper'));
  assert.equal(exactCooperMatch.length, 0, 'Exact normalized name must not match Cooper');
  const exactHansMatch = playersForFuzzyCheck.filter((p) => service.normalizeName(p.name) === service.normalizeName('H galleta cooper'));
  assert.equal(exactHansMatch.length, 0, 'Exact normalized name must not match Hans');
});

test('shared isMonthlyMatchRow: roster is canonical for known players; a stale "mensualidad" note only applies to unresolved rows', async () => {
  const previousTsLoader = serviceRequire.extensions['.ts'];
  serviceRequire.extensions['.ts'] = (loaded, filename) => loaded._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, filename);
  let isMonthlyMatchRow;
  try {
    isMonthlyMatchRow = serviceRequire('./store').isMonthlyMatchRow;
  } finally {
    if (previousTsLoader) serviceRequire.extensions['.ts'] = previousTsLoader;
    else delete serviceRequire.extensions['.ts'];
  }

  const players = [
    { id: 'monthly', name: 'Mensual Test', nickname: 'Mensual', paymentPlan: 'perMatch', active: true },
    { id: 'guest', name: 'Galleta Test', nickname: 'Galleta', paymentPlan: 'perMatch', active: true },
  ];
  const monthlyPayments = [{ id: 'fee', playerId: 'monthly', monthKey: '2026-10', paymentStatus: 'paid', expectedAmount: 20000, amountPaid: 20000 }];

  const knownMonthlyRow = { playerId: 'monthly', name: 'Mensual Test', note: '' };
  assert.equal(isMonthlyMatchRow(knownMonthlyRow, players, '2026-10', monthlyPayments), true);

  // Known player, roster says galleta (unpaid) this month, but a stale note says
  // "mensualidad": the roster must win, not the note (this was the bug being fixed).
  const staleNoteRow = { playerId: 'guest', name: 'Galleta Test', note: 'mensualidad (nota vieja)' };
  assert.equal(isMonthlyMatchRow(staleNoteRow, players, '2026-10', monthlyPayments), false);

  // Unresolved row (no known player): the note is the only fallback signal.
  const unknownWithNoteRow = { playerId: undefined, name: 'Invitado Desconocido', note: 'mensualidad' };
  assert.equal(isMonthlyMatchRow(unknownWithNoteRow, players, '2026-10', monthlyPayments), true);
  const unknownWithoutNoteRow = { playerId: undefined, name: 'Invitado Desconocido', note: '' };
  assert.equal(isMonthlyMatchRow(unknownWithoutNoteRow, players, '2026-10', monthlyPayments), false);
});

test('provisionalGuest creates independent player "H galleta cooper" without fuzzy-matching Cooper or Hans; preserves Cooper monthly and Hans perMatch rows, fees, teams, notes, match squadTarget 12 and date format', async () => {
  const { data, service, matchId } = fixture();
  assert.equal(data.matches[0].squadTarget, 12);
  const originalDate = data.matches[0].date;

  const cooper = { id: 'player-cooper', name: 'Cooper', nickname: 'Cooper', paymentPlan: 'perMatch', active: true };
  const hans = { id: 'player-hans', name: 'Hans', nickname: 'Hans', paymentPlan: 'perMatch', active: true };
  data.players.push(cooper, hans);
  data.monthlyPayments.push({
    id: 'monthly-cooper',
    playerId: 'player-cooper',
    monthKey: '2026-10',
    paymentStatus: 'paid',
    expectedAmount: 20000,
    amountPaid: 20000,
  });

  const cooperRow = {
    id: 'mp-cooper',
    matchId,
    playerId: 'player-cooper',
    name: 'Cooper',
    phone: '111',
    attendanceStatus: 'confirmed',
    paymentStatus: 'paid',
    amountDue: 0,
    amountPaid: 0,
    note: 'mensualidad',
    team: 'A',
    whatsappOrder: 1,
    goals: 0,
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-01T00:00:00.000Z',
  };
  const hansRow = {
    id: 'mp-hans',
    matchId,
    playerId: 'player-hans',
    name: 'Hans',
    phone: '222',
    attendanceStatus: 'confirmed',
    paymentStatus: 'paid',
    amountDue: 5000,
    amountPaid: 5000,
    note: 'pagado Hans',
    team: 'B',
    whatsappOrder: 2,
    goals: 1,
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-01T00:00:00.000Z',
  };
  data.matchPlayers = [structuredClone(cooperRow), structuredClone(hansRow)];

  await service.addPlayerToMatch({
    matchId,
    name: 'H galleta cooper',
    provisionalGuest: true,
  });

  const guestPlayer = data.players.find((p) => p.name === 'H galleta cooper');
  assert.ok(guestPlayer, 'Independent player must be created in data.players');
  assert.notEqual(guestPlayer.id, 'player-cooper');
  assert.notEqual(guestPlayer.id, 'player-hans');
  assert.equal(guestPlayer.paymentPlan, 'perMatch');

  const guestRow = data.matchPlayers.find((r) => r.name === 'H galleta cooper');
  assert.ok(guestRow, 'Guest row must exist in data.matchPlayers');
  assert.equal(guestRow.playerId, guestPlayer.id);
  assert.equal(guestRow.attendanceStatus, 'galleta');
  assert.equal(guestRow.amountDue, 5000);
  assert.equal(guestRow.amountPaid, 0);
  assert.equal(guestRow.paymentStatus, 'unpaid');

  const foundCooperRow = data.matchPlayers.find((r) => r.id === 'mp-cooper');
  assert.deepEqual(foundCooperRow, cooperRow);
  const foundHansRow = data.matchPlayers.find((r) => r.id === 'mp-hans');
  assert.deepEqual(foundHansRow, hansRow);
  assert.equal(data.monthlyPayments.find((m) => m.playerId === 'player-cooper')?.amountPaid, 20000);

  assert.equal(data.matches[0].squadTarget, 12);
  assert.equal(data.matches[0].date, originalDate);
});

test('provisionalGuest supports explicit waitlist status and explicit amountDue 3500', async () => {
  const { data, service, matchId } = fixture();
  await service.addPlayerToMatch({
    matchId,
    name: 'H galleta cooper',
    provisionalGuest: true,
    attendanceStatus: 'waitlist',
    amountDue: 3500,
  });

  const guestRow = data.matchPlayers.find((r) => r.name === 'H galleta cooper');
  assert.ok(guestRow);
  assert.equal(guestRow.attendanceStatus, 'waitlist');
  assert.equal(guestRow.amountDue, 3500);
  assert.equal(guestRow.amountPaid, 0);
  assert.equal(guestRow.paymentStatus, 'unpaid');
});

test('provisionalGuest retry preserves same identity, row, amountDue, team, and prior payment 1000 without duplicating rows or players', async () => {
  const { data, service, matchId } = fixture();
  await service.addPlayerToMatch({
    matchId,
    name: 'H galleta cooper',
    provisionalGuest: true,
    team: 'A',
  });

  assert.equal(data.matchPlayers.length, 1);
  const guestRow = data.matchPlayers[0];
  const originalRowId = guestRow.id;
  const originalPlayerId = guestRow.playerId;

  guestRow.amountPaid = 1000;
  guestRow.note = 'Pago parcial';

  const playersCountBefore = data.players.length;

  await service.addPlayerToMatch({
    matchId,
    name: 'H galleta cooper',
    provisionalGuest: true,
  });

  assert.equal(data.players.length, playersCountBefore);
  assert.equal(data.matchPlayers.length, 1);

  const updatedRow = data.matchPlayers[0];
  assert.equal(updatedRow.id, originalRowId);
  assert.equal(updatedRow.playerId, originalPlayerId);
  assert.equal(updatedRow.amountPaid, 1000);
  assert.equal(updatedRow.amountDue, 5000);
  assert.equal(updatedRow.team, 'A');
  assert.equal(updatedRow.note, 'Pago parcial');
  assert.equal(updatedRow.attendanceStatus, 'galleta');
});

test('failure in saveMatchPlayers after successful savePlayer reuses exact identity on retry without duplicating players', async () => {
  const { data, service, matchId, repository } = fixture();

  let failOnce = true;
  const originalSaveMatchPlayers = repository.saveMatchPlayers;
  repository.saveMatchPlayers = async (mId, rows) => {
    if (failOnce) {
      failOnce = false;
      throw new Error('Simulated saveMatchPlayers failure');
    }
    return originalSaveMatchPlayers(mId, rows);
  };

  await assert.rejects(
    () => service.addPlayerToMatch({ matchId, name: 'H galleta cooper', provisionalGuest: true }),
    { message: 'Simulated saveMatchPlayers failure' }
  );

  const playersAfterFail = data.players.filter((p) => p.name === 'H galleta cooper');
  assert.equal(playersAfterFail.length, 1, 'Player was created by savePlayer before match players failed');

  await service.addPlayerToMatch({ matchId, name: 'H galleta cooper', provisionalGuest: true });

  const playersAfterRetry = data.players.filter((p) => p.name === 'H galleta cooper');
  assert.equal(playersAfterRetry.length, 1, 'Retry must reuse exact identity and not duplicate the player');
  assert.equal(data.matchPlayers.length, 1);
  assert.equal(data.matchPlayers[0].playerId, playersAfterFail[0].id);
});

test('provisionalGuest rejects attendanceStatus confirmed before persisting anything', async () => {
  const { data, service, matchId } = fixture();
  const playersCountBefore = data.players.length;
  const rowsCountBefore = data.matchPlayers.length;

  await assert.rejects(
    () => service.addPlayerToMatch({ matchId, name: 'H galleta cooper', provisionalGuest: true, attendanceStatus: 'confirmed' }),
    (err) => {
      assert.match(err.message, /confirmed/i);
      return true;
    }
  );

  assert.equal(data.players.length, playersCountBefore, 'No new player must be persisted');
  assert.equal(data.matchPlayers.length, rowsCountBefore, 'No new row must be persisted');
});

test('exact name row collision linked to Cooper or Hans rejects without writing', async () => {
  const { data, service, matchId } = fixture();
  data.matchPlayers.push({
    id: 'mp-corrupt',
    matchId,
    playerId: 'player-cooper',
    name: 'H galleta cooper',
    phone: '',
    attendanceStatus: 'galleta',
    paymentStatus: 'unpaid',
    amountDue: 5000,
    amountPaid: 0,
    note: '',
    team: 'none',
    whatsappOrder: 1,
  });

  const playersCountBefore = data.players.length;
  const originalRows = structuredClone(data.matchPlayers);

  await assert.rejects(
    () => service.addPlayerToMatch({ matchId, name: 'H galleta cooper', provisionalGuest: true }),
    (err) => {
      assert.match(err.message, /colisi[oó]n/i);
      return true;
    }
  );

  assert.equal(data.players.length, playersCountBefore, 'Must not persist new player on collision');
  assert.deepEqual(data.matchPlayers, originalRows, 'Match players must remain unmodified on collision');
});

test('provisionalGuest rejects player with perMatch global plan who is in monthly roster for the match month', async () => {
  const { data, service, matchId } = fixture();
  const targetGuest = { id: 'player-guest-roster', name: 'Invitado Especial', nickname: 'Invitado', paymentPlan: 'perMatch', active: true };
  data.players.push(targetGuest);
  data.monthlyPayments.push({
    id: 'monthly-guest',
    playerId: 'player-guest-roster',
    monthKey: '2026-10',
    paymentStatus: 'unpaid',
    expectedAmount: 20000,
    amountPaid: 0,
  });

  const playersBefore = data.players.length;
  await assert.rejects(
    () => service.addPlayerToMatch({ matchId, name: 'Invitado Especial', provisionalGuest: true }),
    (err) => {
      assert.match(err.message, /roster mensual|colisi[oó]n/i);
      return true;
    }
  );
  assert.equal(data.players.length, playersBefore, 'Must not create or modify players on collision');
  assert.equal(data.matchPlayers.length, 0, 'Must not create match player rows');
});

test('linked provisional confirmed by match closure is preserved on retry without attendanceStatus, and rejects demotion', async () => {
  const { data, service, matchId } = fixture();
  const guest = { id: 'player-h-galleta-cooper', name: 'H galleta cooper', nickname: 'H', paymentPlan: 'perMatch', active: true };
  data.players.push(guest);
  data.matchPlayers.push({
    id: 'mp-provisional-1',
    matchId,
    playerId: guest.id,
    name: 'H galleta cooper',
    phone: '',
    attendanceStatus: 'confirmed',
    paymentStatus: 'paid',
    amountDue: 5000,
    amountPaid: 5000,
    note: 'confirmado en cierre',
    team: 'A',
    whatsappOrder: 1,
    goals: 0,
  });

  // Retry without attendanceStatus: keeps confirmed and preserved amount
  await service.addPlayerToMatch({ matchId, name: 'H galleta cooper', provisionalGuest: true });
  assert.equal(data.matchPlayers.length, 1);
  assert.equal(data.matchPlayers[0].attendanceStatus, 'confirmed');
  assert.equal(data.matchPlayers[0].amountDue, 5000);
  assert.equal(data.matchPlayers[0].amountPaid, 5000);
  assert.equal(data.matchPlayers[0].team, 'A');

  // Attempted demotion: rejects before persisting
  await assert.rejects(
    () => service.addPlayerToMatch({ matchId, name: 'H galleta cooper', provisionalGuest: true, attendanceStatus: 'waitlist' }),
    (err) => {
      assert.match(err.message, /confirmado/i);
      return true;
    }
  );
  assert.equal(data.matchPlayers[0].attendanceStatus, 'confirmed');
});

test('unlinked row with exact name links to new independent identity without duplicating row', async () => {
  const { data, service, matchId } = fixture();
  data.matchPlayers.push({
    id: 'mp-unlinked',
    matchId,
    playerId: undefined,
    name: 'H galleta cooper',
    phone: '555',
    attendanceStatus: 'galleta',
    paymentStatus: 'unpaid',
    amountDue: 5000,
    amountPaid: 0,
    note: '',
    team: 'none',
    whatsappOrder: 1,
  });

  const playersBefore = data.players.length;
  await service.addPlayerToMatch({ matchId, name: 'H galleta cooper', provisionalGuest: true });

  assert.equal(data.players.length, playersBefore + 1);
  const newPlayer = data.players.find((p) => p.name === 'H galleta cooper');
  assert.ok(newPlayer);

  assert.equal(data.matchPlayers.length, 1);
  assert.equal(data.matchPlayers[0].id, 'mp-unlinked');
  assert.equal(data.matchPlayers[0].playerId, newPlayer.id);
  assert.equal(data.matchPlayers[0].name, 'H galleta cooper');
});

test('importWhatsAppMatch merge preserves prior payments, manual notes, teams, row IDs and monthly debt zeroing across repeated calls', async () => {
  const { data, service, matchId } = fixture();

  await service.addPlayerToMatch({ matchId, name: 'Mensual Test', team: 'A' });
  await service.addPlayerToMatch({ matchId, name: 'Galleta Test', attendanceStatus: 'confirmed', amountDue: 3500, team: 'B' });

  // Simula monthly amountDue 5000 / amountPaid 2000 / unpaid y guest paid 1000 / note manual
  Object.assign(data.matchPlayers[0], { amountDue: 5000, amountPaid: 2000, paymentStatus: 'unpaid' });
  Object.assign(data.matchPlayers[1], { amountPaid: 1000, note: 'manual' });

  const monthlyRowId = data.matchPlayers[0].id;
  const guestRowId = data.matchPlayers[1].id;
  const savedMonthlyPayments = structuredClone(data.monthlyPayments);

  const message = [
    'martes 6/10/2026: 21 hrs',
    'anotarse en lista:',
    '* Mensual Test',
    '* Galleta Test',
  ].join('\n');

  for (let rep = 0; rep < 2; rep++) {
    const res = await service.importWhatsAppMatch({
      matchId,
      message,
      mode: 'merge',
    });

    assert.equal(data.matchPlayers.length, 2);

    const mRow = data.matchPlayers.find((r) => r.name === 'Mensual Test');
    assert.ok(mRow);
    assert.equal(mRow.id, monthlyRowId);
    assert.equal(mRow.amountDue, 0);
    assert.equal(mRow.amountPaid, 2000);
    assert.equal(mRow.paymentStatus, 'paid');
    assert.equal(mRow.team, 'A');

    const gRow = data.matchPlayers.find((r) => r.name === 'Galleta Test');
    assert.ok(gRow);
    assert.equal(gRow.id, guestRowId);
    assert.equal(gRow.amountDue, 3500);
    assert.equal(gRow.amountPaid, 1000);
    assert.equal(gRow.paymentStatus, 'unpaid');
    assert.equal(gRow.team, 'B');
    assert.equal(gRow.note, 'manual');

    assert.deepEqual(data.monthlyPayments, savedMonthlyPayments);
    assert.equal(res.summary.pendingAmount, 2500);
  }
});
