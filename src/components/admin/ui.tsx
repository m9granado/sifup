"use client";

import Link from "next/link";
import { useId, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { Clipboard, MessageCircle, Save, Shield, X } from "lucide-react";
import { mergePlayersAction, setMonthlyRosterAction } from "@/app/actions";
import { type Position } from "@/lib/types";
import { comparePositions, handicapFor, playingRoles, rolesFor, teamHandicap, buildRankedTeamRows, lineupRole, standingForMatchRow, type PlayerStanding, type TeamAssignableRow } from "@/lib/standings";
import { formatCurrency, matchRowBelongsToPlayer, monthLabel, monthlyPaymentFor, planRosterChange, playerForMatchRow, upsertMonthlyPayment, type RosterChangePlan } from "@/lib/store";
import { MATCH_TEAM_COLOR_CLASSES, MATCH_TEAM_COLOR_LABEL, PAYMENT_STATUS_LABEL, TEAM_NAME } from "@/lib/sifup-constants";
import type { MatchPlayer, MatchTeam, MatchTeamColor, PaymentStatus, Player, SifupData } from "@/lib/types";

export type InitialDataProps = { initialData: SifupData };

export function useSifupData(initialData: SifupData) {
  const [data, setData] = useState<SifupData>(initialData);
  const [prevInitialData, setPrevInitialData] = useState(initialData);
  if (initialData !== prevInitialData) {
    setPrevInitialData(initialData);
    setData(initialData);
  }
  return { data, commit: setData };
}


function normalizePhone(phone: string) {
  return phone.replace(/[^\d]/g, "");
}

export function whatsappHref(phone: string, text?: string) {
  const normalized = normalizePhone(phone);
  if (!normalized) return "";
  const withCountry = normalized.startsWith("56") ? normalized : `56${normalized}`;
  return text ? `https://wa.me/${withCountry}?text=${encodeURIComponent(text)}` : `https://wa.me/${withCountry}`;
}


function rosterPlanFor(data: SifupData, player: Player, monthKey: string, monthly: boolean, cancelGalletas = true) {
  const payment = data.monthlyPayments.find((item) => item.playerId === player.id && item.monthKey === monthKey);
  // Al pasar a galleta solo se recalculan los partidos si el jugador estaba en el roster mensual de ese mes.
  const playerRows = !monthly && !payment ? [] : data.matchPlayers.filter((row) => matchRowBelongsToPlayer(row, player, data.players));
  return planRosterChange({ playerRows, matches: data.matches, monthKey, monthly, payment, cancelGalletas });
}

function applyRosterPlanLocally(data: SifupData, player: Player, monthKey: string, monthly: boolean, plan: RosterChangePlan): SifupData {
  const now = new Date().toISOString();
  const updates = new Map(plan.rowUpdates.map((update) => [update.id, update]));
  const matchPlayers = data.matchPlayers.map((row) => (updates.has(row.id) ? { ...row, ...updates.get(row.id), updatedAt: now } : row));
  const monthlyPayments = monthly
    ? upsertMonthlyPayment(data.monthlyPayments, monthlyPaymentFor(player, monthKey, data.monthlyPayments.find((item) => item.playerId === player.id && item.monthKey === monthKey)))
    : data.monthlyPayments.filter((item) => !(item.playerId === player.id && item.monthKey === monthKey));
  return { ...data, matchPlayers, monthlyPayments };
}

// Cambia mensual/galleta de un jugador en un mes y reconcilia los cobros de sus partidos.
// `askCancel` = true pregunta antes de cancelar galletas impagas; false las cancela directo.
export function changeRosterMembership(
  data: SifupData,
  commit: (next: SifupData) => void,
  setError: (message: string) => void,
  player: Player,
  monthKey: string,
  monthly: boolean,
  askCancel = true,
) {
  let cancelGalletas = true;
  const preview = rosterPlanFor(data, player, monthKey, monthly);
  if (monthly && preview.unpaidGalletaCount > 0 && askCancel) {
    cancelGalletas = confirm(`${player.name} tiene ${preview.unpaidGalletaCount} galleta(s) sin pagar en ${monthLabel(monthKey)} (${formatCurrency(preview.unpaidGalletaAmount)}).

Aceptar: cancelarlas (las cubre la mensualidad).
Cancelar: mantenerlas como deuda.`);
  }
  if (!monthly && preview.paidMonthlyAmount > 0 && !confirm(`${player.name} ya pago ${formatCurrency(preview.paidMonthlyAmount)} de mensualidad en ${monthLabel(monthKey)}. Al pasar a galleta ese registro se descarta. ¿Continuar?`)) return;
  const plan = monthly && !cancelGalletas ? rosterPlanFor(data, player, monthKey, monthly, false) : preview;
  setMonthlyRosterAction(player.id, monthKey, monthly, cancelGalletas)
    .then(() => commit(applyRosterPlanLocally(data, player, monthKey, monthly, plan)))
    .catch((err) => setError(err instanceof Error ? err.message : monthly ? "No se pudo agregar al roster de fijos." : "No se pudo quitar del roster de fijos."));
}


export function PageTitle({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-2xl font-black uppercase tracking-tight text-white">{title}</h1>
        {description ? <p className="mt-1 text-sm leading-6 text-(--muted)">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`panel p-4 ${className}`}>{children}</section>;
}

export function Button({
  children,
  onClick,
  type = "button",
  variant = "primary",
  className = "",
  disabled,
  title,
}: {
  children: React.ReactNode;
  onClick?: () => void | Promise<void>;
  type?: "button" | "submit";
  variant?: "primary" | "secondary" | "danger";
  className?: string;
  disabled?: boolean;
  title?: string;
}) {
  const variants = {
    primary: "bg-(--green) text-(--bg-deep) hover:bg-(--green-dark) hover:text-white border-(--green)",
    secondary: "bg-white/[0.06] text-white hover:bg-white/[0.12] border-(--border)",
    danger: "bg-red-700 text-white hover:bg-red-800 border-red-700",
  };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md border px-3 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

export function CtaLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-(--green) bg-(--green) px-3 text-sm font-bold text-(--bg-deep) transition hover:bg-(--green-dark) hover:text-white"
    >
      {children}
    </Link>
  );
}

export function AdminOnlyNotice({ label = "Solo admin puede editar esta vista." }: { label?: string }) {
  return (
    <div className="mb-4 flex items-center gap-2 rounded-md border border-(--lime)/30 bg-(--lime)/10 px-3 py-2 text-sm text-(--lime)">
      <Shield size={16} />
      {label}
    </div>
  );
}

export function PaymentBadge({ status }: { status: PaymentStatus }) {
  const styles = {
    paid: "bg-(--green)/15 text-(--green) ring-(--green)/30",
    unpaid: "bg-(--red)/15 text-(--red) ring-(--red)/30",
    promised: "bg-(--gold)/15 text-(--gold) ring-(--gold)/30",
  };
  return <span className={`rounded-full px-2 py-1 text-xs font-bold ring-1 ${styles[status]}`}>{PAYMENT_STATUS_LABEL[status]}</span>;
}

export function Stat({
  label,
  value,
  tone = "default",
  icon,
  size = "md",
  highlight = false,
}: {
  label: string;
  value: string | number;
  tone?: "default" | "green" | "red" | "gold";
  icon?: React.ReactNode;
  size?: "md" | "lg";
  highlight?: boolean;
}) {
  const iconToneClass = {
    default: "bg-white/10 text-white",
    green: "bg-(--green)/15 text-(--green)",
    red: "bg-(--red)/15 text-(--red)",
    gold: "bg-(--gold)/15 text-(--gold)",
  }[tone];
  const highlightClass = highlight
    ? {
        default: "ring-2 ring-white/30 bg-white/5",
        green: "ring-2 ring-(--green)/40 bg-(--green)/10",
        red: "ring-2 ring-(--red)/40 bg-(--red)/10",
        gold: "ring-2 ring-(--gold)/40 bg-(--gold)/10",
      }[tone]
    : "";
  const sizeClass = highlight ? "text-4xl" : size === "lg" ? "text-3xl" : "text-2xl";
  return (
    <Card className={`flex items-start justify-between gap-3 ${highlightClass}`}>
      <div>
        <p className="text-xs font-bold uppercase tracking-wide text-(--muted)">{label}</p>
        <p className={`mt-2 font-black text-white ${sizeClass}`}>{value}</p>
      </div>
      {icon ? <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${iconToneClass}`}>{icon}</span> : null}
    </Card>
  );
}


export function CopyBlock({ title, text }: { title: string; text: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      // Clipboard access denegado o no disponible; el botón simplemente no confirma.
    }
  }
  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-bold text-white">{title}</h3>
        <Button variant="secondary" onClick={copy}>
          <Clipboard size={16} />
          {copied ? "Copiado" : "Copiar"}
        </Button>
      </div>
      <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-md bg-(--bg-deep) p-3 text-xs leading-5 text-(--muted)">{text}</pre>
    </Card>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);
  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); event.stopPropagation(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }} className="modal-dialog">
      <div
        className="panel modal-surface w-full max-w-lg overflow-auto rounded-b-none rounded-t-2xl sm:rounded-2xl"
        style={{ maxHeight: "calc(90dvh - env(safe-area-inset-bottom, 0px))", paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}

      >
        <div className="sticky top-0 mb-3 flex items-center justify-between gap-3 bg-(--panel-strong) px-4 pt-4">
          <h2 id={titleId} className="text-lg font-black text-white">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-(--muted) hover:bg-white/[0.08] hover:text-white" aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>
        <div className="px-4">
          {children}
        </div>
      </div>
    </dialog>
  );
}


export function starsText(value: number) {
  return value.toFixed(1).replace(".", ",");
}

export function HandicapStars({ value }: { value: number }) {
  return (
    <span role="img" aria-label={`${starsText(value)} de 5 estrellas`} className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-bold tabular-nums text-(--gold) sm:text-xs">
      <span aria-hidden="true" className="relative inline-block leading-none text-white/25">★★★★★
        <span className="absolute inset-y-0 left-0 overflow-hidden text-(--gold)" style={{ width: `${value * 20}%` }}>★★★★★</span>
      </span>
      {starsText(value)}
    </span>
  );
}

function DuelPicker({ options }: { options: { row: MatchPlayer; role: string; value: number; team: string }[] }) {
  const [ids, setIds] = useState(["", ""]);
  const [left, right] = ids.map(id => options.find(item => item.row.id === id));
  if (options.length < 2) return null;
  return (
    <div className="mt-3 rounded-md bg-black/20 p-2">
      <h3 className="mb-2 text-xs font-bold">Jugador vs. jugador</h3>
      <div className="grid grid-cols-2 gap-2 text-center">
        {[left, right].map((item, i) => (
          <div key={i} className="min-w-0">
            <select aria-label={`Jugador ${i + 1} del duelo`} value={item?.row.id ?? ""}
              className="h-9 w-full rounded-md border border-white/10 bg-(--panel-strong) px-1 text-xs"
              onChange={e => setIds(ids.map((id, index) => index === i ? e.target.value : id))}>
              <option value="">Elegir jugador</option>
              {options.map(option => (
                <option key={option.row.id} value={option.row.id} disabled={option.row.id === ids[1 - i]}>
                  {option.row.name} · {option.team}
                </option>
              ))}
            </select>
            {item && <p className="mt-1 text-xs">{item.role} <HandicapStars value={item.value} /></p>}
          </div>
        ))}
      </div>
      {left && right && <p className="mt-2 text-center text-xs font-semibold text-white">
        {left.value === right.value ? "Hándicap idéntico" : `${(left.value > right.value ? left : right).row.name} tiene ${starsText(Math.abs(left.value - right.value))} ★ más`}
      </p>}
    </div>
  );
}

export function HandicapComparison({ teams, players, standings, onEditPlayer, canAssign, showDuels, unassigned = [] }: {
  showDuels: boolean;
  canAssign: boolean;
  unassigned?: MatchPlayer[];
  onEditPlayer?: (playerId: string) => void;
  teams: { name: string; color: MatchTeamColor; rows: MatchPlayer[]; assign: (rowId: string) => void }[];
  players: Player[];
  standings: Map<string, PlayerStanding>;
}) {
  const sides = teams.map(team => team.rows.map(row => {
    const player = playerForMatchRow(row, players);
    const standing = standingForMatchRow(row, players, standings);
    return {
      row, playerId: player?.id, team: team.name, role: lineupRole(player),
      value: handicapFor(player, standing), base: handicapFor(player), form: standing?.performance,
    };
  }).sort((a, b) => b.value - a.value || a.row.name.localeCompare(b.row.name, "es")));
  const pending = canAssign ? unassigned : [];
  if (!teams.length || (!pending.length && !sides.some(side => side.length))) return null;

  function reassignMenu(row: MatchPlayer, from: number, role: string) {
    if (!canAssign) return null;
    const destinations = teams.map((team, index) => ({ team, index })).filter(dest => dest.index !== from);
    const rivals = from < 0 ? [] : destinations.flatMap(({ team, index }) =>
      sides[index].filter(item => item.role === role).map(item => ({ team, rival: item.row })));
    return (
      <select aria-label={`Reasignar a ${row.name} · ${role}`} value=""
        className="mt-1 h-9 w-full max-w-48 rounded-md border border-white/15 bg-(--panel-strong) px-1 text-xs font-semibold text-white"
        onChange={event => {
          const value = event.target.value;
          const swap = rivals.find(({ rival }) => value === `swap:${rival.id}`);
          if (swap) {
            swap.team.assign(row.id);
            teams[from].assign(swap.rival.id);
          } else if (value) {
            teams[Number(value)].assign(row.id);
          }
        }}>
        <option value="" disabled>{from < 0 ? "Asignar a…" : "Reasignar…"}</option>
        {rivals.length > 0 && (
          <optgroup label={`Intercambiar · ${role}`}>
            {rivals.map(({ team, rival }) => (
              <option key={rival.id} value={`swap:${rival.id}`}>↔ {rival.name} · {team.name}</option>
            ))}
          </optgroup>
        )}
        {destinations.map(({ team, index }) => <option key={index} value={index}>Mover a {team.name}</option>)}
      </select>
    );
  }
  const columns = teams.length === 2 ? "grid grid-cols-2" : "grid grid-cols-3";
  const total = (side: typeof sides[number]) => side.reduce((sum, item) => sum + item.value, 0);
  return (
    <section className="mb-4 rounded-lg border border-(--border) bg-white/[0.03] p-3">
      <h2 className="font-bold text-white">{canAssign ? "Reasignar por posición" : "Hándicap por posición"}</h2>
      {canAssign && <p className="my-1 text-sm text-white">Abre una posición para intercambiar rivales o mover un jugador. Guarda los equipos para aplicar los cambios.</p>}
      <p className="mb-3 text-xs text-(--muted)">Hándicap por posición · Promedio por jugador. Pulsa el nombre para {onEditPlayer ? "editar la ficha" : "ver la ficha"} y las estrellas para ver el cálculo.</p>
      <div className={`${columns} gap-2 text-center`}>
        {teams.map((team, i) => (
          <div key={i} className={`min-w-0 rounded-md py-2 text-sm font-bold ${MATCH_TEAM_COLOR_CLASSES[team.color].bg} ${MATCH_TEAM_COLOR_CLASSES[team.color].text}`}>
            <p className="break-words">{team.name}</p>
            {sides[i].length ? <HandicapStars value={total(sides[i]) / sides[i].length} /> : "Sin jugadores"}
            <p className="text-xs text-(--muted)">{sides[i].length} jug. · {starsText(total(sides[i]))} ★</p>
          </div>
        ))}
      </div>
      {showDuels && <DuelPicker options={sides.flat()} />}
      {[...playingRoles, "Todas", "Sin definir"].map(role => {
        const groups = sides.map(side => side.filter(item => item.role === role));
        const count = Math.max(...groups.map(group => group.length));
        const waiting = pending.filter(row => lineupRole(playerForMatchRow(row, players)) === role);
        if (!count && !waiting.length) return null;
        return (
          <details key={role} className="mt-2 border-t border-white/10 text-sm">
            <summary className="cursor-pointer pt-2 font-semibold text-white">
              {role}
              {waiting.length > 0 && <span className="ml-2 text-xs text-(--gold)">{waiting.length} sin equipo</span>}
              <span className={`${columns} mt-1 gap-2 text-center`}>
                {groups.map((group, i) => (
                  <span key={i} className="min-w-0 text-xs text-(--muted)">
                    {group.length ? <><HandicapStars value={total(group) / group.length} /> <span className="whitespace-nowrap">({group.length} jug.)</span></> : "Sin jugadores"}
                  </span>
                ))}
              </span>
            </summary>
            {waiting.map(row => (
              <div key={row.id} className="mt-2 flex items-center justify-between gap-2 rounded-md bg-black/20 px-2 py-1 text-xs">
                <span>{row.name} · Sin equipo</span>
                {reassignMenu(row, -1, role)}
              </div>
            ))}
            {Array.from({ length: count }, (_, index) => (
              <div key={index} className={`${columns} mt-2 gap-2 text-center`}>
                {groups.map((group, i) => {
                  const item = group[index];
                  if (!item) return <span key={i} className="self-center text-xs text-(--muted)">Sin rival</span>;
                  const playerId = item.playerId;
                  const nameStyle = `inline-block max-w-full break-words px-1 py-1 font-semibold underline decoration-dotted underline-offset-2 hover:text-white ${MATCH_TEAM_COLOR_CLASSES[teams[i].color].text}`;
                  return (
                    <div key={item.row.id} className="min-w-0 rounded-md bg-black/20 p-1 text-xs">
                      {!playerId ? item.row.name : onEditPlayer ? (
                        <button type="button" className={nameStyle} aria-label={`Editar ficha de ${item.row.name}`}
                          onClick={() => onEditPlayer(playerId)}>{item.row.name}</button>
                      ) : (
                        <Link href={`/players/${playerId}`} className={nameStyle}>{item.row.name}</Link>
                      )}
                      <details>
                        <summary className="cursor-pointer py-1" aria-label={`Cálculo de ${item.row.name}, ${starsText(item.value)} de 5 estrellas`}>
                          <HandicapStars value={item.value} />
                        </summary>
                        <p className="mt-1 text-(--muted)">Base {item.base}</p>
                        {item.form ? (
                          <p className="text-(--muted)">Histórico {starsText(item.form.historical)} ({item.form.games} PJ)<br />Reciente {starsText(item.form.recent)}</p>
                        ) : <p className="text-(--muted)">Sin historial</p>}
                      </details>
                      {reassignMenu(item.row, i, role)}
                    </div>
                  );
                })}
              </div>
            ))}
          </details>
        );
      })}
      <p className="mt-3 text-xs text-(--muted)">60 % nivel por posición · 25 % histórico · 15 % últimas cinco apariciones. Victoria 5 ★, empate 3 ★, derrota 1 ★. Sin resultados se usa el nivel manual.</p>
    </section>
  );
}

export function NewMatchTeamSuggestion<T extends TeamAssignableRow>({ rows, players, standings }: { rows: T[]; players: Player[]; standings: Map<string, PlayerStanding> }) {
  const rankedRows = buildRankedTeamRows(rows, players, standings);
  const teamA = rankedRows.filter((item) => item.suggestedTeam === "A");
  const teamB = rankedRows.filter((item) => item.suggestedTeam === "B");
  const pointsA = teamA.reduce((sum, item) => sum + (item.standing?.points ?? 0), 0);
  const pointsB = teamB.reduce((sum, item) => sum + (item.standing?.points ?? 0), 0);
  const pairs: (typeof rankedRows)[] = [];
  for (const item of rankedRows) {
    if (pairs.at(-1)?.[0].duel !== item.duel) pairs.push([]);
    pairs[pairs.length - 1].push(item);
  }

  if (rankedRows.length === 0) {
    return (
      <div className="rounded-md border border-(--border) bg-white/[0.04] p-3">
        <p className="text-sm font-semibold text-white">Sin jugadores confirmados para sugerir equipos.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-md border border-(--border) bg-white/[0.04] p-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-black uppercase tracking-wide text-white">Duelos sugeridos</p>
          <p className="mt-1 text-xs text-(--muted)">Primero los arqueros. Se enfrentan niveles similares por posición. Los jugadores de Todas completan parejas y el ranking desempata.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 text-right text-xs font-black uppercase">
          <span className="rounded-md border border-(--red)/35 bg-(--red)/10 px-3 py-2 text-(--red)">Rojo {teamA.length} - {pointsA} pts</span>
          <span className="rounded-md border border-(--gold)/40 bg-(--gold)/10 px-3 py-2 text-(--gold)">Amarillo {teamB.length} - {pointsB} pts</span>
        </div>
      </div>
      <div className="grid gap-2 lg:grid-cols-2">
        {pairs.map((pair, pairIndex) => (
          <div key={pairIndex} className="grid gap-2 rounded-md border border-white/10 bg-black/10 p-2 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
            {pair.map((item, positionInPair) => {
              const isArq = playerForMatchRow(item.row, players)?.isGoalkeeper === true;
              return (
                <div key={`${item.index}-${item.row.name}`} className={`min-w-0 rounded-md border px-3 py-2 ${positionInPair ? "order-3" : "order-1"} ${item.suggestedTeam === "A" ? "border-(--red)/35 bg-(--red)/10" : "border-(--gold)/40 bg-(--gold)/10"}`}>
                  <p className="text-xs font-black uppercase tracking-wide text-(--muted)">#{rankedRows.indexOf(item) + 1} - {TEAM_NAME[item.suggestedTeam]}</p>
                  <p className="truncate font-semibold text-white">
                    {item.row.name}
                    {isArq ? (
                      <span className="ml-1 inline-flex items-center rounded bg-amber-500/15 px-1 py-0.5 text-[8px] font-black text-amber-500 uppercase tracking-wider gap-0.5" title="Arquero">
                        🧤 ARQ
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs font-semibold text-(--gold)">{item.displayRole} · <HandicapStars value={item.handicap} /> · {item.standing?.points ?? 0} pts</p>
                </div>
              );
            })}
            {pair.length === 1 ? <span className="order-2 text-xs text-(--muted)">Sin rival directo</span> : null}
            {pair.length === 2 ? <span className="order-2 text-center text-[10px] font-black text-(--muted)">VS</span> : null}
          </div>
        ))}
      </div>
    </div>
  );
}


export function Input({ label, value, onChange, type = "text" }: { label: string; value: string; onChange: (value: string) => void; type?: string }) {
  return (
    <label className="space-y-1 text-sm font-medium text-(--muted)">
      <span>{label}</span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full rounded-md border border-(--border) bg-(--panel-strong) px-3 text-sm text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--lime)"
      />
    </label>
  );
}


export function royalTeamRankingTotal(rows: MatchPlayer[], players: Player[], standings: Map<string, PlayerStanding>, teamId: string) {
  return rows
    .filter((row) => row.teamId === teamId && row.attendanceStatus === "confirmed")
    .reduce((sum, row) => sum + (standingForMatchRow(row, players, standings)?.points ?? 0), 0);
}

export function RoyalTeamRoster({
  compareRows,
  teams,
  rows,
  players,
  standings,
  isAdmin,
  onRenameTeam,
  onAssignTeam,
}: {
  teams: MatchTeam[];
  rows: MatchPlayer[];
  players: Player[];
  standings: Map<string, PlayerStanding>;
  isAdmin: boolean;
  compareRows?: (a: MatchPlayer, b: MatchPlayer) => number;
  onRenameTeam: (teamId: string, patch: Partial<Pick<MatchTeam, "name" | "color">>) => void;
  onAssignTeam: (rowId: string, teamId: string) => void;
}) {
  const confirmedRows = rows.filter((row) => row.attendanceStatus === "confirmed");
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      {teams.map((team) => {
        const colorClasses = MATCH_TEAM_COLOR_CLASSES[team.color];
        const teamRows = confirmedRows.filter((row) => row.teamId === team.id).sort(compareRows ?? ((a, b) => comparePositions(playerForMatchRow(a, players), playerForMatchRow(b, players), standings)));
        const points = royalTeamRankingTotal(rows, players, standings, team.id);
        return (
          <div key={team.id} className={`space-y-2 rounded-md border p-3 ${colorClasses.border} ${colorClasses.bg}`}>
            {isAdmin ? (
              <div className="flex items-center gap-2">
                <input
                  value={team.name}
                  onChange={(event) => onRenameTeam(team.id, { name: event.target.value })}
                  className="min-w-0 flex-1 rounded-md border border-white/10 bg-black/20 px-2 py-1 text-xs font-black uppercase tracking-wide text-white outline-none"
                />
                <select
                  value={team.color}
                  onChange={(event) => onRenameTeam(team.id, { color: event.target.value as MatchTeamColor })}
                  className="rounded-md border border-white/10 bg-black/20 px-1 py-1 text-[10px] font-bold text-white outline-none"
                >
                  {(Object.keys(MATCH_TEAM_COLOR_LABEL) as MatchTeamColor[]).map((color) => (
                    <option key={color} value={color}>{MATCH_TEAM_COLOR_LABEL[color]}</option>
                  ))}
                </select>
              </div>
            ) : (
              <p className={`text-sm font-black uppercase tracking-wide ${colorClasses.text}`}>{team.name}</p>
            )}
            <p className={`text-xs font-black uppercase ${colorClasses.text}`}>{teamRows.length} jug · {points} pts · {starsText(teamHandicap(teamRows, players, standings))} ★</p>
            <ul className="space-y-1">
              {teamRows.map((row) => {
                const player = playerForMatchRow(row, players);
                return (
                  <li key={row.id} className="flex items-center justify-between gap-2 rounded border border-white/10 bg-black/10 px-2 py-1">
                    <span className="truncate text-xs font-semibold text-white">
                      {row.name}
                       · {lineupRole(player)} · <HandicapStars value={handicapFor(player, standingForMatchRow(row, players, standings))} />
                    </span>
                    {isAdmin ? (
                      <select
                        value={team.id}
                        onChange={(event) => onAssignTeam(row.id, event.target.value)}
                        className="rounded border border-white/10 bg-black/30 px-1 py-0.5 text-[10px] font-bold text-white outline-none"
                      >
                        {teams.map((option) => (
                          <option key={option.id} value={option.id}>{option.name}</option>
                        ))}
                      </select>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}


export function PositionFields({ player, onChange }: { player: Player; onChange: (player: Player) => void }) {
  const roles = rolesFor(player);
  const levels = player.positionProfile?.levels ?? {};
  const all = roles.length === playingRoles.length;
  function update(selected: Position[], nextLevels = levels) {
    const ordered = playingRoles.filter(p => selected.includes(p));
    const position = ordered.length === 4 ? "Todas" : ordered[0] ?? "Todas";
    onChange({ ...player, isGoalkeeper: position === "Arquero", positionProfile: { position, roles: ordered, levels: nextLevels } });
  }
  return (
    <fieldset className="space-y-2 text-sm text-white">
      <legend className="font-bold">Posiciones y hándicap</legend>
      {playingRoles.map(role => (
        <div key={role} className="flex min-h-10 items-center justify-between gap-2 border-b border-white/10">
          <label className="flex flex-1 items-center gap-2 py-2">
            <input type="checkbox" className="size-4 accent-(--green)" checked={roles.includes(role)}
              onChange={e => update(e.target.checked ? [...roles, role] : roles.filter(p => p !== role))} />
            {role}
          </label>
          {roles.includes(role) && (
            <select aria-label={`Nivel manual de ${role}`} className="h-9 rounded-md bg-(--panel-strong) px-2" value={levels[role] ?? ""}
              onChange={e => {
                const next = { ...levels };
                if (e.target.value) next[role] = Number(e.target.value) as Player["skillLevel"];
                else delete next[role];
                update(roles, next);
              }}>
              <option value="">General ({player.skillLevel ?? 3})</option>
              {[1, 2, 3, 4, 5].map(n => <option key={n}>{n}</option>)}
            </select>
          )}
        </div>
      ))}
      <label className="flex items-center gap-2 py-2 font-bold">
        <input type="checkbox" className="size-4 accent-(--green)" checked={all} onChange={e => update(e.target.checked ? playingRoles : [])} />
        Todas
      </label>
      <p className="text-xs text-(--muted)">El nivel manual aporta el 60 % del hándicap cuando hay resultados. Puedes marcar varias. Cada posición conserva su nivel de 1 (inicial) a 5 (avanzado) en todos los partidos. Sin marcas se usa el nivel general.</p>
    </fieldset>
  );
}

export function PlayerEditorForm({ player, onSave, players = [], allowMerge = true }: { player: Player; onSave: (patch: Partial<Player>) => void; players?: Player[]; allowMerge?: boolean }) {
  const [draft, setDraft] = useState(player);
  const whatsapp = whatsappHref(draft.phone);

  const [mergeTargetId, setMergeTargetId] = useState("");
  const [isMerging, startMergeTransition] = useTransition();
  const [mergeError, setMergeError] = useState("");


  const otherPlayers = useMemo(() => {
    return players
      .filter((p) => p.id !== player.id)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [players, player.id]);

  function handleMerge() {
    if (!mergeTargetId) return;
    const target = otherPlayers.find((p) => p.id === mergeTargetId);
    if (!target) return;
    if (!confirm(`¿Estás seguro de fusionar a ${player.name} dentro de ${target.name}? Esta acción es irreversible, moverá todos sus registros y eliminará a ${player.name}.`)) {
      return;
    }

    startMergeTransition(async () => {
      try {
        await mergePlayersAction(player.id, mergeTargetId);
        window.location.reload();
      } catch (err) {
        setMergeError(err instanceof Error ? err.message : "Error al fusionar jugadores.");
      }
    });
  }

  return (
    <div className="space-y-3">
      <Input label="Nombre" value={draft.name} onChange={(value) => setDraft({ ...draft, name: value })} />
      <Input label="Pseudonimo" value={draft.nickname} onChange={(value) => setDraft({ ...draft, nickname: value })} />
      <Input label="Sigla (3 caracteres)" value={draft.shortName} onChange={(value) => setDraft({ ...draft, shortName: value.slice(0, 3).toUpperCase() })} />
      <Input label="Telefono" value={draft.phone} onChange={(value) => setDraft({ ...draft, phone: value })} />
      <div className="flex gap-4">
        <label className="flex items-center gap-2 text-sm font-medium text-(--muted)">
          <input type="checkbox" checked={draft.active} onChange={(event) => setDraft({ ...draft, active: event.target.checked })} />
          <span>Activo</span>
        </label>
      </div>
      <PositionFields player={draft} onChange={setDraft} />
      <div className="flex flex-wrap gap-2 pt-2">
        <Button onClick={() => onSave(draft)}><Save size={16} />Guardar</Button>
        {whatsapp ? (
          <a href={whatsapp} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-(--green) bg-(--green) px-3 text-sm font-bold text-(--bg-deep) hover:bg-(--green-dark) hover:text-white"><MessageCircle size={16} />WhatsApp</a>
        ) : null}
      </div>

      {allowMerge && otherPlayers.length > 0 ? (
        <div className="border-t border-white/10 pt-4 mt-4 space-y-3">
          <h3 className="text-sm font-bold uppercase tracking-wider text-amber-500">Fusionar Jugador (Irreversible)</h3>
          <p className="text-xs text-(--muted)">
            Transfiere todos los partidos y pagos de <b>{player.name}</b> a otro jugador, y luego elimina la cuenta de <b>{player.name}</b>.
          </p>
          <div className="flex gap-2">
            <select
              value={mergeTargetId}
              onChange={(e) => setMergeTargetId(e.target.value)}
              className="h-10 flex-1 rounded-md border border-(--border) bg-(--panel-strong) px-3 text-sm text-white"
              disabled={isMerging}
            >
              <option value="">-- Seleccionar jugador de destino --</option>
              {otherPlayers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.paymentPlan === "monthly" ? "mensual" : "galleta"})
                </option>
              ))}
            </select>
            <Button
              variant="secondary"
              onClick={handleMerge}
              disabled={!mergeTargetId || isMerging}
              className="border-amber-500/40 text-amber-500 hover:bg-amber-500 hover:text-white"
            >
              Fusionar
            </Button>
          </div>
          {mergeError ? <p className="text-xs text-red-400 font-semibold">{mergeError}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

export function PlayerMergeForm({ player, players, onMerged }: { player: Player; players: Player[]; onMerged: (targetId: string) => void }) {
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [error, setError] = useState("");
  const [isMerging, startMergeTransition] = useTransition();
  const otherPlayers = useMemo(() => players.filter((item) => item.id !== player.id).sort((a, b) => a.name.localeCompare(b.name)), [players, player.id]);
  const target = otherPlayers.find((item) => item.id === mergeTargetId);

  function merge() {
    if (!target) return;
    if (!confirm(`¿Estás seguro de fusionar a ${player.name} dentro de ${target.name}? Esta acción es irreversible, moverá todos sus registros y eliminará a ${player.name}.`)) return;
    startMergeTransition(async () => {
      try {
        await mergePlayersAction(player.id, target.id);
        onMerged(target.id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo fusionar el jugador.");
      }
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-(--muted)">Los partidos y pagos de <b className="text-white">{player.name}</b> pasarán al jugador destino. Esta acción no se puede deshacer.</p>
      <label className="space-y-1 text-sm font-medium text-(--muted)"><span>Jugador destino</span><select value={mergeTargetId} onChange={(event) => setMergeTargetId(event.target.value)} disabled={isMerging} className="h-10 w-full rounded-md border border-(--border) bg-(--panel-strong) px-3 text-sm text-white"><option value="">-- Seleccionar jugador --</option>{otherPlayers.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.paymentPlan === "monthly" ? "mensual" : "galleta"})</option>)}</select></label>
      {error ? <p className="text-sm font-semibold text-(--red)">{error}</p> : null}
      <div className="flex justify-end"><Button variant="secondary" onClick={merge} disabled={!target || isMerging} className="border-amber-500/40 text-amber-500 hover:bg-amber-500 hover:text-white">{isMerging ? "Fusionando..." : "Fusionar jugador"}</Button></div>
    </div>
  );
}
