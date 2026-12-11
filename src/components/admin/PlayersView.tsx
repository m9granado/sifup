"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, Clock, MessageCircle, Pencil, Plus, Save, Shield, TriangleAlert, X } from "lucide-react";
import { useIsAdmin } from "./AuthMode";
import { AdminOnlyNotice, Button, Card, Input, Modal, PageTitle, PaymentBadge, PlayerEditorForm, PlayerMergeForm, changeRosterMembership, useSifupData, whatsappHref, type InitialDataProps } from "./ui";
import { removePlayerLoginAction, saveMonthlyPaymentAction, savePlayerAction, savePlayerLoginAction, setMatchPlayerPaymentStatusAction, type PlayerLoginInput } from "@/app/actions";
import type { PlayerLogin } from "@/lib/auth";
import { todayInSantiago } from "@/lib/sifup-date";
import { buildStandingsMap, computePlayerStats, pointsForMatchRow } from "@/lib/standings";
import { currentMonthKey, formatCurrency, isPlayerMonthlyForMonth, matchRowBelongsToPlayer, monthLabel, monthlyPaymentFor, newPlayerId, syncSavedPlayer, upsertMonthlyPayment, upsertPlayer } from "@/lib/store";
import type { Match, MatchPlayer, MatchResult, MonthlyPayment, Player, SifupData } from "@/lib/types";

function pendingForMatchRow(row: MatchPlayer) {
  return Math.max(row.amountDue - row.amountPaid, 0);
}


export function PlayersPage({ initialData }: InitialDataProps) {
  const isAdmin = useIsAdmin();
  const { data, commit } = useSifupData(initialData);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [editingPlayer, setEditingPlayer] = useState<Player | null>(null);

  function addPlayer() {
    if (!name.trim()) return;
    const now = new Date().toISOString();
    const player: Player = { id: newPlayerId(name.trim(), data.players.map((item) => item.id)), name: name.trim(), nickname: name.trim().split(" ")[0], phone: "", paymentPlan: "perMatch", skillLevel: 3, active: true, shortName: name.trim().slice(0, 3).toUpperCase(), isGoalkeeper: name.toLowerCase().includes("arquero"), createdAt: now, updatedAt: now };
    savePlayerAction(player)
      .then(() => {
        commit(upsertPlayer(data, player));
        setName("");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo guardar el jugador."));
  }

  function savePlayer(patch: Partial<Player>) {
    if (!editingPlayer) return;
    const updated = { ...editingPlayer, ...patch, updatedAt: new Date().toISOString() };
    savePlayerAction(updated)
      .then(() => {
        commit(syncSavedPlayer(data, updated));
        setEditingPlayer(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo guardar el jugador."));
  }

  const visiblePlayers = isAdmin ? data.players : data.players.filter((player) => player.active);
  const month = currentMonthKey();

  return (
    <>
      <PageTitle title="Jugadores" description={isAdmin ? "Oficiales: mensualidad del mes actual e historico de pagos. Galletas: deuda acumulada por partido." : "Lista publica de jugadores activos."} />
      {!isAdmin ? <AdminOnlyNotice label="Vista publica: telefonos, WhatsApp y edicion quedan ocultos." /> : null}
      {error ? <p className="mb-4 rounded-md bg-(--gold)/15 px-3 py-2 text-sm font-bold text-(--gold)">{error}</p> : null}
      {isAdmin ? <Card className="mb-4 flex gap-2"><input className="h-10 min-w-0 flex-1 rounded-md border border-(--border) bg-(--panel-strong) px-3 text-sm text-white" value={name} onChange={(event) => setName(event.target.value)} placeholder="Nombre del jugador nuevo" /><Button onClick={addPlayer}><Plus size={16} />Agregar</Button></Card> : null}
      <Card className="space-y-3">
        <div>
          <h2 className="font-semibold">Jugadores</h2>
          <p className="text-xs text-(--muted)">Ordena por cualquier columna.</p>
        </div>
        <PlayerDirectoryTable players={visiblePlayers} data={data} month={month} isAdmin={isAdmin} onEdit={setEditingPlayer} />
      </Card>
      {editingPlayer ? (
        <Modal title={`Editar ${editingPlayer.name}`} onClose={() => setEditingPlayer(null)}>
          <PlayerEditorForm player={editingPlayer} onSave={savePlayer} players={data.players} allowMerge={false} />
        </Modal>
      ) : null}
    </>
  );
}

function PaymentHistory({ payments }: { payments: MonthlyPayment[] }) {
  const recent = [...payments].sort((a, b) => a.monthKey.localeCompare(b.monthKey)).slice(-6);
  if (recent.length === 0) return null;
  const styles = {
    paid: "bg-(--green)/15 text-(--green)",
    unpaid: "bg-(--red)/15 text-(--red)",
    promised: "bg-(--gold)/15 text-(--gold)",
  };
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {recent.map((payment) => (
        <span
          key={payment.id}
          title={`${payment.monthKey}: ${payment.paymentStatus}`}
          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${styles[payment.paymentStatus]}`}
        >
          {payment.monthKey.slice(5)}
        </span>
      ))}
    </div>
  );
}

type PlayerDirectorySortKey = "position" | "name" | "plan" | "nickname" | "played" | "points" | "status" | "debt";

function PlayerDirectoryTable({ players, data, month, isAdmin, onEdit }: { players: Player[]; data: SifupData; month: string; isAdmin: boolean; onEdit: (player: Player) => void }) {
  const canViewFinances = Boolean(data.clubFinance.id);
  const [sort, setSort] = useState<{ key: PlayerDirectorySortKey; direction: "asc" | "desc" }>({ key: "name", direction: "asc" });
  const rows = players.map((player) => {
    const isMonthly = isPlayerMonthlyForMonth(player.id, month, data.players, data.monthlyPayments);
    const payment = isMonthly ? monthlyPaymentFor(player, month, data.monthlyPayments.find((item) => item.playerId === player.id && item.monthKey === month)) : undefined;
    const debt = isMonthly
      ? data.monthlyPayments.filter((item) => item.playerId === player.id).reduce((sum, item) => sum + Math.max(item.expectedAmount - item.amountPaid, 0), 0)
      : data.matchPlayers.filter((item) => item.playerId === player.id).reduce((sum, item) => sum + Math.max(item.amountDue - item.amountPaid, 0), 0);
    const history = payment ? upsertMonthlyPayment(data.monthlyPayments.filter((item) => item.playerId === player.id), payment) : [];
    const stats = computePlayerStats(player, data);
    return { player, isMonthly, payment, debt, history, played: stats.played, points: stats.points };
  });
  const sortedRows = [...rows].sort((left, right) => {
    const value = (row: typeof rows[number]) => {
      if (sort.key === "position") return row.player.isGoalkeeper ? "Arquero" : "Jugador de campo";
      if (sort.key === "name") return row.player.name;
      if (sort.key === "plan") return row.isMonthly ? "monthly" : "perMatch";
      if (sort.key === "nickname") return row.player.nickname;
      if (sort.key === "played") return row.played;
      if (sort.key === "points") return row.points;
      if (sort.key === "status") return row.payment?.paymentStatus ?? "";
      return row.debt;
    };
    const leftValue = value(left);
    const rightValue = value(right);
    const comparison = typeof leftValue === "number" && typeof rightValue === "number" ? leftValue - rightValue : String(leftValue).localeCompare(String(rightValue), "es");
    return sort.direction === "asc" ? comparison : -comparison;
  });
  const toggleSort = (key: PlayerDirectorySortKey) => setSort((current) => ({ key, direction: current.key === key && current.direction === "asc" ? "desc" : "asc" }));
  const columns: { key: PlayerDirectorySortKey; label: string; className?: string }[] = [
    { key: "position", label: "Posición", className: "text-left" },
    { key: "name", label: "Jugador", className: "text-left" },
    { key: "plan", label: "Tipo" },
    { key: "nickname", label: "Apodo", className: "text-left" },
    { key: "played", label: "PJ" },
    { key: "points", label: "Pts", className: "text-(--gold)" },
    { key: "status", label: "Pago" },
    { key: "debt", label: "Deuda" },
  ];

  return (
    <div className="overflow-x-auto rounded-lg border border-(--border)">
      <table className="w-full min-w-[520px] text-sm">
        <thead className="border-b border-(--border) bg-white/[0.04] text-[10px] font-black uppercase tracking-wide text-(--muted)">
          <tr>
            {columns.filter(column => canViewFinances || !["plan", "status", "debt"].includes(column.key)).map((column) => {
              const active = sort.key === column.key;
              return <th key={column.key} aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"} className={`px-3 py-2 text-center ${column.className ?? ""}`}><button type="button" onClick={() => toggleSort(column.key)} className="inline-flex items-center gap-1 hover:text-white">{column.label}<span aria-hidden="true" className={active ? "text-white" : "text-(--muted)/60"}>{active ? (sort.direction === "asc" ? "↑" : "↓") : "↕"}</span></button></th>;
            })}
            {canViewFinances ? <th className="px-3 py-2 text-center">Historial</th> : null}
            {isAdmin ? <th className="px-3 py-2 text-center">Acciones</th> : null}
          </tr>
        </thead>
        <tbody>
          {sortedRows.map(({ player, isMonthly, payment, debt, history, played, points }) => {
            const whatsapp = whatsappHref(player.phone);
            return <tr key={player.id} className="border-b border-(--border) last:border-0 hover:bg-white/[0.04]">
              <td className="px-3 py-2 text-center"><span aria-label={player.isGoalkeeper ? "Arquero" : "Jugador de campo"} title={player.isGoalkeeper ? "Arquero" : "Jugador de campo"} className={`inline-flex h-9 w-9 items-center justify-center rounded-full text-xl ring-2 ${player.isGoalkeeper ? "bg-amber-400 text-(--bg-deep) ring-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.65)]" : "bg-emerald-950 ring-(--green)/70 shadow-[0_0_12px_rgba(18,214,154,0.35)]"}`}>{player.isGoalkeeper ? "🧤" : "⚽"}</span></td>
              <td className="px-3 py-3 font-bold text-white"><Link href={`/players/${player.id}`} className="hover:underline">{player.name}</Link></td>
              {canViewFinances ? <td className="px-3 py-3 text-center text-xs font-bold text-(--muted)">{isMonthly ? "Oficial" : "Galleta"}</td> : null}
              <td className="px-3 py-3 text-(--muted)">{player.nickname || "Sin pseudónimo"}</td>
              <td className="px-3 py-3 text-center font-bold text-white">{played}</td>
              <td className="px-3 py-3 text-center font-black text-(--gold)">{points}</td>
              {canViewFinances ? <><td className="px-3 py-3 text-center">{isMonthly ? <PaymentBadge status={payment?.paymentStatus ?? "unpaid"} /> : <span className="text-xs font-bold text-(--muted)">Por partido</span>}</td>
              <td className={`px-3 py-3 text-center font-bold ${debt > 0 ? "text-(--red)" : "text-(--green)"}`}>{formatCurrency(debt)}</td>
              <td className="px-3 py-3">{isMonthly ? <PaymentHistory payments={history} /> : <span className="text-xs text-(--muted)">—</span>}</td></> : null}
              {isAdmin ? <td className="px-3 py-2"><div className="flex justify-center gap-1">{whatsapp ? <a href={whatsapp} target="_blank" rel="noreferrer" className="rounded-md p-1.5 text-(--green) hover:bg-(--green)/15" aria-label={`WhatsApp ${player.name}`} title="WhatsApp"><MessageCircle size={16} /></a> : null}<button type="button" onClick={() => onEdit(player)} className="rounded-md p-1.5 text-(--muted) hover:bg-white/[0.14]" aria-label={`Editar ${player.name}`} title="Editar"><Pencil size={16} /></button></div></td> : null}
            </tr>;
          })}
        </tbody>
      </table>
    </div>
  );
}


function PlayerLoginForm({
  playerId,
  login,
  onClose,
  onSaved,
}: {
  playerId: string;
  login: PlayerLogin | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [email, setEmail] = useState(login?.email ?? "");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"admin" | "member">(login?.role ?? "member");
  const [active, setActive] = useState(login?.active ?? true);
  const [error, setError] = useState("");
  const [isSaving, startSaving] = useTransition();

  function save() {
    const input: PlayerLoginInput = { email, password: password || undefined, role, active };
    startSaving(async () => {
      try {
        await savePlayerLoginAction(playerId, input);
        onSaved();
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar el acceso.");
      }
    });
  }

  function remove() {
    if (!confirm("¿Quitar el acceso de este jugador? Ya no va a poder iniciar sesion.")) return;
    startSaving(async () => {
      try {
        await removePlayerLoginAction(playerId);
        onSaved();
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo quitar el acceso.");
      }
    });
  }

  return (
    <div className="space-y-3">
      <Input label="Email" value={email} onChange={setEmail} type="email" />
      <Input label={login ? "Nuevo password (dejar vacio para no cambiarlo)" : "Password"} value={password} onChange={setPassword} type="password" />
      <label className="flex items-center gap-2 text-sm font-medium text-(--muted)">
        <input type="checkbox" checked={role === "admin"} onChange={(event) => setRole(event.target.checked ? "admin" : "member")} disabled={isSaving} />
        <span>Administrador (acceso total)</span>
      </label>
      <label className="flex items-center gap-2 text-sm font-medium text-(--muted)">
        <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} disabled={isSaving} />
        <span>Cuenta activa</span>
      </label>
      {error ? <p className="text-sm font-semibold text-(--red)">{error}</p> : null}
      <div className="flex flex-wrap gap-2 pt-2">
        <Button onClick={save} disabled={isSaving}><Save size={16} />Guardar acceso</Button>
        {login ? (
          <Button variant="secondary" onClick={remove} disabled={isSaving} className="border-(--red)/40 text-(--red) hover:bg-(--red) hover:text-white">
            Quitar acceso
          </Button>
        ) : null}
      </div>
    </div>
  );
}

type PlayerHistoryItem = { row: MatchPlayer | undefined; match: Match; result: MatchResult | undefined };

function playerHistoryDetails(item: PlayerHistoryItem, today: string) {
  const result = item.result;
  const row = item.row;
  const isFutureMatch = item.match.date > today;
  const isConfirmed = row?.attendanceStatus === "confirmed";
  const didNotAttend = !isFutureMatch && (!row || row.attendanceStatus === "out");
  const isPending = !didNotAttend && (!isConfirmed || !result || row?.team === "none");
  const isDraw = isConfirmed && result?.winner === "draw" && row?.team !== "none";
  const isWin = Boolean(isConfirmed && result && !isDraw && row?.team !== "none" && result.winner === row?.team);
  const attendance = isFutureMatch
    ? "Pendiente"
    : !row || row.attendanceStatus === "out"
    ? "No estuvo"
    : row.attendanceStatus === "confirmed"
      ? "Confirmado"
      : row.attendanceStatus === "maybe"
        ? "Tal vez"
        : "En espera";
  const outcome = didNotAttend ? "No estuvo" : isPending ? (isConfirmed ? "Pendiente" : attendance) : isDraw ? "Empate" : isWin ? "Victoria" : "Derrota";
  const points = row && isConfirmed ? pointsForMatchRow(row, result) : 0;
  return { attendance, didNotAttend, isPending, isDraw, isWin, outcome, points, debt: row ? pendingForMatchRow(row) : 0 };
}

function PlayerHistoryTable({ items, today, onToggleMatchPaid }: { items: PlayerHistoryItem[]; today: string; onToggleMatchPaid?: (row: MatchPlayer, paid: boolean) => void }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-(--border)">
      <table className={`w-full text-sm ${onToggleMatchPaid ? "min-w-[560px]" : "min-w-[480px]"}`}>
        <thead className="border-b border-(--border) bg-white/[0.04] text-[10px] font-black uppercase tracking-wide text-(--muted)">
          <tr>
            <th className="px-3 py-2 text-left">Fecha</th>
            <th className="px-3 py-2 text-center">Pts</th>
            <th className="px-3 py-2 text-center">Estado</th>
            <th className="px-3 py-2 text-center">Deuda</th>
            {onToggleMatchPaid ? <th className="px-3 py-2 text-center">Pago</th> : null}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const details = playerHistoryDetails(item, today);
            const iconClass = details.didNotAttend
              ? "border border-white/20 bg-white/[0.03] text-(--muted)"
              : details.isPending
                ? "border border-white/20 bg-white/[0.03] text-(--muted)"
                : details.isDraw
                  ? "border border-(--gold)/45 bg-(--gold)/15 text-(--gold)"
                  : details.isWin
                    ? "bg-(--green) text-(--bg-deep)"
                    : "bg-(--red)/90 text-white";
            return (
            <tr key={item.match.id} className={`border-b border-(--border) last:border-0 hover:bg-white/[0.04]`}>
                <td className="px-3 py-3 font-bold text-white"><Link href={`/matches/${item.match.id}`} className="hover:underline">{item.match.date}</Link></td>
                <td className={`px-3 py-3 text-center font-black ${details.isPending || details.didNotAttend ? "text-(--muted)" : "text-(--gold)"}`}>{details.isPending || details.didNotAttend ? "—" : `+${details.points}`}</td>
                <td className="px-3 py-3"><span className="flex items-center justify-center gap-2"><span className={`flex h-7 w-7 items-center justify-center rounded-full ${iconClass}`} title={details.outcome}>{details.didNotAttend ? <X size={14} strokeWidth={3} /> : details.isPending ? null : details.isDraw ? <strong>−</strong> : details.isWin ? <Check size={15} strokeWidth={4} /> : <X size={14} strokeWidth={3} />}</span><span className={`text-xs font-bold ${details.isDraw ? "text-(--gold)" : "text-(--muted)"}`}>{details.outcome}</span></span></td>
                <td className={`px-3 py-3 text-center font-bold ${details.debt > 0 ? "text-(--red)" : "text-(--muted)"}`}>{details.debt > 0 ? formatCurrency(details.debt) : item.row && item.row.amountDue > 0 && item.row.amountPaid > 0 ? <span className="text-(--green)">Pagó {formatCurrency(item.row.amountPaid)}</span> : "—"}</td>
                {onToggleMatchPaid ? (
                  <td className="px-3 py-2 text-center">
                    {item.row && item.row.amountDue > 0 ? (
                      <button
                        type="button"
                        onClick={() => onToggleMatchPaid(item.row as MatchPlayer, details.debt === 0)}
                        title={details.debt === 0 ? "Deshacer pago" : "Marcar como pagado"}
                        className={`inline-flex min-h-9 items-center justify-center rounded-md border px-2.5 text-xs font-black transition ${details.debt === 0 ? "border-(--border) bg-white/[0.04] text-(--muted) hover:bg-white/[0.1]" : "border-(--green)/45 bg-(--green)/12 text-(--green) hover:bg-(--green)/25"}`}
                      >
                        {details.debt === 0 ? "Deshacer" : "Marcar pagado"}
                      </button>
                    ) : null}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type PlayerMonthSummary = {
  monthKey: string;
  items: PlayerHistoryItem[];
  isMonthly: boolean;
  isFutureMonth: boolean;
  paid: boolean;
  paidAt?: string;
  tone: "paid" | "debt" | "neutral";
  label: string;
  galletaDebt: number;
  monthlyDebt: number;
  lastPaidOn?: string;
};

function monthTitle(monthKey: string) {
  const label = monthLabel(monthKey);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function monthShortLabel(monthKey: string) {
  return new Intl.DateTimeFormat("es-CL", { month: "short" }).format(new Date(`${monthKey}-10T12:00:00`)).replace(".", "");
}

// Un único criterio de estado de pago por mes, compartido por el bloque de comportamiento y el historial.
function buildPlayerMonthSummaries(player: Player, history: PlayerHistoryItem[], players: Player[], monthlyPayments: MonthlyPayment[], today: string): PlayerMonthSummary[] {
  const nowMonthKey = currentMonthKey();
  const playerMonthlyPayments = monthlyPayments.filter((payment) => payment.playerId === player.id);
  const groups = new Map<string, PlayerHistoryItem[]>();
  for (const item of history) {
    const key = item.match.date.slice(0, 7);
    const list = groups.get(key);
    if (list) list.push(item);
    else groups.set(key, [item]);
  }
  for (const payment of playerMonthlyPayments) {
    if (!groups.has(payment.monthKey)) groups.set(payment.monthKey, []);
  }

  return [...groups.keys()].sort((a, b) => b.localeCompare(a)).map((monthKey) => {
    const items = [...(groups.get(monthKey) ?? [])].sort((a, b) => `${b.match.date} ${b.match.time}`.localeCompare(`${a.match.date} ${a.match.time}`));
    const isMonthly = isPlayerMonthlyForMonth(player.id, monthKey, players, monthlyPayments);
    const isFutureMonth = monthKey > nowMonthKey;
    const payment = isMonthly ? monthlyPaymentFor(player, monthKey, playerMonthlyPayments.find((item) => item.monthKey === monthKey)) : undefined;
    const paid = payment?.paymentStatus === "paid";
    const galletaDebt = items.reduce((sum, item) => sum + playerHistoryDetails(item, today).debt, 0);
    const monthlyDebt = payment && !paid ? Math.max(payment.expectedAmount - payment.amountPaid, 0) : 0;
    const allFuture = items.length > 0 && items.every((item) => item.match.date > today);
    const played = items.some((item) => item.row?.attendanceStatus === "confirmed" && item.match.date <= today);
    const galletaPaid = items.reduce((sum, item) => sum + (item.row?.amountPaid ?? 0), 0);
    const paidMatchDates = items.filter((item) => (item.row?.amountPaid ?? 0) > 0).map((item) => item.match.date);
    const lastPaidOn = [paid ? payment?.paidAt?.slice(0, 10) : undefined, ...paidMatchDates].filter(Boolean).sort().pop();

    const hasDebt = galletaDebt > 0 || (isMonthly && !paid && !isFutureMonth);
    let label: string;
    if (isMonthly) {
      label = paid ? "Mensualidad pagada" : isFutureMonth ? "Mes futuro" : "Mensualidad pendiente";
    } else if (galletaDebt > 0) {
      label = `Galleta: debe ${formatCurrency(galletaDebt)}`;
    } else if (isFutureMonth || allFuture) {
      label = "Por jugar";
    } else if (!played) {
      label = "No jugó";
    } else {
      label = galletaPaid > 0 ? "Galleta pagada" : "Sin deuda";
    }
    const tone: PlayerMonthSummary["tone"] = hasDebt
      ? "debt"
      : isMonthly
        ? (paid ? "paid" : "neutral")
        : (isFutureMonth || allFuture || !played ? "neutral" : "paid");
    return { monthKey, items, isMonthly, isFutureMonth, paid, paidAt: payment?.paidAt, tone, label, galletaDebt, monthlyDebt, lastPaidOn };
  });
}

const monthToneClass = {
  paid: "border-(--green)/45 bg-(--green)/12 text-(--green)",
  debt: "border-(--red)/45 bg-(--red)/12 text-(--red)",
  neutral: "border-(--border) bg-white/[0.04] text-(--muted)",
} as const;

function MonthToneIcon({ tone, size = 14 }: { tone: PlayerMonthSummary["tone"]; size?: number }) {
  if (tone === "paid") return <Check size={size} strokeWidth={3} aria-hidden="true" />;
  if (tone === "debt") return <TriangleAlert size={size} strokeWidth={2.5} aria-hidden="true" />;
  return <Clock size={size} strokeWidth={2.5} aria-hidden="true" />;
}

function openMonthSection(monthKey: string) {
  const section = document.getElementById(`mes-${monthKey}`);
  if (section instanceof HTMLDetailsElement) section.open = true;
}

function PlayerPaymentBehavior({ stats, summaries }: { stats: ReturnType<typeof computePlayerStats>; summaries: PlayerMonthSummary[] }) {
  const hasDebt = stats.pendingDebt > 0;
  const debtEntries = summaries.flatMap((summary) => [
    ...(summary.galletaDebt > 0 ? [{ monthKey: summary.monthKey, kind: summary.isMonthly ? "Galleta (mes oficial)" : "Galleta", amount: summary.galletaDebt }] : []),
    ...(summary.monthlyDebt > 0 ? [{ monthKey: summary.monthKey, kind: "Mensualidad", amount: summary.monthlyDebt }] : []),
  ]);
  const evaluated = summaries.filter((summary) => summary.tone !== "neutral");
  const onTime = evaluated.filter((summary) => summary.tone === "paid").length;
  const lastPaidOn = summaries.map((summary) => summary.lastPaidOn).filter(Boolean).sort().pop();
  const oldestDebt = debtEntries.map((entry) => entry.monthKey).sort()[0];
  const recent = summaries.slice(0, 6).reverse();
  const tint = hasDebt ? "border-(--red)/30 bg-(--red)/10" : "border-(--green)/30 bg-(--green)/10";
  const accent = hasDebt ? "text-(--red)" : "text-(--green)";

  return (
    <Card className={`mt-4 space-y-4 ${tint}`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-black uppercase tracking-wide text-(--muted)">Comportamiento de pagos</p>
          <p className={`mt-1 text-sm font-black uppercase tracking-wide ${accent}`}>{hasDebt ? "Con deuda" : "Al dia"}</p>
        </div>
        <p className={`text-4xl font-black leading-none ${accent}`}>{formatCurrency(stats.pendingDebt)}</p>
      </div>

      {debtEntries.length > 0 ? (
        <ul className="space-y-1.5">
          {debtEntries.map((entry) => (
            <li key={`${entry.monthKey}-${entry.kind}`}>
              <a href={`#mes-${entry.monthKey}`} onClick={() => openMonthSection(entry.monthKey)} className="flex items-center justify-between gap-3 rounded-md border border-(--red)/25 bg-black/20 px-3 py-2 text-sm font-bold text-white transition hover:bg-black/30">
                <span>{monthTitle(entry.monthKey)} <span className="text-(--muted)">· {entry.kind}</span></span>
                <span className="text-(--red)">{formatCurrency(entry.amount)}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}

      <dl className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-md bg-black/20 px-2 py-2">
          <dt className="text-[11px] font-bold text-(--muted)">Meses al dia</dt>
          <dd className="mt-0.5 text-base font-black text-white">{onTime} de {evaluated.length}</dd>
        </div>
        <div className="rounded-md bg-black/20 px-2 py-2">
          <dt className="text-[11px] font-bold text-(--muted)">Ultimo pago</dt>
          <dd className="mt-0.5 text-base font-black text-white">{lastPaidOn ?? "—"}</dd>
        </div>
        <div className="rounded-md bg-black/20 px-2 py-2">
          <dt className="text-[11px] font-bold text-(--muted)">Deuda mas antigua</dt>
          <dd className="mt-0.5 text-base font-black text-white">{oldestDebt ? monthTitle(oldestDebt) : "—"}</dd>
        </div>
      </dl>

      {recent.length > 0 ? (
        <div>
          <p className="mb-2 text-[11px] font-bold text-(--muted)">Ultimos {recent.length} meses</p>
          <ol className="flex gap-2">
            {recent.map((summary) => (
              <li key={summary.monthKey} className="flex flex-1 flex-col items-center gap-1">
                <a
                  href={`#mes-${summary.monthKey}`}
                  onClick={() => openMonthSection(summary.monthKey)}
                  title={`${monthLabel(summary.monthKey)}: ${summary.label}`}
                  aria-label={`${monthLabel(summary.monthKey)}: ${summary.label}`}
                  className={`flex h-9 w-9 items-center justify-center rounded-full border ${monthToneClass[summary.tone]}`}
                >
                  <MonthToneIcon tone={summary.tone} />
                </a>
                <span className="text-[11px] font-bold capitalize text-(--muted)">{monthShortLabel(summary.monthKey)}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </Card>
  );
}

function PlayerMonthlyHistory({
  summaries,
  isAdmin,
  today,
  onToggleRoster,
  onTogglePaid,
  onToggleMatchPaid,
  onCancelGalleta,
}: {
  summaries: PlayerMonthSummary[];
  isAdmin: boolean;
  today: string;
  onToggleRoster: (monthKey: string, shouldBeMonthly: boolean) => void;
  onTogglePaid: (monthKey: string, paid: boolean) => void;
  onToggleMatchPaid: (row: MatchPlayer, paid: boolean) => void;
  onCancelGalleta: (monthKey: string) => void;
}) {
  if (summaries.length === 0) return <p className="text-sm text-(--muted)">Todavia no jugo ningun partido.</p>;

  const nowMonthKey = currentMonthKey();

  return (
    <div className="space-y-3">
      {summaries.map((summary) => {
        const { monthKey, items, isMonthly, isFutureMonth, paid } = summary;
        const chipTone: PlayerMonthSummary["tone"] = isMonthly ? (paid ? "paid" : isFutureMonth ? "neutral" : "debt") : summary.tone;
        const chipClass = `inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-black ${monthToneClass[chipTone]}`;
        const paidTitle = paid ? `Pagado${summary.paidAt ? ` el ${summary.paidAt.slice(0, 10)}` : ""}` : isFutureMonth ? "Mes futuro" : "Pendiente";
        // Abiertos: mes actual/futuro y cualquier mes con deuda. Los meses anteriores al dia quedan colapsados.
        const defaultOpen = monthKey >= nowMonthKey || summary.tone === "debt";
        const showAdminControls = isAdmin;

        return (
          <details key={monthKey} id={`mes-${monthKey}`} open={defaultOpen} className="group scroll-mt-44 rounded-lg border border-(--border) bg-white/[0.02]">
            <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center justify-between gap-2 p-3 [&::-webkit-details-marker]:hidden">
              <div className="flex items-center gap-2">
                <ChevronRight size={16} aria-hidden="true" className="text-(--muted) transition-transform group-open:rotate-90" />
                <h3 className="text-sm font-black uppercase tracking-wide text-white">{monthLabel(monthKey)}</h3>
                <span className="rounded border border-(--border) px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-(--muted)">{isMonthly ? "Oficial" : "Galleta"}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className={chipClass} title={isMonthly ? paidTitle : undefined}>
                  <MonthToneIcon tone={chipTone} size={13} />
                  {summary.label}
                </span>
                {isMonthly && summary.galletaDebt > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-(--gold)/45 bg-(--gold)/12 px-3 py-1.5 text-xs font-black text-(--gold)" title="Tiene una galleta pendiente aunque el mes es de mensualidad">
                    <TriangleAlert size={13} strokeWidth={2.5} aria-hidden="true" />
                    + Galleta {formatCurrency(summary.galletaDebt)} pendiente
                  </span>
                ) : null}
              </div>
            </summary>
            <div className="space-y-2 px-3 pb-3">
              {showAdminControls ? (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-(--border) bg-white/[0.03] px-2.5 text-xs font-bold text-(--muted)">
                    <input type="checkbox" className="h-4 w-4 accent-(--cyan)" checked={isMonthly} onChange={(event) => onToggleRoster(monthKey, event.target.checked)} />
                    Mensual este mes
                  </label>
                  {isMonthly && summary.galletaDebt > 0 ? (
                    <button type="button" onClick={() => onCancelGalleta(monthKey)} title="La mensualidad cubre los partidos del mes: deja la galleta pendiente en $0" className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-(--gold)/45 bg-(--gold)/12 px-3 text-xs font-black text-(--gold) transition hover:bg-(--gold)/25">
                      Cancelar galleta ({formatCurrency(summary.galletaDebt)})
                    </button>
                  ) : null}
                  {isMonthly && !isFutureMonth ? (
                    <button type="button" title={paidTitle} onClick={() => onTogglePaid(monthKey, paid)} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-(--border) bg-white/[0.06] px-3 text-xs font-black text-white transition hover:bg-white/[0.12]">
                      {paid ? "Marcar mensualidad como pendiente" : "Marcar mensualidad como pagada"}
                    </button>
                  ) : null}
                </div>
              ) : null}
              {items.length > 0 ? <PlayerHistoryTable items={items} today={today} onToggleMatchPaid={isAdmin ? onToggleMatchPaid : undefined} /> : <p className="px-1 text-sm text-(--muted)">Sin partidos registrados este mes.</p>}
            </div>
          </details>
        );
      })}
    </div>
  );
}


const linkButtonClass = "inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md border px-3 text-sm font-bold transition bg-white/[0.06] text-white hover:bg-white/[0.12] border-(--border)";

export function PlayerDetailPage({
  id,
  initialData,
  playerLogin = null,
  canManageLogins = false,
}: { id: string; playerLogin?: PlayerLogin | null; canManageLogins?: boolean } & InitialDataProps) {
  const isAdmin = useIsAdmin();
  const { data, commit } = useSifupData(initialData);
  const [error, setError] = useState("");
  const player = data.players.find((item) => item.id === id);
  if (!player) return <PageTitle title="Jugador no encontrado" description="No existe en la base de datos." />;

  const stats = computePlayerStats(player, data);
  const standings = buildStandingsMap(data);
  const standing = standings.get(player.id) ?? standings.get(player.name.toLowerCase());
  const history = data.matches.map((match) => ({
    match,
    row: data.matchPlayers.find((row) => row.matchId === match.id && matchRowBelongsToPlayer(row, player, data.players)),
    result: data.results.find((item) => item.matchId === match.id),
  }));
  const editHref = `/players/${player.id}/edit`;
  const today = todayInSantiago();
  const monthSummaries = buildPlayerMonthSummaries(player, history, data.players, data.monthlyPayments, today);

  function toggleMonthlyRoster(monthKey: string, shouldBeMonthly: boolean) {
    if (!player) return;
    changeRosterMembership(data, commit, setError, player, monthKey, shouldBeMonthly);
  }

  function cancelMonthGalletas(monthKey: string) {
    if (!player) return;
    changeRosterMembership(data, commit, setError, player, monthKey, true, false);
  }

  function toggleMatchPaid(row: MatchPlayer, paid: boolean) {
    const updated: MatchPlayer = paid
      ? { ...row, paymentStatus: "unpaid", amountPaid: 0, updatedAt: new Date().toISOString() }
      : { ...row, paymentStatus: "paid", amountPaid: row.amountDue, updatedAt: new Date().toISOString() };
    setMatchPlayerPaymentStatusAction(row.id, paid ? "unpaid" : "paid")
      .then(() => commit({ ...data, matchPlayers: data.matchPlayers.map((item) => (item.id === row.id ? updated : item)) }))
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo registrar el pago."));
  }

  function toggleMonthlyPaid(monthKey: string, paid: boolean) {
    if (!player) return;
    const existing = data.monthlyPayments.find((item) => item.playerId === player.id && item.monthKey === monthKey);
    const base = monthlyPaymentFor(player, monthKey, existing);
    const now = new Date().toISOString();
    const updated: MonthlyPayment = paid
      ? { ...base, paymentStatus: "unpaid", amountPaid: 0, paidAt: undefined, updatedAt: now }
      : { ...base, paymentStatus: "paid", amountPaid: base.expectedAmount, paidAt: now, updatedAt: now };
    saveMonthlyPaymentAction(updated)
      .then(() => commit({ ...data, monthlyPayments: upsertMonthlyPayment(data.monthlyPayments, updated) }))
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo registrar el pago."));
  }

  return (
    <>
      <header className="player-head flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-(--gold)/45 bg-(--gold)/15 text-lg font-black text-(--gold)" aria-hidden="true">
            {player.name.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-xl font-black uppercase leading-tight tracking-tight text-white sm:text-2xl">{player.name}</h1>
            <p className="flex items-center gap-2 text-xs font-bold text-(--muted)">
              {data.clubFinance.id ? <span className={`rounded border px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wide ${isPlayerMonthlyForMonth(player.id, currentMonthKey(), data.players, data.monthlyPayments) ? "border-(--gold)/45 text-(--gold)" : "border-(--border) text-(--muted)"}`}>
                {isPlayerMonthlyForMonth(player.id, currentMonthKey(), data.players, data.monthlyPayments) ? "Oficial" : "Galleta"}
              </span> : null}
              <span className="truncate">{player.nickname || "Sin pseudonimo"}</span>
            </p>
          </div>
        </div>
        {isAdmin ? <Link href={editHref} className={`${linkButtonClass} h-9 px-2.5`} aria-label="Editar jugador"><Pencil size={16} /><span className="hidden sm:inline">Editar</span></Link> : null}
      </header>
      {error ? <p className="mb-4 rounded-md bg-(--gold)/15 px-3 py-2 text-sm font-bold text-(--gold)">{error}</p> : null}
      {data.clubFinance.id ? <PlayerPaymentBehavior stats={stats} summaries={monthSummaries} /> : null}
      <section className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-(--gold)/25 bg-white/[0.03] px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-(--gold)/45 bg-(--gold)/15 text-base font-black text-(--gold)">
            {standing ? `#${standing.rank}` : "—"}
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-(--gold)">Ranking</p>
            <p className="truncate text-sm font-semibold text-(--muted)">{player.nickname || player.name} · {stats.played} PJ · {stats.form} · {stats.winRate}%</p>
          </div>
        </div>
        <p className="shrink-0 text-3xl font-black leading-none text-(--gold)">{stats.points}<span className="ml-1 text-sm text-(--gold)/70">pts</span></p>
      </section>
      {canManageLogins ? (
        <Card className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-black uppercase tracking-wide text-(--muted)">Acceso al sistema</p>
              <h2 className="mt-1 text-xl font-black text-white">Login</h2>
            </div>
            <Link href={editHref} className={linkButtonClass}>
              <Shield size={16} />
              {playerLogin ? "Editar acceso" : "Crear acceso"}
            </Link>
          </div>
          {playerLogin ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-white">{playerLogin.email}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${playerLogin.role === "admin" ? "bg-(--gold)/15 text-(--gold)" : "bg-white/10 text-(--muted)"}`}>
                {playerLogin.role === "admin" ? "Administrador" : "Miembro"}
              </span>
              {!playerLogin.active ? <span className="rounded-full bg-(--red)/15 px-2 py-0.5 text-xs font-bold text-(--red)">Inactivo</span> : null}
            </div>
          ) : (
            <p className="text-sm text-(--muted)">Este jugador todavia no tiene una cuenta para iniciar sesion.</p>
          )}
        </Card>
      ) : null}
      {data.clubFinance.id ? <Card className="mt-4 space-y-3">
        <div>
          <p className="text-xs font-black uppercase tracking-wide text-(--muted)">Trayectoria</p>
          <h2 className="mt-1 text-xl font-black text-white">Historial de pagos y partidos</h2>
        </div>
        <PlayerMonthlyHistory
          summaries={monthSummaries}
          today={today}
          isAdmin={isAdmin}
          onToggleRoster={toggleMonthlyRoster}
          onTogglePaid={toggleMonthlyPaid}
          onToggleMatchPaid={toggleMatchPaid}
          onCancelGalleta={cancelMonthGalletas}
        />
      </Card> : <Card className="mt-4 space-y-3"><h2 className="text-xl font-black text-white">Historial de partidos</h2><ul>{history.filter(item => item.row).map(item => <li key={item.match.id}><Link href={`/matches/${item.match.id}`}>{item.match.date} · {item.match.location}</Link></li>)}</ul></Card>}
    </>
  );
}

export function PlayerEditPage({
  id,
  initialData,
  playerLogin = null,
  canManageLogins = false,
}: { id: string; playerLogin?: PlayerLogin | null; canManageLogins?: boolean } & InitialDataProps) {
  const isAdmin = useIsAdmin();
  const router = useRouter();
  const { data, commit } = useSifupData(initialData);
  const [editingLogin, setEditingLogin] = useState(false);
  const [error, setError] = useState("");
  const player = data.players.find((item) => item.id === id);

  if (!isAdmin) return <PageTitle title="Acceso restringido" description="Solo un administrador puede editar jugadores." />;
  if (!player) return <PageTitle title="Jugador no encontrado" description="No existe en la base de datos." />;

  const backHref = `/players/${player.id}`;

  function savePlayer(patch: Partial<Player>) {
    if (!player) return;
    const updated = { ...player, ...patch, updatedAt: new Date().toISOString() };
    savePlayerAction(updated)
      .then(() => {
        commit({ ...upsertPlayer(data, updated), matchPlayers: data.matchPlayers.map((row) => row.playerId === updated.id ? { ...row, name: updated.name, updatedAt: updated.updatedAt } : row) });
        setError("");
        router.push(backHref);
        router.refresh();
      })
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo guardar el jugador."));
  }

  return (
    <>
      <PageTitle
        title={`Editar ${player.name}`}
        description="Datos del jugador, fusion y acceso al sistema."
        action={<Link href={backHref} className={linkButtonClass}><ChevronLeft size={16} />Volver a la ficha</Link>}
      />
      {error ? <p className="mb-4 rounded-md bg-(--gold)/15 px-3 py-2 text-sm font-bold text-(--gold)">{error}</p> : null}
      <Card className="space-y-3">
        <h2 className="text-lg font-black text-white">Datos del jugador</h2>
        <PlayerEditorForm player={player} onSave={savePlayer} allowMerge={false} />
      </Card>
      {canManageLogins ? (
        <Card className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-black uppercase tracking-wide text-(--muted)">Acceso al sistema</p>
              <h2 className="mt-1 text-xl font-black text-white">Login</h2>
            </div>
            {!editingLogin ? (
              <Button variant="secondary" onClick={() => setEditingLogin(true)}>
                <Shield size={16} />
                {playerLogin ? "Editar acceso" : "Crear acceso"}
              </Button>
            ) : null}
          </div>
          {editingLogin ? (
            <PlayerLoginForm playerId={player.id} login={playerLogin} onClose={() => setEditingLogin(false)} onSaved={() => router.refresh()} />
          ) : playerLogin ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-white">{playerLogin.email}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${playerLogin.role === "admin" ? "bg-(--gold)/15 text-(--gold)" : "bg-white/10 text-(--muted)"}`}>
                {playerLogin.role === "admin" ? "Administrador" : "Miembro"}
              </span>
              {!playerLogin.active ? <span className="rounded-full bg-(--red)/15 px-2 py-0.5 text-xs font-bold text-(--red)">Inactivo</span> : null}
            </div>
          ) : (
            <p className="text-sm text-(--muted)">Este jugador todavia no tiene una cuenta para iniciar sesion.</p>
          )}
        </Card>
      ) : null}
      {canManageLogins && data.clubFinance.id ? <Card className="mt-4 space-y-3">
        <h2 className="text-lg font-black text-amber-500">Fusionar jugador</h2>
        <PlayerMergeForm player={player} players={data.players} onMerged={(targetId) => { router.replace(`/players/${targetId}`); router.refresh(); }} />
      </Card> : null}
    </>
  );
}
