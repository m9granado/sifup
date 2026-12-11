import { getSifupData, reorderConfirmedMatchPlayers } from "./repository";
import { revalidateSifupViews } from "./sifup-service";

export async function reorderMatchRoster({ matchId, orderedMatchPlayerIds }: { matchId: string; orderedMatchPlayerIds: string[] }) {
  if (!matchId?.trim()) throw new Error("matchId exacto es obligatorio.");
  if (!Array.isArray(orderedMatchPlayerIds) || !orderedMatchPlayerIds.length || new Set(orderedMatchPlayerIds).size !== orderedMatchPlayerIds.length) {
    throw new Error("Indica todas las filas confirmadas una sola vez, sin duplicados.");
  }
  const data = await getSifupData();
  const match = data.matches.find(item => item.id === matchId);
  if (!match || !["open", "confirmed"].includes(match.status)) throw new Error("Partido inexistente o convocatoria no abierta.");
  const confirmed = data.matchPlayers.filter(row => row.matchId === matchId && row.attendanceStatus === "confirmed");
  if (confirmed.length !== orderedMatchPlayerIds.length || confirmed.some(row => !orderedMatchPlayerIds.includes(row.id))) {
    throw new Error("La lista debe contener exactamente todas y solo las filas confirmadas del partido.");
  }
  const changed = await reorderConfirmedMatchPlayers(matchId, orderedMatchPlayerIds);
  if (changed) revalidateSifupViews(matchId);
  return { matchId, changed, orderedConfirmed: orderedMatchPlayerIds.map((id, index) => {
    const row = confirmed.find(item => item.id === id)!;
    return { matchPlayerId: row.id, playerId: row.playerId, name: row.name, whatsappOrder: index + 1 };
  }) };
}
