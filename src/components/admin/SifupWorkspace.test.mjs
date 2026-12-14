import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

import { comparePositions, buildRankedRoyalTeamRows, applyBalancedTeams, buildRankedTeamRows } from '../../lib/standings.ts';

const require = createRequire(import.meta.url);
const source = fs.readFileSync(new URL('./ui.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const loaded = { exports: {} };
vm.runInThisContext(`(function(require,module,exports){${compiled}\n})`)((name) => {
  if (name === '@/lib/store') return require('../../lib/store.ts');
  if (name === '@/lib/standings') return require('../../lib/standings.ts');
  if (name === '@/lib/sifup-constants') return require('../../lib/sifup-constants.ts');
  if (name === 'next/link') return { default: 'a' };
  if (name.startsWith('react')) return require(name);
  return {};
}, loaded, loaded.exports);
const { NewMatchTeamSuggestion, PositionFields, HandicapComparison } = loaded.exports;

test('shared modal uses an opaque surface and sticky header without changing the backdrop', () => {
  const modal = source.slice(source.indexOf('export function Modal('), source.indexOf('export function NewMatchTeamSuggestion'));
  const css = fs.readFileSync(new URL('../../app/admin-theme.css', import.meta.url), 'utf8');
  assert.match(modal, /className="panel modal-surface [^"]*overflow-auto/);
  assert.match(modal, /className="sticky [^"]*bg-\(--panel-strong\)/);
  assert.match(modal, /aria-labelledby=/);
  assert.match(css, /--panel-strong:\s*#[\da-f]{6}\s*;/i);
  assert.match(css, /\.modal-surface\s*\{\s*background:\s*var\(--panel-strong\)/);
  assert.match(css, /\.modal-dialog::backdrop\s*\{\s*background:\s*rgba\(0,\s*0,\s*0,\s*0\.6\)/);
});

test('mobile roster keeps attendance and management together without a sticky overlay', () => {
  const view = fs.readFileSync(new URL('./MatchDetailView.tsx', import.meta.url), 'utf8');
  const roster = view.slice(view.indexOf('function AttendanceStatusButtonGroup'), view.indexOf('function AddPlayerModal'));
  const row = roster.slice(roster.indexOf('function UnifiedRosterRow'), roster.indexOf('function UnifiedMatchRoster'));
  assert.match(row, /flex flex-wrap items-center border-b/);
  assert.match(row, /md:table-row/);
  assert.doesNotMatch(row, /sticky left-0/);
  assert.match(row, /block w-full min-w-0 break-words/);
  assert.match(row, /onSelect=\{onSetStatus\}/);
  assert.match(row, /onClick=\{onOpenDetails\}/);
  assert.match(roster, /block w-full text-sm md:table md:min-w-\[720px\]/);
  assert.doesNotMatch(roster, /roster-scroll-hint/);
  for (const status of ['waitlist', 'confirmed', 'out', 'maybe']) assert.match(roster, new RegExp(`onSelect\\("${status}"\\)`));
});

function fixture(keepers = []) {
  const players = Array.from({ length: 14 }, (_, i) => ({
    id: `player-${i}`, name: `Jugador ${i + 1}`, nickname: '', isGoalkeeper: keepers.includes(i),
  }));
  const rows = players.map((player, i) => ({
    id: `row-${i}`, playerId: player.id, name: player.name, whatsappOrder: i + 1,
    attendanceStatus: 'confirmed', team: 'none', amountPaid: i * 100,
  }));
  const standings = new Map(players.map((player, i) => [player.id, { rank: i + 1, points: 28 - i * 2 }]));
  return { players, rows, standings };
}

for (const keepers of [[], [13], [12, 13]]) {
  test(`browser balances 14 players with ${keepers.length} keepers in a single ranked pass`, () => {
    const { players, rows, standings } = fixture(keepers);
    const before = structuredClone({ players, rows, standings });
    const expectedOrder = keepers.length ? [...keepers, ...players.map((_, i) => i).filter(i => !keepers.includes(i))] : players.map((_, i) => i);
    const ranked = buildRankedTeamRows(rows, players, standings);
    assert.deepEqual(ranked.map(item => item.row.playerId), expectedOrder.map(i => `player-${i}`));
    assert.deepEqual(ranked.filter(item => item.suggestedTeam === 'A').map(item => ranked.indexOf(item) + 1), [1, 4, 5, 8, 9, 12, 13]);
    assert.deepEqual(ranked.filter(item => item.suggestedTeam === 'B').map(item => ranked.indexOf(item) + 1), [2, 3, 6, 7, 10, 11, 14]);
    const result = applyBalancedTeams(rows, players, standings);
    assert.equal(result.filter(row => row.team === 'A').length, 7);
    assert.equal(result.filter(row => row.team === 'B').length, 7);
    for (const item of ranked) assert.equal(result[item.index].team, item.suggestedTeam);
    assert.deepEqual(result.map((row, i) => ({ ...row, team: rows[i].team })), rows);
    assert.deepEqual({ players, rows, standings }, before);
    assert.deepEqual(applyBalancedTeams(result, players, standings), result);
  });
}

test('pairs by position and active handicap, with versatile players filling odd lines', () => {
  const { players, rows, standings } = fixture([12, 13]);
  players[0].positionProfile = { position: 'Defensa', levels: { Defensa: 1, Delantero: 5 } };
  players[1].positionProfile = { position: 'Defensa', levels: { Defensa: 4 } };
  players[2].positionProfile = { position: 'Mediocampista', levels: { Mediocampista: 5 } };
  players[8].positionProfile = { position: 'Todas', levels: { Todas: 5 } };
  const ranked = buildRankedTeamRows(rows, players, standings);
  assert.deepEqual(ranked.slice(0, 6).map(x => x.index), [12, 13, 1, 0, 2, 8]);
  assert.equal(new Set(ranked.map(x => x.index)).size, 14);
  assert.equal(ranked[3].handicap, 1);
});

test('a lone goalkeeper stays first without splitting a complete defensive pair', () => {
  const { players, rows, standings } = fixture([2]);
  for (const p of players.slice(0, 2)) p.positionProfile = { position: 'Defensa', levels: {} };
  const ranked = buildRankedTeamRows(rows.slice(0, 3), players, standings);
  assert.deepEqual(ranked.map(x => x.position), ['Arquero', 'Defensa', 'Defensa']);
  assert.notEqual(ranked[0].duel, ranked[1].duel);
  assert.equal(ranked[1].duel, ranked[2].duel);
});

test('royal splits three keepers and three defenders even with tied rankings', () => {
  const { players, rows } = fixture([11, 12, 13]);
  for (const p of players.slice(0, 3)) p.positionProfile = { position: 'Defensa', levels: { Defensa: 4 } };
  const ranked = buildRankedRoyalTeamRows(rows, players, new Map());
  for (const role of ['Arquero', 'Defensa']) {
    assert.equal(new Set(ranked.filter(x => x.position === role).map(x => x.suggestedTeamIndex)).size, 3);
  }
  assert.deepEqual([0, 1, 2].map(i => ranked.filter(x => x.suggestedTeamIndex === i).length).sort(), [4, 5, 5]);
});

test('checkboxes keep multiple roles and use the selected matchup level', () => {
  const { players, rows, standings } = fixture();
  players[0].positionProfile = { position: 'Mediocampista', levels: { Mediocampista: 4 } };
  players[1].positionProfile = { position: 'Defensa', roles: ['Defensa', 'Mediocampista'], levels: { Defensa: 1, Mediocampista: 5 } };
  const html = renderToStaticMarkup(PositionFields({ player: players[1], onChange() {} }));
  assert.equal(html.match(/type="checkbox"/g).length, 5);
  assert.equal(html.match(/checked=""/g).length, 2);
  const ranked = buildRankedTeamRows(rows, players, standings);
  assert.equal(ranked[1].index, 1);
  assert.equal(ranked[1].position, 'Mediocampista');
  assert.equal(ranked[1].handicap, 5);
  assert.equal(players[1].positionProfile.position, 'Defensa');
});

test('position order puts keepers first and unclassified players last without changing the roster', () => {
  const { players, rows } = fixture([5]);
  const before = structuredClone(rows);
  const roles = ['Delantero', 'Mediocampista', 'Defensa', 'Todas'];
  roles.forEach((position, i) => {
    players[i].positionProfile = { position, roles: position === 'Todas' ? ['Arquero', ...roles.slice(0, 3)] : [position], levels: {} };
  });
  const ordered = rows.slice(0, 6).sort((a, b) => comparePositions(players[a.whatsappOrder - 1], players[b.whatsappOrder - 1]));
  assert.deepEqual(ordered.map(row => row.whatsappOrder), [6, 3, 2, 1, 4, 5]);
  assert.deepEqual(rows, before);
});

test('unranked keeper uses zero base points; bench and out never enter the draw', () => {
  const { players, rows, standings } = fixture([13]);
  standings.delete('player-13');
  rows[13].playerId = undefined;
  rows.push({ ...rows[0], id: 'bench', attendanceStatus: 'waitlist' }, { ...rows[1], id: 'out', attendanceStatus: 'out' });
  const ranked = buildRankedTeamRows(rows, players, standings);
  assert.equal(ranked[0].row.id, 'row-13');
  assert.equal(ranked.length, 14);
  assert.deepEqual(applyBalancedTeams(rows, players, standings).slice(-2).map(row => row.team), ['none', 'none']);
});

test('goalkeeper precedes even players above 100 points', () => {
  const { players, rows, standings } = fixture([13]);
  standings.set('player-0', { rank: 1, points: 150 });
  standings.set('player-1', { rank: 2, points: 100 });
  standings.set('player-13', { rank: 14, points: 0 });
  assert.deepEqual(buildRankedTeamRows(rows, players, standings).slice(0, 3).map(item => item.row.playerId), ['player-13', 'player-0', 'player-1']);
});

test('comparison uses actual sides, strongest first, with gaps for missing rivals', () => {
  const { players, rows, standings } = fixture();
  players[0].positionProfile = { position: 'Defensa', levels: { Defensa: 2 } };
  players[1].positionProfile = { position: 'Defensa', levels: { Defensa: 5 } };
  players[2].positionProfile = { position: 'Defensa', levels: { Defensa: 4 } };
  const teams = [{ name: 'Rojo', color: 'red', rows: rows.slice(0, 2) }, { name: 'Amarillo', color: 'gold', rows: [rows[2]] }];
  const html = renderToStaticMarkup(HandicapComparison({ teams, players, standings }));
  assert.match(html, /href="\/players\/player-0"/);
  assert.doesNotMatch(html, /Editar ficha de/);
  const editable = renderToStaticMarkup(HandicapComparison({ teams, players, standings, showDuels: true, onEditPlayer() {} }));
  assert.match(editable, /Editar ficha de Jugador 1.*<\/button><details><summary[^>]*Cálculo de Jugador 1/);
  assert.doesNotMatch(html, /Jugador 1 del duelo/);
  assert.match(editable, /Jugador 1 del duelo/);
  assert.match(editable, /Jugador 2 del duelo/);
  assert.match(html, /3,5 de 5 estrellas/);
  assert.match(html, /Defensa.*Jugador 2.*Jugador 3.*Jugador 1.*Sin rival/);
  assert.doesNotMatch(html, /Jugador 4/);
  assert.equal(teams[0].rows[0].id, 'row-0');
});

test('reassignment offers same-line rivals, direct moves and unassigned players only when allowed', () => {
  const { players, rows, standings } = fixture([2]);
  for (const player of players.slice(0, 2)) player.positionProfile = { position: 'Defensa', levels: {} };
  const teams = [
    { name: 'Rojo', color: 'red', rows: [rows[0]] },
    { name: 'Amarillo', color: 'gold', rows: [rows[1], rows[2]] },
  ];
  const props = { teams, players, standings, unassigned: [rows[3]] };
  const html = renderToStaticMarkup(HandicapComparison({ ...props, canAssign: true }));
  assert.match(html, /Reasignar a Jugador 1 · Defensa.*↔ Jugador 2 · Amarillo.*Mover a Amarillo/);
  assert.doesNotMatch(html, /↔ Jugador 3/);
  assert.match(html, /Reasignar a Jugador 4 · Sin definir.*Mover a Rojo.*Mover a Amarillo/);
  assert.doesNotMatch(renderToStaticMarkup(HandicapComparison({ ...props, canAssign: false })), /Reasignar a|Mover a/);
});

test('review displays draw positions and handicap without changing historical points', () => {
  const props = fixture([13]);
  const html = renderToStaticMarkup(NewMatchTeamSuggestion(props));
  assert.match(html, /#1 - Rojo/);
  assert.match(html, /Arquero · .*aria-label="3,0 de 5 estrellas".* · 2 pts/);
  assert.ok(html.indexOf('Jugador 14') < html.indexOf('Jugador 1<'));
  assert.equal(props.standings.get('player-13').points, 2);
});
