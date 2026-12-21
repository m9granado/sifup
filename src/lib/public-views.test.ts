import test from "node:test";
import assert from "node:assert/strict";
import { matchSummaryMessage, teamsMessage } from "./whatsapp";
import { buildTeamsCanvas, downloadStandingsImage, type FormResult } from "./teams-image";
import type { Match, MatchPlayer } from "./types";

const match = { id: "m", date: "2026-06-30", time: "21:00", location: "Cancha", status: "confirmed", totalCost: 0, monthKey: "2026-06", weekLabel: "", courtCost: 0, courtPrepaid: false, notes: "", matchFormat: "clasico", createdAt: "", updatedAt: "" } as Match;
const rows = Array.from({ length: 13 }, (_, i) => ({ id: `r${i}`, matchId: "m", name: `Jugador ${i + 1}`, attendanceStatus: "confirmed", team: "A", whatsappOrder: i + 1, note: "", createdAt: "", updatedAt: "" } as MatchPlayer));

test("resúmenes públicos no infieren galletas por falta de finanzas", () => {
  const publicMatch = { ...match };
  Reflect.deleteProperty(publicMatch, "totalCost");
  Reflect.deleteProperty(publicMatch, "courtCost");
  Reflect.deleteProperty(publicMatch, "courtPrepaid");
  const summary = matchSummaryMessage(publicMatch, rows, [], []);
  assert.match(summary, /Jugador 1/);
  assert.match(summary, /Banca/);
  assert.doesNotMatch(summary, /🍪/u);
  assert.doesNotMatch(teamsMessage(publicMatch, rows, [], []), /🍪/u);
  assert.match(matchSummaryMessage(match, rows, [], []), /🍪/u);
  assert.match(teamsMessage(match, rows, [], []), /🍪/u);
});

test("la imagen de equipos alinea posiciones con filas desiguales y omite el hándicap", () => {
  const labels = new Map<string, number>();
  const context = new Proxy({
    createLinearGradient: () => ({ addColorStop() {} }),
    measureText: (text: string) => ({ width: text.length * 12 }),
    fillText: (text: string, _x: number, y: number) => labels.set(text, y),
  }, { get(target, property) { return Reflect.get(target, property) ?? (() => {}); } });
  const previous = globalThis.document;
  Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: () => ({ getContext: () => context }) } });
  try {
    const player = { name: "Ana", position: "Delantero" as const, points: 3, form: [] };
    const canvas = buildTeamsCanvas({
      matchLabel: "Martes", location: "Cancha", teamAName: "Rojo", teamBName: "Amarillo", pointsA: 6, pointsB: 3,
      teamAPlayers: [player, { ...player, position: "Arquero", name: "Ari" }],
      teamBPlayers: [{ ...player, name: "Cris" }],
    });
    assert.ok(labels.get("ARQUERO")! < labels.get("Ari")! && labels.get("Ari")! < labels.get("DELANTERO")!);
    assert.equal(labels.get("Ana"), labels.get("Cris"));
    assert.ok(labels.get("Cris")! < canvas.height);
    assert.doesNotMatch([...labels.keys()].join(" "), /★|hándicap|DEFENSA/i);
  } finally {
    Object.defineProperty(globalThis, "document", { configurable: true, value: previous });
  }
});

test("el PNG de ranking solo incluye información deportiva", async () => {
  const labels: string[] = [];
  const context = new Proxy({ createLinearGradient: () => ({ addColorStop() {} }), fillText: (text: string) => labels.push(text) }, { get(target, property) { return property in target ? Reflect.get(target, property) : () => {}; }, set(target, property, value) { return Reflect.set(target, property, value); } });
  const previous = globalThis.document;
  Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: () => ({ getContext: () => context, toBlob: (callback: (blob: null) => void) => callback(null) }) } });
  try {
    const rows = ["monthly", "perMatch", undefined].map((plan, index) => ({
      player: `Ana ${index}`, nickname: "privado", plan, shortName: "AN", isGoalkeeper: false,
      points: 3, played: 1, form: ["win", "draw", "loss", "none"] as FormResult[],
    }));
    await downloadStandingsImage(rows);
    assert.ok(rows.every(({ player }) => labels.includes(player)));
    assert.ok(!labels.includes("privado"));
    assert.ok(["✓", "−", "×"].every((symbol) => labels.includes(symbol)));
    assert.ok(labels.includes("Jugador"));
    assert.ok(!labels.includes("Galleta") && !labels.includes("Oficial"));
  } finally {
    Object.defineProperty(globalThis, "document", { configurable: true, value: previous });
  }
});
