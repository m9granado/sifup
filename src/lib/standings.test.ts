import assert from "node:assert/strict";
import test from "node:test";
import type { Player, SifupData } from "./types";
import { buildStandings, buildStandingsMap, handicapFor, calculatePlayerRecord, calculateRankingRecord, calculateRoyalRecord, pointsForMatchRow, rankingMatches } from "./standings";
import { confirmedCountsByPlayer } from "./store";

import { canonicalRule, privateAdjustment, roleRatings, balancePrivately, type TeamRule } from "./private-balance";

test("el impacto se suma a un duelo solo en su posición, independiente del orden", () => {
  const duel = canonicalRule({ kind: "Delantero", a: "b", b: "a", value: -1 });
  assert.deepEqual(duel, { kind: "Delantero", a: "a", b: "b", value: 1 });
  const rules: TeamRule[] = [duel, { kind: "impact", a: "a", b: "a", value: 1 }];
  assert.equal(privateAdjustment(rules, roleRatings(rules, "Defensa"), "a"), 1);
  const ratings = roleRatings(rules, "Delantero");
  assert.ok(privateAdjustment(rules, ratings, "a") > 1);
  assert.ok(privateAdjustment(rules, ratings, "b") < 0);
});

test("el reparto privado separa parejas, respeta arqueros y bloquea combinaciones imposibles", () => {
  const rows = Array.from("abcdef", (id, i) => ({
    player: { id }, position: i < 2 ? "Arquero" as const : "Defensa" as const, handicap: 3, teamIndex: 0,
  }));
  const apart = (a: string, b: string): TeamRule => ({ kind: "apart", a, b, value: 1 });
  for (const size of [2, 3] as const) {
    const sides = balancePrivately(rows, size, [apart("a", "c")]).map(row => row.teamIndex);
    assert.notEqual(sides[0], sides[2]);
    assert.notEqual(sides[0], sides[1]);
    for (let i = 0; i < size; i++) assert.equal(sides.filter(s => s === i).length, 6 / size);
  }
  assert.throws(() => balancePrivately(rows, 2, [apart("a","b"), apart("a","c"), apart("b","c")]), /reparto válido/);
  assert.equal(balancePrivately(rows, 2, []), rows);
  const adjusted = balancePrivately(rows, 2, [{ kind: "impact", a: "a", b: "a", value: 2 }]);
  assert.notEqual(adjusted[0].teamIndex, adjusted[2].teamIndex);
  assert.equal(adjusted[0].handicap, 3);
});

test("calculatePlayerRecord applies 4/2/1 to wins, draws and losses", () => {
  const appearances = [
    { matchId: "win", team: "A" as const },
    { matchId: "draw", team: "B" as const },
    { matchId: "loss", team: "A" as const },
    { matchId: "pending", team: "B" as const },
    { matchId: "unassigned", team: "none" as const },
  ];
  const results = [
    { matchId: "win", winner: "A" as const },
    { matchId: "draw", winner: "draw" as const },
    { matchId: "loss", winner: "B" as const },
    { matchId: "unassigned", winner: "A" as const },
  ];

  assert.deepEqual(calculatePlayerRecord(appearances, results), {
    played: 3,
    wins: 1,
    draws: 1,
    losses: 1,
    winRate: 33,
    points: 7,
    form: "1-1-1",
  });
});

test("rankingMatches uses only the five most recent completed matches", () => {
  const matches = [
    { id: "future", date: "2026-09-01", time: "21:00", weekLabel: "future", matchFormat: "clasico" as const },
    { id: "six", date: "2026-08-06", time: "21:00", weekLabel: "six", matchFormat: "clasico" as const },
    { id: "five", date: "2026-08-05", time: "21:00", weekLabel: "five", matchFormat: "clasico" as const },
    { id: "four", date: "2026-08-04", time: "21:00", weekLabel: "four", matchFormat: "clasico" as const },
    { id: "three", date: "2026-08-03", time: "21:00", weekLabel: "three", matchFormat: "clasico" as const },
    { id: "two", date: "2026-08-02", time: "21:00", weekLabel: "two", matchFormat: "clasico" as const },
    { id: "one", date: "2026-08-01", time: "21:00", weekLabel: "one", matchFormat: "clasico" as const },
  ];
  const results = ["six", "five", "four", "three", "two", "one"].map((matchId) => ({ matchId, winner: "A" as const }));

  assert.deepEqual(rankingMatches(matches, results, []).map((match) => match.id), ["six", "five", "four", "three", "two"]);
});

test("pointsForMatchRow awards one point for a completed loss", () => {
  assert.equal(pointsForMatchRow({ matchId: "loss", team: "A" }, { matchId: "loss", winner: "B" }), 1);
});

test("six completed losses award six points", () => {
  const appearances = Array.from({ length: 6 }, (_, index) => ({ matchId: `loss-${index}`, team: "A" as const }));
  const results = appearances.map(({ matchId }) => ({ matchId, winner: "B" as const }));

  assert.equal(calculatePlayerRecord(appearances, results).points, 6);
});

test("calculateRoyalRecord awards 4 pts to the champion team and 1 pt to the other two", () => {
  const teams = [
    { id: "team-1", finalRank: 1 as const },
    { id: "team-2", finalRank: 2 as const },
    { id: "team-3", finalRank: 3 as const },
  ];

  assert.deepEqual(calculateRoyalRecord([{ matchId: "night-1", teamId: "team-1" }], teams), {
    played: 1,
    wins: 1,
    draws: 0,
    losses: 0,
    winRate: 100,
    points: 4,
    form: "1-0-0",
  });
  assert.deepEqual(calculateRoyalRecord([{ matchId: "night-1", teamId: "team-2" }], teams).points, 1);
  assert.deepEqual(calculateRoyalRecord([{ matchId: "night-1", teamId: "team-3" }], teams).points, 1);
});

test("calculateRoyalRecord ignores nights that have not been closed yet", () => {
  const teams = [{ id: "team-1", finalRank: undefined }];
  assert.equal(calculateRoyalRecord([{ matchId: "night-1", teamId: "team-1" }], teams).points, 0);
});

test("calculateRoyalRecord ignores appearances without a team assigned", () => {
  const teams = [{ id: "team-1", finalRank: 1 as const }];
  assert.equal(calculateRoyalRecord([{ matchId: "night-1", teamId: undefined }], teams).points, 0);
});


test("calculateRankingRecord scores 7x7 matches like standard two-team matches", () => {
  const match = {
    id: "m-7x7", date: "2026-11-10", time: "21:00", location: "Club", status: "played" as const,
    totalCost: 35000, weekLabel: "2a sem nov", monthKey: "2026-11", courtCost: 35000, courtPrepaid: true,
    notes: "", matchFormat: "7x7" as const, squadTarget: 14, createdAt: "", updatedAt: "",
  };
  const appearance = {
    id: "mp-1", matchId: "m-7x7", playerId: "p-1", name: "Jugador", phone: "", attendanceStatus: "confirmed" as const,
    paymentStatus: "paid" as const, amountDue: 0, amountPaid: 0, note: "", team: "A" as const, whatsappOrder: 1,
    createdAt: "", updatedAt: "",
  };
  const result = { id: "r-1", matchId: "m-7x7", scoreA: 5, scoreB: 3, winner: "A" as const, notes: "" };
  assert.deepEqual(calculateRankingRecord([appearance], [match], [result], []), {
    played: 1, wins: 1, draws: 0, losses: 0, winRate: 100, points: 4, form: "1-0-0",
  });
});

test("ranking y convocatoria priorizan el ID, aceptan alias y conservan empates y ausencias", () => {
  const data = {
    players: ["Ana", "Leo", "Paz", "Max"].map(name => ({ id: "p-" + name, name, nickname: name + " Jr" })),
    matches: [
      { id: "m1", date: "2026-11-01", matchFormat: "7x7" },
      { id: "m2", date: "2026-11-08", matchFormat: "rey_de_la_cancha" },
    ],
    matchPlayers: [
      { matchId: "m1", playerId: "p-Ana", name: "Leo", attendanceStatus: "confirmed", team: "B" },
      { matchId: "m1", name: "Paz", attendanceStatus: "out", team: "A" },
      { matchId: "m2", playerId: "missing", name: "Ana Jr", attendanceStatus: "confirmed", team: "none", teamId: "red" },
      { matchId: "m2", name: "Leo Jr", attendanceStatus: "confirmed", team: "none", teamId: "gold" },
    ],
    matchTeams: [{ id: "red", matchId: "m2", finalRank: 1 }, { id: "gold", matchId: "m2", finalRank: 2 }],
    results: [{ matchId: "m1", winner: "A" }],
  } as SifupData;
  assert.deepEqual([...confirmedCountsByPlayer(data.matchPlayers, data.players)], [["p-Ana", 2], ["p-Leo", 1]]);
  assert.deepEqual(buildStandings(data).map(p => [p.rank, p.name, p.points, p.recentForm]), [
    [1, "Ana", 5, ["win", "loss"]], [2, "Leo", 1, ["loss", "none"]],
    [3, "Paz", 0, ["none", "none"]], [4, "Max", 0, ["none", "none"]],
  ]);
  data.players[3].name = "P-Ana";
  data.matchPlayers.unshift({ ...data.matchPlayers[0], team: "none" });
  const ana = buildStandingsMap(data).get("p-Ana");
  assert.equal(ana?.name, "Ana");
  assert.deepEqual(ana?.recentForm, ["win", "loss"]);
});

test("handicap uses all prior results and last five appearances without changing ranking", () => {
  const player = { id: "p", name: "Test", nickname: "", skillLevel: 3,
    positionProfile: { position: "Defensa", levels: { Defensa: 4, Delantero: 1 } } } as Player;
  const dates = Array.from({ length: 10 }, (_, i) => "2026-12-" + String(i + 1).padStart(2, "0"));
  const data = {
    players: [player],
    matches: dates.map((date, i) => ({ id: date, date, time: "20:00", status: i === 6 ? "suspended" : "played",
      matchFormat: i === 5 ? "rey_de_la_cancha" : "clasico" })),
    matchPlayers: dates.map((matchId, i) => ({ matchId, playerId: "p", name: "Test", team: "A",
      teamId: i === 5 ? "champ" : undefined, attendanceStatus: i === 7 ? "out" : "confirmed" })),
    matchTeams: [{ id: "champ", matchId: dates[5], finalRank: 1 }],
    results: dates.map((matchId, i) => ({ matchId, winner: i === 0 ? "B" : i === 1 ? "draw" : "A" })),
  } as SifupData;
  const standing = buildStandingsMap(data, data.matches[8]).get("p");
  assert.deepEqual(standing?.performance, { games: 6, historical: 4, recent: 4.6 });
  assert.deepEqual(standing?.career, { since: dates[0], wins: 4, draws: 1, losses: 1 });
  assert.equal(buildStandingsMap(data, data.matches[0]).get("p")?.career, undefined);
  assert.equal(handicapFor(player, standing), 4.1);
  assert.equal(handicapFor(player, standing, "Delantero"), 2.3);
  assert.equal(handicapFor(player, standing, "Arquero"), 3.5);
  assert.equal(handicapFor(player, buildStandingsMap(data, data.matches[0]).get("p")), 4);
  assert.equal(handicapFor(undefined), 3);
  assert.equal(standing?.points, buildStandingsMap(data).get("p")?.points);
});
