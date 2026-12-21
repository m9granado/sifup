"use client";

import { useState } from "react";
import { balancedSides, layers, type Entry, type Layer } from "@/lib/match-board";
import { playerForMatchRow } from "@/lib/store";
import { positionFor, roleLabel, standingForMatchRow, type PlayerStanding } from "@/lib/standings";
import type { TeamRule } from "@/lib/private-balance";
import type { MatchPlayer, Player, Team } from "@/lib/types";
import { Modal } from "./ui";

const button = "min-h-11 rounded-lg border border-white/15 px-3 text-sm font-semibold enabled:hover:bg-white/10 disabled:opacity-50";
const labels = ["Arquero", "Defensas", "Medios", "Delanteros"];
const teams = { B: "Amarillo", A: "Rojo" };

export function ClassicBoard({ rows, players, lineup, standings, rules, editable, update }: {
  rows: MatchPlayer[]; players: Player[]; lineup: Player[]; standings: Map<string, PlayerStanding>;
  rules: TeamRule[]; editable: boolean; update: (rows: MatchPlayer[]) => void;
}) {
  const [selected, select] = useState("");
  const [roles, setRoles] = useState<Record<string, Layer>>({});
  const [last, remember] = useState<{ rows: MatchPlayer[]; roles: typeof roles } | null>(null);
  const [error, setError] = useState("");
  const entries: Entry[] = rows.filter(row => row.attendanceStatus === "confirmed").map(row => {
    const player = playerForMatchRow(row, players);
    const role = positionFor(playerForMatchRow(row, lineup));
    return { row, playerId: player?.id, usual: roleLabel(player), role: roles[row.id] ?? (role === "Todas" ? "Mediocampista" : role), points: standingForMatchRow(row, players, standings)?.points ?? 0 };
  });
  const current = entries.find(e => e.row.id === selected);
  const side = (team: Team) => entries.filter(e => e.row.team === team);
  const points = (team: Team) => side(team).reduce((total, e) => total + e.points, 0);
  const close = () => select("");
  function assign(changes: Map<string, Team>) {
    remember({ rows, roles });
    setError("");
    update(rows.map(row => {
      const team = changes.get(row.id);
      return team && team !== row.team ? { ...row, team, updatedAt: new Date().toISOString() } : row;
    }));
    close();
  }
  function balance() {
    const proposal = balancedSides(entries, rules);
    if (!proposal) return setError("No hay un reparto posible con estas separaciones.");
    assign(new Map(entries.map((e, i) => [e.row.id, proposal[i]])));
  }
  function person({ row, points }: Entry) {
    return <button key={row.id} disabled={!editable} onClick={() => select(row.id)} className="flex min-h-11 w-full items-center justify-between gap-1 rounded-lg bg-white/5 px-2 text-left text-sm enabled:hover:bg-white/10">
      <span className="min-w-0 break-words">{row.name}</span><span className="text-xs tabular-nums text-slate-300">{points}</span>
    </button>;
  }
  return <section className="space-y-4 text-white">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div aria-live="polite"><h2 className="text-xl font-bold">Diferencia: {Math.abs(points("B") - points("A"))} pts</h2>
        <p className="text-sm text-(--muted)">Ranking · Últimas 5 fechas</p></div>
      {editable && <div className="flex flex-wrap gap-2">
        {last && <button className={button} onClick={() => { update(last.rows); setRoles(last.roles); remember(null); setError(""); }}>Deshacer</button>}
        <button className={button + " text-emerald-200"} disabled={entries.length !== 14} onClick={balance}>Equilibrar por puntos</button>
      </div>}
    </div>
    {error && <p role="alert">{error}</p>}
    {editable && <p className="text-sm text-(--muted)">Toca un jugador para moverlo. Para guardar, deja siete por equipo. El equilibrio respeta las líneas y busca la menor diferencia de puntos.</p>}
    {side("none").length > 0 && <div><h3 className="mb-2 font-semibold">Sin equipo · {side("none").length}</h3><div className="grid grid-cols-2 gap-1 sm:grid-cols-4">{side("none").map(person)}</div></div>}
    <div className="grid grid-cols-2 gap-2 sm:gap-4">
      {(["B", "A"] as const).map(team => {
        const group = side(team);
        const free = 7 - group.length;
        return <div key={team} className="rounded-xl border border-white/15 p-2 sm:p-4">
          <h3 className={team === "B" ? "font-bold text-amber-200" : "font-bold text-rose-300"}>{teams[team]} · {group.length}/7</h3>
          <p className="text-xl font-bold tabular-nums">{points(team)} pts</p>
          {free < 0 && <p className="text-sm text-rose-300">Sobran: {-free}</p>}
          {Array.from({ length: free }, (_, i) => <p key={i} className="mt-2 rounded-lg border border-dashed border-amber-200/50 p-2 text-xs text-amber-200">Cupo pendiente</p>)}
          {layers.map((role, i) => <div key={role} className="mt-4 space-y-1">
            <h4 className="text-xs font-semibold uppercase text-(--muted)">{labels[i]}</h4>
            {group.some(e => e.role === role) ? group.filter(e => e.role === role).map(person) : <p className="text-sm text-(--muted)">Sin asignar</p>}
          </div>)}
        </div>;
      })}
    </div>
    {current && editable && <Modal title={current.row.name} onClose={close}>
      <div className="grid gap-3">
        <p>Habitual: {current.usual} · {current.points} pts</p>
        {(["B", "A"] as const).filter(team => team !== current.row.team).map(team => <button key={team} className={button + " text-emerald-200"} onClick={() => assign(new Map([[current.row.id, team]]))}>Mover a {teams[team]}</button>)}
        <p className="text-sm text-(--muted)">Posición para este borrador. Solo se guardan los equipos, no la posición.</p>
        <div className="grid grid-cols-2 gap-2">{layers.map(role => <button key={role} aria-pressed={role === current.role} className={button + " aria-pressed:bg-emerald-900"} onClick={() => {
          remember({ rows, roles }); setRoles({ ...roles, [selected]: role }); close();
        }}>{role}</button>)}</div>
      </div>
    </Modal>}
  </section>;
}
