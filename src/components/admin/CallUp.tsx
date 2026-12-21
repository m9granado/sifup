"use client";

import { useState } from "react";
import { callUp } from "@/lib/match-board";
import type { AttendanceStatus, Match, MatchPlayer } from "@/lib/types";
import { Modal } from "./ui";

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.style.cssText = "position:fixed;top:0;opacity:0";
    area.value = text;
    document.body.append(area);
    try { area.select(); return document.execCommand("copy"); }
    catch { return false; }
    finally { area.remove(); }
  }
}

const action = "min-h-11 rounded-lg border border-white/15 px-3 py-2 text-sm font-semibold hover:bg-white/10 disabled:opacity-50";

export function CallUp({ match, rows, showTypes, pending, change, add }: {
  match: Match; rows: MatchPlayer[]; showTypes: boolean; pending: boolean;
  change?: (id: string, status: AttendanceStatus) => void; add?: () => void;
}) {
  const [selection, select] = useState<MatchPlayer | "slot" | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const { confirmed, waiting, target, free, message } = callUp(match, rows);
  const official = confirmed.filter(row => row.rosterPriority).length;
  const priority = waiting.some(row => row.rosterPriority);
  const blocked = (row: MatchPlayer) => priority && !row.rosterPriority;
  const close = () => select(null);
  function update(row: MatchPlayer, status: AttendanceStatus) {
    change?.(row.id, status);
    close();
  }
  function list(items: MatchPlayer[], choosing = false) {
    return items.map((row, i) => <button type="button" key={row.id} disabled={!change || pending || (choosing && blocked(row))}
      onClick={() => choosing ? update(row, "confirmed") : select(row)}
      className="flex min-h-12 w-full items-center gap-2 border-b border-white/10 px-1 text-left text-sm enabled:hover:bg-white/5">
      <span className="w-6 text-xs tabular-nums text-(--muted)">{i + 1}.</span>
      <span className="min-w-0 flex-1 break-words">{row.name}</span>
      {showTypes && <span className={row.rosterPriority ? "text-xs text-slate-300" : "text-xs text-amber-200"}>{row.rosterPriority ? "Oficial" : "Galleta"}</span>}
      {choosing && <span className="text-xs text-emerald-200">{blocked(row) ? "En espera" : "Confirmar"}</span>}
    </button>);
  }
  const queue = <>
    {priority && <p className="py-2 text-sm text-amber-200">Primero los oficiales en espera.</p>}
    {list(waiting, true)}
    {add && <button className={action + " mt-3 w-full"} onClick={() => { close(); add(); }}>Agregar jugador</button>}
  </>;
  return <div className="space-y-4 text-white">
    <div className="flex flex-wrap items-center justify-between gap-3 border-y border-white/10 py-4">
      <div><p className="text-2xl font-bold">{free ? `${free} ${free === 1 ? "cupo libre" : "cupos libres"}` : confirmed.length > target ? `${confirmed.length - target} sobre el cupo` : "Cupo completo"}</p>
        {showTypes && <p className="text-sm text-(--muted)">{official} oficiales · {confirmed.length - official} galletas</p>}
      </div>
      <button type="button" disabled={pending} className={action + " text-emerald-200"} onClick={async () => setFeedback({ text: message, ok: await copy(message) })}>Copiar lista para WhatsApp</button>
    </div>
    <div role="status">{feedback?.text === message && (feedback.ok ? "Lista copiada" : <label>Copia la lista manualmente<textarea className="block w-full" readOnly rows={8} onFocus={e => e.target.select()} value={message} /></label>)}</div>
    {free > 0 && <div className="grid gap-2 sm:grid-cols-2">{Array.from({ length: free }, (_, i) => <button key={i} disabled={!change || pending} onClick={() => select("slot")} className={action + " border-dashed border-amber-200/50 text-amber-200"}>{confirmed.length + i + 1} · {change ? "+ Cubrir cupo" : "Cupo libre"}</button>)}</div>}
    <div className="grid gap-6 md:grid-cols-2">
      <section className="order-last md:order-first"><h3 className="font-bold">Confirmados · {confirmed.length}/{target}</h3>{list(confirmed)}</section>
      <section><h3 className="font-bold">Lista de espera · {waiting.length}</h3>
        {waiting.length ? list(waiting) : <p className="py-3 text-sm text-(--muted)">Nadie en espera</p>}
        {(["maybe", "out"] as const).map(status => {
          const group = rows.filter(row => row.attendanceStatus === status);
          return group.length > 0 && <details className="mt-4" key={status}><summary className="cursor-pointer text-sm text-(--muted)">{status === "maybe" ? "Sin respuesta" : "No van"} · {group.length}</summary>{list(group)}</details>;
        })}
      </section>
    </div>
    {selection && change && <Modal title={selection === "slot" ? "Cubrir cupo" : selection.name} onClose={close}>
      {selection === "slot" ? queue : <div className="grid gap-2">
        {selection.attendanceStatus !== "confirmed" && (!free ? <p>Cupo completo</p> : blocked(selection) ? <p>Primero los oficiales en espera.</p> : <button className={action} onClick={() => update(selection, "confirmed")}>Confirmar</button>)}
        {!waiting.some(row => row.id === selection.id) && <button className={action} onClick={() => update(selection, "waitlist")}>Pasar a espera</button>}
        <button className={action} onClick={() => update(selection, "maybe")}>Sin respuesta</button>
        <button className={action} onClick={() => update(selection, "out")}>No va</button>
      </div>}
    </Modal>}
  </div>;
}
