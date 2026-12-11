import test from "node:test";
import assert from "node:assert/strict";
import { matchSummaryMessage, teamsMessage } from "./whatsapp";
import { downloadStandingsImage } from "./teams-image";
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

test("imagen pública de ranking no etiqueta un plan desconocido", async () => {
  const labels: string[] = [];
  const context = new Proxy({ createLinearGradient: () => ({ addColorStop() {} }), fillText: (text: string) => labels.push(text) }, { get(target, property) { return property in target ? Reflect.get(target, property) : () => {}; }, set(target, property, value) { return Reflect.set(target, property, value); } });
  const previous = globalThis.document;
  Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: () => ({ getContext: () => context, toBlob: (callback: (blob: null) => void) => callback(null) }) } });
  try {
    await downloadStandingsImage([{ player: "Ana", nickname: "", plan: undefined, shortName: "AN", isGoalkeeper: false, points: 3, played: 1, form: [] }]);
    assert.ok(labels.includes("Jugador"));
    assert.ok(!labels.includes("Galleta") && !labels.includes("Oficial"));
  } finally {
    Object.defineProperty(globalThis, "document", { configurable: true, value: previous });
  }
});
