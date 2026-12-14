"use client";

import { useState, useTransition } from "react";
import { LockKeyhole } from "lucide-react";
import { changeTeamRule } from "@/app/team-rules";
import { canonicalRule, privateAdjustment, roleRatings, type FieldRole, type TeamRule } from "@/lib/private-balance";
import { handicapFor, playingRoles, rolesFor, type PlayerStanding } from "@/lib/standings";
import type { Player } from "@/lib/types";

const impacts = ["−2 · Mucho apoyo", "−1 · Necesita apoyo", "0 · Neutro", "+1 · Determinante", "+2 · Muy determinante"];
const field = "block mt-1 h-10 w-full rounded-md border border-white/15 bg-(--panel-strong) px-2 text-sm text-white";
const button = "rounded-md border border-white/20 px-3 py-2 text-sm font-semibold hover:border-(--green) disabled:opacity-50";

export function PrivateBalancePanel({ players, present, standings, rules, onChange }: {
  players: Player[];
  present: Set<string>;
  standings: Map<string, PlayerStanding>;
  rules: TeamRule[];
  onChange: (rules: TeamRule[]) => void;
}) {
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const [role, setRole] = useState<FieldRole>("Delantero");
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState("");
  const byId = new Map(players.map(p => [p.id, p]));
  const sorted = [...players].sort((a, b) => Number(present.has(b.id)) - Number(present.has(a.id)) || a.name.localeCompare(b.name, "es"));
  const pair = canonicalRule({ kind: role, a: first, b: second, value: 0 });
  const selected = rules.find(r => r.kind === role && r.a === pair.a && r.b === pair.b);
  const verdict = selected && (selected.a === first ? selected.value : -selected.value);
  const separated = rules.some(r => r.kind === "apart" && r.a === pair.a && r.b === pair.b);
  const ratings = roleRatings(rules, role);
  const name = (id: string) => byId.get(id)?.name ?? "Jugador";
  function score(p: Player) {
    return handicapFor(p, standings.get(p.id), role) + privateAdjustment(rules, ratings, p.id);
  }
  const rank = players.filter(p => rolesFor(p).includes(role) || ratings.has(p.id))
    .map(p => ({ player: p, score: score(p) }))
    .sort((a, b) => b.score - a.score || a.player.name.localeCompare(b.player.name, "es"));

  function save(rule: TeamRule, remove = false) {
    setNotice("");
    start(async () => {
      try {
        onChange(await changeTeamRule(rule, remove));
        setNotice("Reglas actualizadas. Usa el reparto automático para recalcular los equipos.");
      } catch {
        setNotice("No se pudo guardar. Revisa tu acceso e inténtalo de nuevo.");
      }
    });
  }

  function picker(label: string, value: string, other: string, select: (id: string) => void) {
    return (
      <label className="min-w-0">{label}
        <select className={field} value={value} onChange={e => { setNotice(""); select(e.target.value); }}>
          <option value="">Elegir jugador</option>
          {sorted.map(p => <option key={p.id} value={p.id} disabled={p.id === other}>{p.name}{present.has(p.id) ? " · convocado" : ""}</option>)}
        </select>
      </label>
    );
  }

  return (
    <details className="mb-4 rounded-lg border border-(--green)/35 bg-(--green)/5 p-3 text-sm text-white">
      <summary className="cursor-pointer font-bold"><LockKeyhole className="mx-1 inline" size={15} /> Hándicap privado · Solo administradores</summary>
      <p className="mt-2 text-xs text-(--muted)">Las reglas se guardan para todo el club. No cambian el ranking ni las estrellas públicas.</p>
      <fieldset disabled={pending} className="mt-3 min-w-0 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          {picker("Jugador", first, second, setFirst)}
          <label>Impacto individual
            <select className={field} disabled={!first} value={rules.find(r => r.kind === "impact" && r.a === first)?.value ?? 0}
              onChange={e => save({ kind: "impact", a: first, b: first, value: Number(e.target.value) })}>
              {impacts.map((label, i) => <option key={label} value={i - 2}>{label}</option>)}
            </select>
          </label>
          {picker("Comparar o separar con", second, first, setSecond)}
          <label>Posición del duelo
            <select className={field} value={role} onChange={e => setRole(e.target.value as FieldRole)}>
              {playingRoles.map(p => <option key={p}>{p}</option>)}
            </select>
          </label>
        </div>
        {first && second && (
          <>
            <label className="flex items-center gap-2 rounded-md bg-black/20 p-3 font-semibold">
              <input type="checkbox" className="size-4" checked={separated}
                onChange={e => save({ kind: "apart", a: first, b: second, value: 1 }, !e.target.checked)} />
              Separar siempre a {name(first)} y {name(second)} en cualquier posición
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[first, second].map(id => {
                const player = byId.get(id);
                if (!player) return null;
                const base = handicapFor(player, standings.get(id), role);
                return <div key={id} className="rounded-md bg-black/25 p-3">
                  <p className="break-words font-semibold">{player.name}</p>
                  <p className="text-xs text-(--muted)">{role} · Base {base.toFixed(1)}</p>
                  <p className="font-bold text-(--green)">Privado {score(player).toFixed(1)}</p>
                </div>;
              })}
            </div>
            <p className="font-semibold">¿Quién juega mejor de {role.toLowerCase()}?</p>
            <div className="flex flex-wrap gap-2">
              {[2, 1, 0, -1, -2].map(value => (
                <button type="button" key={value} className={button + " aria-pressed:bg-(--green) aria-pressed:text-black"}
                  aria-pressed={verdict === value} onClick={() => save({ kind: role, a: first, b: second, value })}>
                  {value === 0 ? "Iguales" : name(value > 0 ? first : second) + (Math.abs(value) === 2 ? " mucho mejor" : " mejor")}
                </button>
              ))}
            </div>
          </>
        )}
        <p role="status" className="text-xs text-(--gold)">{pending ? "Guardando…" : notice}</p>
        <details>
          <summary className="cursor-pointer font-semibold">Orden privado · {role}</summary>
          <p className="my-2 text-xs text-(--muted)">Nivel de la posición con rendimiento, más impacto (±2) y ajuste por duelos (±1). Se usa la última opinión por pareja y posición.</p>
          <ol className="space-y-1">{rank.map(({ player, score }, i) => (
            <li key={player.id} className="flex justify-between gap-2"><span>{i + 1}. {player.name}</span><span>{score.toFixed(1)}</span></li>
          ))}</ol>
        </details>
        <details>
          <summary className="cursor-pointer font-semibold">Reglas guardadas ({rules.length})</summary>
          {rules.map(r => (
            <div key={JSON.stringify([r.kind, r.a, r.b])} className="mt-2 flex items-center justify-between gap-2 border-t border-white/10 pt-2">
              <span>{r.kind === "impact" ? `${name(r.a)} · ${impacts[r.value + 2]}` :
                r.kind === "apart" ? `Separar · ${name(r.a)} y ${name(r.b)}` :
                `${r.kind} · ${name(r.a)} ${["≪", "<", "=", ">", "≫"][r.value + 2]} ${name(r.b)}`}</span>
              <button type="button" className={button} onClick={() => save(r, true)}>Quitar</button>
            </div>
          ))}
        </details>
      </fieldset>
    </details>
  );
}
