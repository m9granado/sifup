"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, MessageCircle, Pencil, Plus, Save, Shield } from "lucide-react";
import { usePermission } from "./AuthMode";
import { HandicapStars, AdminOnlyNotice, Button, Card, Input, Modal, PageTitle, PaymentBadge, PlayerEditorForm, PlayerMergeForm, changeRosterMembership, useSifupData, whatsappHref, type InitialDataProps } from "./ui";
import { removePlayerLoginAction, saveMonthlyPaymentAction, savePlayerAction, savePlayerLoginAction, setMatchPlayerPaymentStatusAction, type PlayerLoginInput } from "@/app/actions";
import type { PlayerLogin } from "@/lib/auth";
import { Dot, matchOutcome, outcomes } from "./MatchForm";
import { TEAM_NAME, STANDINGS_WINDOW } from "@/lib/sifup-constants";
import { todayInSantiago } from "@/lib/sifup-date";
import { roleLabel, handicapFor, buildStandingsMap, computePlayerStats, rankingMatches } from "@/lib/standings";
import { currentMonthKey, formatCurrency, isPlayerMonthlyForMonth, matchRowBelongsToPlayer, monthLabel, monthlyPaymentFor, newPlayerId, syncSavedPlayer, upsertMonthlyPayment, upsertPlayer } from "@/lib/store";
import type { Match, MatchPlayer, MonthlyPayment, Player, SifupData } from "@/lib/types";

function pendingForMatchRow(row: MatchPlayer) {
  return Math.max(row.amountDue - row.amountPaid, 0);
}


export function PlayersPage({ initialData }: InitialDataProps) {
  const isAdmin = usePermission("players");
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
  const ratings = buildStandingsMap(data);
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
      if (sort.key === "position") return roleLabel(row.player);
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
              <td className="px-3 py-2 text-center text-xs font-bold">{player.isGoalkeeper ? "🧤 " : ""}{roleLabel(player)} <HandicapStars value={handicapFor(player, ratings.get(player.id))} /></td>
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


function PlayerAccessCard({ playerId, playerLogin, editHref }: {
  playerId: string;
  playerLogin: PlayerLogin | null;
  editHref?: string;
}) {
  const router = useRouter();
  const [editingLogin, setEditingLogin] = useState(false);
  return (
    <Card className="mt-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-black uppercase tracking-wide text-(--muted)">Acceso al sistema</p>
          <h2 className="mt-1 text-xl font-black text-white">Cuenta</h2>
        </div>
        {editHref ? (
          <Link href={editHref} className={linkButtonClass}>
            <Shield size={16} />
            {playerLogin ? "Editar acceso" : "Crear acceso"}
          </Link>
        ) : !editingLogin ? (
          <Button variant="secondary" onClick={() => setEditingLogin(true)}>
            <Shield size={16} />
            {playerLogin ? "Editar acceso" : "Crear acceso"}
          </Button>
        ) : null}
      </div>
      {editingLogin ? (
        <PlayerLoginForm playerId={playerId} login={playerLogin} onClose={() => setEditingLogin(false)} onSaved={() => router.refresh()} />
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
      <Input label={login ? "Nueva clave (dejar en blanco para mantenerla)" : "Clave"} value={password} onChange={setPassword} type="password" />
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

type PlayerHistoryItem = { row: MatchPlayer | undefined; match: Match };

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
  amount: number;
};

function monthTitle(monthKey: string) {
  const label = monthLabel(monthKey);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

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
    const galletaDebt = items.reduce((sum, item) => sum + (item.row && item.match.date <= today && item.match.status !== "suspended" ? pendingForMatchRow(item.row) : 0), 0);
    const monthlyDebt = payment && !paid && !isFutureMonth ? Math.max(payment.expectedAmount - payment.amountPaid, 0) : 0;
    const allFuture = items.length > 0 && items.every((item) => item.match.date > today);
    const played = items.some((item) => item.row?.attendanceStatus === "confirmed" && item.match.date <= today);
    const galletaPaid = items.reduce((sum, item) => sum + (item.row?.amountPaid ?? 0), 0);
    const amount = (payment?.expectedAmount ?? 0) + galletaPaid + galletaDebt;
    const hasDebt = monthlyDebt + galletaDebt > 0;
    const tone = hasDebt ? "debt" : paid || galletaPaid > 0 ? "paid" : "neutral";
    const label = hasDebt ? "Pendiente" : tone === "paid" ? "Pagado" : isFutureMonth || allFuture ? "Próximo" : played ? "Sin deuda" : "No jugó";
    return { monthKey, items, isMonthly, isFutureMonth, paid, paidAt: payment?.paidAt, tone, label, galletaDebt, monthlyDebt, amount };
  });
}

const shortDate = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", year: "2-digit" });
function gameDate(date: string) {
  return shortDate.format(new Date(`${date}T12:00:00`)).replaceAll(".", "");
}

const linkButtonClass = "inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md border px-3 text-sm font-bold transition bg-white/[0.06] text-white hover:bg-white/[0.12] border-(--border)";

export function PlayerDetailPage({
  id,
  initialData,
  playerLogin = null,
  canManageLogins = false,
}: { id: string; playerLogin?: PlayerLogin | null; canManageLogins?: boolean } & InitialDataProps) {
  const isAdmin = usePermission("players");
  const canPayments = usePermission("payments");
  const { data, commit } = useSifupData(initialData);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("Partidos");
  const [showSchedule, setShowSchedule] = useState(false);
  const [hideAbsent, setHideAbsent] = useState(false);
  const [manage, setManage] = useState("");
  const player = data.players.find((item) => item.id === id);
  if (!player) return <PageTitle title="Jugador no encontrado" description="No existe en la base de datos." />;

  const stats = computePlayerStats(player, data);
  const standings = buildStandingsMap(data);
  const standing = standings.get(player.id) ?? standings.get(player.name.toLowerCase());
  const history = data.matches.map((match) => ({
    match,
    row: data.matchPlayers.find((row) => row.matchId === match.id && matchRowBelongsToPlayer(row, player, data.players)),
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

  const finance = Boolean(data.clubFinance.id);
  const monthly = finance && isPlayerMonthlyForMonth(id, currentMonthKey(), data.players, data.monthlyPayments);
  const debt = monthSummaries.reduce((sum, m) => sum + m.monthlyDebt + m.galletaDebt, 0);
  const nextFee = [...monthSummaries].reverse().find((m) => m.isFutureMonth && m.isMonthly && !m.paid);
  const selected = canPayments && finance ? monthSummaries.find((m) => m.monthKey === manage) : undefined;
  const tabs = ["Partidos", ...(finance ? ["Pagos"] : []), ...(canManageLogins ? ["Cuenta"] : [])];
  const completed = rankingMatches(data.matches, data.results, data.matchTeams, Infinity);
  const finished = new Set(completed.map((m) => m.id));
  const recent = completed.slice(0, STANDINGS_WINDOW);
  const appearances = new Map(stats.appearances.map((row) => [row.matchId, row]));
  const upcoming = history.filter(({ match }) => match.date >= today && !finished.has(match.id) && match.status !== "suspended" && match.status !== "played")
    .sort((a, b) => (a.match.date + a.match.time).localeCompare(b.match.date + b.match.time));
  const games = history.filter(({ match }) => !upcoming.some((item) => item.match.id === match.id))
    .sort((a, b) => (b.match.date + b.match.time).localeCompare(a.match.date + a.match.time))
    .map(({ match }) => {
      const row = appearances.get(match.id);
      const absent = finished.has(match.id) && !row;
      const outcome = finished.has(match.id) ? matchOutcome(match, row, data) : "none";
      const team = data.matchTeams.find((t) => t.id === row?.teamId)?.name ?? (row && row.team !== "none" ? TEAM_NAME[row.team] : "—");
      return { match, absent, outcome, team, ranked: recent.some((m) => m.id === match.id) };
    }).filter((game) => !hideAbsent || !game.absent);

  return (
    <div className="mx-auto max-w-[1000px]">
      <p className="text-sm text-(--muted)"><Link href="/players" className="hover:underline">Jugadores</Link>　/　Ficha individual</p>
      <header className="my-5 flex items-center gap-3">
        <span aria-hidden="true" className="hidden size-14 shrink-0 place-items-center rounded-full border border-lime-400/25 bg-[#1e311c] text-2xl font-bold text-(--lime) min-[380px]:grid">{player.name[0]?.toUpperCase()}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold wrap-anywhere sm:text-4xl">{player.name}</h1>
            {finance && <span className="rounded-md border border-(--border) px-2 py-1 text-xs text-(--muted)">{monthly ? "Oficial" : "Galleta"}</span>}
          </div>
          <p className="mt-1 text-sm text-(--muted)">Posición: <b className="text-(--lime)">{roleLabel(player)}</b>{player.nickname && player.nickname !== player.name && ` · ${player.nickname}`}</p>
        </div>
        {isAdmin && <Link href={editHref} className={linkButtonClass} aria-label="Editar jugador"><Pencil size={16} /><span className="hidden sm:inline">Editar</span></Link>}
      </header>
      <div className={`grid gap-4 ${finance ? "min-[900px]:grid-cols-[1.65fr_1fr]" : ""}`}>
        <section className="panel space-y-4 p-4 sm:p-5" style={{ background: "linear-gradient(115deg,#102722,#0d1b18)" }}>
          <div className="flex items-center justify-between">
            <h2 className="font-bold sm:text-lg">Últimos {STANDINGS_WINDOW} partidos</h2>
            <Link className="flex items-center text-sm text-(--lime)" href="/standings">Ranking <ChevronRight size={16} /></Link>
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs text-(--muted) min-[440px]:grid-cols-[1fr_1fr_1fr_auto] sm:text-sm">
            <div>Ranking<strong className="block text-2xl text-(--gold) sm:text-3xl">{standing ? `#${standing.rank}` : "—"}</strong></div>
            <div>Puntos<strong className="block text-2xl text-white sm:text-3xl">{stats.points}</strong></div>
            <div>Jugados<strong className="block text-2xl text-white sm:text-3xl">{stats.played}</strong></div>
            <div className="col-span-full flex items-center gap-3 min-[440px]:col-span-1 min-[440px]:block">Racha
              <div className="flex min-h-8 items-center gap-1">{recent.map((m) => <Dot key={m.id} date={gameDate(m.date)} value={matchOutcome(m, appearances.get(m.id), data)} />)}</div>
            </div>
          </div>
          <p className="text-sm text-(--muted)">{stats.wins} G · {stats.draws} E · {stats.losses} P</p>
        </section>
        {finance && <section className="panel flex flex-col justify-between gap-3 p-4 sm:p-5">
          <div className="flex items-center justify-between"><h2 className="font-bold sm:text-lg">{monthly ? "Mensualidad" : "Pagos"}</h2>
            <span className={`rounded-md px-2 py-1 text-xs font-semibold ${debt ? "bg-orange-300/10 text-orange-200" : "bg-emerald-300/10 text-emerald-300"}`}>{debt ? "Pendiente" : "Al día"}</span>
          </div>
          <p className="text-sm text-(--muted)">Saldo pendiente <strong className="block text-2xl text-white">{formatCurrency(debt)}</strong></p>
          {nextFee && <p className="border-t border-(--border) pt-3 text-sm text-(--muted)">Próxima cuota · {monthTitle(nextFee.monthKey)} · {formatCurrency(nextFee.amount)}</p>}
        </section>}
      </div>
      <div className="my-4 flex gap-5 border-b border-(--border)">
        {tabs.map((name) => <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)} className="cursor-pointer border-b-3 border-transparent px-1 py-3 text-sm font-semibold text-(--muted) hover:text-white aria-pressed:border-(--lime) aria-pressed:text-(--lime)">{name}</button>)}
      </div>
      {tab === "Partidos" && <section className="panel px-3 py-4 sm:px-6">
        {upcoming.slice(0, showSchedule ? upcoming.length : 1).map(({ match }, i) => <Link key={match.id} href={`/matches/${match.id}`} className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-(--border) pb-4 text-sm hover:underline">
          <span className="text-(--muted)">{i ? "Programado" : "Próximo partido"}</span><span>{gameDate(match.date)} · {match.time.slice(0, 5)} ›</span>
        </Link>)}
        {upcoming.length > 1 && <button type="button" aria-expanded={showSchedule} onClick={() => setShowSchedule(!showSchedule)} className="mb-1 min-h-9 cursor-pointer text-sm text-(--lime) hover:underline">
          {showSchedule ? "Ocultar próximas fechas" : "Ver próximas fechas"}
        </button>}
        <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
          <h2 className="font-bold sm:text-lg">Historial</h2>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-(--muted)">
            <input type="checkbox" className="size-4 accent-(--lime)" checked={hideAbsent} onChange={(e) => setHideAbsent(e.target.checked)} /> Ocultar ausencias
          </label>
        </div>
        {!games.length && <p className="text-sm text-(--muted)">Sin partidos para mostrar.</p>}
        {games.map(({ match, absent, outcome, team, ranked }) => {
          const [, label, points] = outcomes[outcome];
          const pending = !absent && outcome === "none";
          return <Link key={match.id} href={`/matches/${match.id}`} className="grid min-h-15 grid-cols-[44px_1.4fr_1fr_auto_12px] items-center gap-1 border-t border-(--border) text-xs tabular-nums hover:bg-white/5 sm:grid-cols-[1fr_1.5fr_2fr_1fr_16px] sm:gap-3 sm:text-base">
            <time dateTime={match.date} className={ranked ? "font-bold" : "font-normal text-(--muted)"}>{gameDate(match.date)}</time>
            <span className={`flex flex-wrap items-center gap-1 sm:gap-2 ${absent ? "text-orange-200" : ""}`}>
              {!pending && <Dot value={outcome} />}
              {absent ? "No asistió" : pending ? match.status === "suspended" ? "Suspendido" : "Pendiente" : label}
            </span>
            <span className="text-(--muted) wrap-anywhere">{team}</span>
            <span className={`text-right ${ranked && !absent ? "font-bold text-(--gold)" : "font-normal text-(--muted)"}`}>{pending ? "—" : `${points > 0 ? "+" : ""}${points} ${points === 1 ? "pt" : "pts"}`}</span>
            <ChevronRight className="text-(--muted)" size={14} />
          </Link>;
        })}
      </section>}
      {tab === "Pagos" && finance && <section className="panel px-4 py-2 sm:px-6">
        {!monthSummaries.length && <p className="py-4 text-sm text-(--muted)">Sin pagos registrados.</p>}
        {monthSummaries.map((m) => <div key={m.monthKey} className="flex flex-wrap items-center gap-2 border-b border-(--border) py-4 text-xs last:border-0 sm:gap-5 sm:text-base">
          <div className="flex-1">{monthTitle(m.monthKey)}
            <p className="text-xs text-(--muted)">{m.isMonthly ? "Mensualidad" : "Por partido"}{m.paidAt && m.paid && ` · ${new Date(m.paidAt).toLocaleDateString("es-CL", { timeZone: "America/Santiago" })}`}</p>
          </div>
          <span className={m.tone === "paid" ? "text-emerald-300" : m.tone === "debt" ? "text-orange-200" : "text-(--muted)"}>{m.label}</span>
          <span className="min-w-14 text-right tabular-nums sm:min-w-24">{formatCurrency(m.monthlyDebt + m.galletaDebt || m.amount)}</span>
          {canPayments && <button className="min-h-11 min-w-11 cursor-pointer px-1 text-(--lime) hover:underline" aria-label={`Gestionar ${monthTitle(m.monthKey)}`} onClick={() => { setError(""); setManage(m.monthKey); }}><span className="hidden sm:inline">Gestionar</span> ›</button>}
        </div>)}
      </section>}
      {selected && <Modal title={`${player.name} · ${monthTitle(selected.monthKey)}`} onClose={() => setManage("")}>
        <div className="space-y-4">
          {error && <p role="alert" className="text-orange-200">{error}</p>}
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={selected.isMonthly} onChange={(e) => toggleMonthlyRoster(selected.monthKey, e.target.checked)} /> Mensual este mes
          </label>
          {selected.isMonthly && !selected.isFutureMonth && <Button variant="secondary" onClick={() => toggleMonthlyPaid(selected.monthKey, selected.paid)}>
            Marcar mensualidad como {selected.paid ? "pendiente" : "pagada"}
          </Button>}
          {selected.isMonthly && selected.galletaDebt > 0 && <Button variant="secondary" onClick={() => cancelMonthGalletas(selected.monthKey)}>Cancelar galleta ({formatCurrency(selected.galletaDebt)})</Button>}
          {selected.items.map(({ match, row }) => row && row.amountDue > 0 && <div key={match.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{gameDate(match.date)} · {formatCurrency(row.amountDue)}</span>
            <Button variant="secondary" onClick={() => toggleMatchPaid(row, pendingForMatchRow(row) === 0)}>{pendingForMatchRow(row) ? "Marcar pagado" : "Marcar pendiente"}</Button>
          </div>)}
        </div>
      </Modal>}
      {tab === "Cuenta" && canManageLogins && <PlayerAccessCard playerId={player.id} playerLogin={playerLogin} editHref={editHref} />}
    </div>
  );
}

export function PlayerEditPage({
  id,
  initialData,
  playerLogin = null,
  canManageLogins = false,
}: { id: string; playerLogin?: PlayerLogin | null; canManageLogins?: boolean } & InitialDataProps) {
  const isAdmin = usePermission("players");
  const router = useRouter();
  const { data, commit } = useSifupData(initialData);
  const [error, setError] = useState("");
  const player = data.players.find((item) => item.id === id);

  if (!isAdmin && !canManageLogins) return <PageTitle title="Acceso restringido" description="No tienes permiso para editar jugadores." />;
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
      {isAdmin ? <Card className="space-y-3">
        <h2 className="text-lg font-black text-white">Datos del jugador</h2>
        <PlayerEditorForm player={player} onSave={savePlayer} allowMerge={false} />
      </Card> : null}
      {canManageLogins ? <PlayerAccessCard playerId={player.id} playerLogin={playerLogin} /> : null}
      {canManageLogins && data.clubFinance.id ? <Card className="mt-4 space-y-3">
        <h2 className="text-lg font-black text-amber-500">Fusionar jugador</h2>
        <PlayerMergeForm player={player} players={data.players} onMerged={(targetId) => { router.replace(`/players/${targetId}`); router.refresh(); }} />
      </Card> : null}
    </>
  );
}
