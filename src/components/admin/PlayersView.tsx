"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, MessageCircle, Pencil, Plus, Save, Shield } from "lucide-react";
import { usePermission } from "./AuthMode";
import { Button, Card, Input, Modal, PageTitle, PlayerEditorForm, PlayerMergeForm, changeRosterMembership, useSifupData, whatsappHref, type InitialDataProps } from "./ui";
import { removePlayerLoginAction, saveMonthlyPaymentAction, savePlayerAction, savePlayerLoginAction, setMatchPlayerPaymentStatusAction, type PlayerLoginInput } from "@/app/actions";
import type { PlayerLogin } from "@/lib/auth";
import { Dot, matchOutcome, outcomes } from "./MatchForm";
import { TEAM_NAME, STANDINGS_WINDOW } from "@/lib/sifup-constants";
import { todayInSantiago } from "@/lib/sifup-date";
import { roleLabel, playingRoles, rolesFor, buildStandingsMap, rankingMatches } from "@/lib/standings";
import { currentMonthKey, formatCurrency, isPlayerMonthlyForMonth, matchRowBelongsToPlayer, monthLabel, monthlyPaymentFor, newPlayerId, playerForMatchRow, upsertMonthlyPayment, upsertPlayer } from "@/lib/store";
import type { Match, MatchPlayer, MonthlyPayment, Player } from "@/lib/types";

function pendingForMatchRow(row: MatchPlayer) {
  return Math.max(row.amountDue - row.amountPaid, 0);
}


const grade = new Intl.NumberFormat("es-CL", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fieldClass = "min-h-11 min-w-0 rounded-lg border border-(--border) bg-(--panel-strong) px-2 text-sm text-white sm:px-3";

function searchText(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

function pendingBalance(months: PlayerMonthSummary[]) {
  return months.reduce((sum, m) => sum + m.monthlyDebt + m.galletaDebt, 0);
}

export function PlayersPage({ initialData }: InitialDataProps) {
  const isAdmin = usePermission("players");
  const { data, commit } = useSifupData(initialData);
  const finance = Boolean(data.clubFinance.id);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [plan, setPlan] = useState("");
  const [sort, setSort] = useState("name");
  const month = currentMonthKey();
  const today = todayInSantiago();
  const players = useMemo(() => {
    const standings = buildStandingsMap(data);
    const matchesByPlayer = new Map<string, Map<string, MatchPlayer>>();
    if (finance) {
      for (const row of data.matchPlayers) {
        const player = playerForMatchRow(row, data.players);
        if (!player) continue;
        const matches = matchesByPlayer.get(player.id) ?? new Map<string, MatchPlayer>();
        if (!matches.has(row.matchId)) matches.set(row.matchId, row);
        matchesByPlayer.set(player.id, matches);
      }
    }
    return data.players.filter(player => isAdmin || player.active).map(player => {
      const performance = standings.get(player.id)?.performance;
      const matches = matchesByPlayer.get(player.id);
      const history = finance ? data.matches.map(match => ({ match, row: matches?.get(match.id) })) : [];
      const monthly = finance && isPlayerMonthlyForMonth(player.id, month, data.players, data.monthlyPayments);
      const debt = finance ? pendingBalance(buildPlayerMonthSummaries(player, history, data.players, data.monthlyPayments, today)) : 0;
      return { player, debt, plan: monthly ? "Oficial" : "Galleta", played: performance?.games ?? 0,
        score: performance?.historical ?? 0, search: searchText(`${player.name} ${player.nickname || ""} ${player.shortName || ""}`) };
    });
  }, [data, finance, isAdmin, month, today]);
  const search = searchText(query);
  const rows = players.filter(row => row.search.includes(search) && (!finance || !plan || plan === row.plan)
    && (!role || (role === "Sin definir" ? !rolesFor(row.player).length : rolesFor(row.player).some(r => r === role))))
    .sort((a, b) => {
      const diff = sort === "played" ? b.played - a.played : sort === "score" ? b.score - a.score : sort === "debt" ? b.debt - a.debt : 0;
      return diff || a.player.name.localeCompare(b.player.name, "es");
    });

  function clearFilters() {
    setQuery(""); setPlan(""); setRole("");
  }

  async function addPlayer(position: string) {
    if (!name.trim() || saving || !isAdmin) return;
    const selected = playingRoles.find(r => r === position);
    const now = new Date().toISOString();
    const player: Player = {
      id: newPlayerId(name.trim(), data.players.map(item => item.id)), name: name.trim(), nickname: name.trim().split(" ")[0],
      phone: "", paymentPlan: "perMatch", skillLevel: 3, active: true, shortName: name.trim().slice(0, 3).toUpperCase(),
      isGoalkeeper: selected ? selected === "Arquero" : name.toLowerCase().includes("arquero"), createdAt: now, updatedAt: now,
      ...(selected ? { positionProfile: { position: selected, roles: [selected], levels: {} } } : {}),
    };
    setSaving(true);
    try {
      await savePlayerAction(player);
      commit(upsertPlayer(data, player));
      clearFilters(); setQuery(player.name); setName(""); setAdding(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el jugador.");
    } finally {
      setSaving(false);
    }
  }

  const grid = `grid items-center gap-2 py-3 text-center ${finance ? "grid-cols-[1fr_50px_68px_12px] md:grid-cols-[2fr_1.4fr_.8fr_1fr_1.2fr_16px]" : "grid-cols-[1fr_54px_60px_12px] md:grid-cols-[2fr_1.4fr_.8fr_1fr_16px]"}`;
  return (
    <div className="mx-auto max-w-[1000px]">
      <header className="mb-5 flex items-center justify-between">
        <h1 className="text-2xl font-bold sm:text-3xl">Jugadores</h1>
        {isAdmin && <Button onClick={() => { setError(""); setAdding(true); }}><Plus size={16} />Agregar</Button>}
      </header>
      <div className={`grid grid-cols-2 gap-2 ${finance ? "sm:grid-cols-[2fr_1fr_1fr]" : "sm:grid-cols-[2fr_1fr]"}`}>
        <input className={`${fieldClass} col-span-2 sm:col-span-1`} type="search" aria-label="Buscar por nombre o apodo" placeholder="Buscar por nombre o apodo" value={query} onChange={e => setQuery(e.target.value)} />
        <select className={`${fieldClass} ${finance ? "" : "col-span-2 sm:col-span-1"}`} aria-label="Posición" value={role} onChange={e => setRole(e.target.value)}>
          <option value="">Toda posición</option>{[...playingRoles, "Sin definir"].map(r => <option key={r}>{r}</option>)}
        </select>
        {finance && <select className={fieldClass} aria-label="Tipo de jugador" value={plan} onChange={e => setPlan(e.target.value)}>
          <option value="">Todos los tipos</option><option>Oficial</option><option>Galleta</option>
        </select>}
      </div>
      <div className="my-2 flex items-center justify-between text-xs text-(--muted) sm:text-sm">
        <span aria-live="polite">{rows.length} de {players.length} jugadores</span>
        <select className="min-h-11 cursor-pointer bg-(--bg-deep)" aria-label="Ordenar por" value={sort} onChange={e => setSort(e.target.value)}>
          <option value="name">Nombre A–Z</option><option value="played">Más partidos</option><option value="score">Mejor nota</option>
          {finance && <option value="debt">Mayor deuda</option>}
        </select>
      </div>
      <section className="panel px-3 sm:px-5" aria-label="Directorio de jugadores">
        <div className={`${grid} text-xs text-(--muted) sm:text-sm`}>
          <span className="text-left">Jugador</span><span className="hidden text-left md:block">Posición</span>
          <span className={finance ? "hidden md:block" : ""}>Partidos</span><span>Nota histórica</span>{finance && <span>Saldo pendiente</span>}
        </div>
        {rows.map(({player, plan, played, score, debt}) => (
          <Link key={player.id} href={`/players/${player.id}`} className={`${grid} min-h-17 border-t border-(--border) text-sm tabular-nums hover:bg-white/5 sm:text-base`}>
            <span className="flex min-w-0 items-center gap-3 text-left">
              <span aria-hidden="true" className="hidden size-9 shrink-0 place-items-center rounded-full bg-[#213521] text-(--lime) sm:grid">{player.name[0]?.toUpperCase()}</span>
              <span className="wrap-anywhere"><b>{player.name}</b>
                <small className="block text-xs text-(--muted)">{[!player.active && "Inactivo", finance && plan, player.nickname !== player.name && player.nickname].filter(Boolean).join(" · ")}</small>
                <small className="block text-xs text-(--muted) md:hidden">{roleLabel(player)}</small>
              </span>
            </span>
            <span className="hidden text-left text-sm text-(--muted) md:block">{roleLabel(player)}</span>
            <span className={finance ? "hidden md:block" : ""}>{played}</span>
            <span className="font-semibold">{score ? grade.format(score) : "—"}</span>
            {finance && <span className={`text-xs sm:text-sm ${debt ? "text-orange-200" : "text-(--muted)"}`}>{debt ? formatCurrency(debt) : "Al día"}</span>}
            <ChevronRight size={14} className="text-(--muted)" />
          </Link>
        ))}
        {!rows.length && <div className="border-t border-(--border) py-6 text-center text-sm">No hay jugadores que coincidan. <button className="cursor-pointer text-(--lime)" onClick={clearFilters}>Limpiar filtros</button></div>}
      </section>
      {adding && isAdmin && <Modal title="Nuevo jugador" onClose={() => { if (!saving) setAdding(false); }}>
        <form className="grid gap-4" onSubmit={e => { e.preventDefault(); void addPlayer(String(new FormData(e.currentTarget).get("position"))); }}>
          <input className={fieldClass} aria-label="Nombre del jugador" required placeholder="Nombre del jugador" value={name} onChange={e => setName(e.target.value)} />
          <select className={fieldClass} aria-label="Posición del nuevo jugador" name="position"><option value="">Sin definir</option>{playingRoles.map(r => <option key={r}>{r}</option>)}</select>
          {error && <p role="alert" className="text-orange-200">{error}</p>}
          <Button type="submit" disabled={!name.trim() || saving}>{saving ? "Guardando…" : "Agregar jugador"}</Button>
        </form>
      </Modal>}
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
  const [explain, setExplain] = useState(false);
  const [manage, setManage] = useState("");
  const player = data.players.find((item) => item.id === id);
  const standing = useMemo(() => buildStandingsMap(data).get(id), [data, id]);
  const completed = useMemo(() => rankingMatches(data.matches, data.results, data.matchTeams, Infinity), [data]);
  const { history, appearances } = useMemo(() => {
    const first = new Map<string, MatchPlayer>();
    const appearances = new Map<string, MatchPlayer>();
    for (const row of data.matchPlayers) {
      if (!player || !matchRowBelongsToPlayer(row, player, data.players)) continue;
      if (!first.has(row.matchId)) first.set(row.matchId, row);
      if (row.attendanceStatus === "confirmed") appearances.set(row.matchId, row);
    }
    return { history: data.matches.map(match => ({ match, row: first.get(match.id) })), appearances };
  }, [data, player]);
  if (!player || !standing) return <PageTitle title="Jugador no encontrado" description="No existe en la base de datos." />;

  const career = standing.career;
  const whatsapp = isAdmin ? whatsappHref(player.phone) : null;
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
  const debt = pendingBalance(monthSummaries);
  const nextFee = [...monthSummaries].reverse().find((m) => m.isFutureMonth && m.isMonthly && !m.paid);
  const selected = canPayments && finance ? monthSummaries.find((m) => m.monthKey === manage) : undefined;
  const tabs = ["Partidos", ...(finance ? ["Pagos"] : []), ...(canManageLogins ? ["Cuenta"] : [])];
  const finished = new Set(completed.map((m) => m.id));
  const recent = completed.slice(0, STANDINGS_WINDOW);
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
        {whatsapp && <a href={whatsapp} target="_blank" rel="noreferrer" className={linkButtonClass} aria-label={`WhatsApp ${player.name}`}><MessageCircle size={16} /></a>}
        {isAdmin && <Link href={editHref} className={linkButtonClass} aria-label="Editar jugador"><Pencil size={16} /><span className="hidden sm:inline">Editar</span></Link>}
      </header>
      <div className={`grid gap-4 ${finance ? "min-[900px]:grid-cols-[1.65fr_1fr]" : ""}`}>
        <section className="panel space-y-4 p-4 sm:p-5" style={{ background: "linear-gradient(115deg,#102722,#0d1b18)" }}>
          <div className="flex items-center justify-between">
            <h2 className="font-bold sm:text-lg">Últimos {STANDINGS_WINDOW} partidos</h2>
            <Link className="flex items-center text-sm text-(--lime)" href="/standings">Ranking <ChevronRight size={16} /></Link>
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs text-(--muted) min-[440px]:grid-cols-[1fr_1fr_1fr_auto] sm:text-sm">
            <div>Ranking<strong className="block text-2xl text-(--gold) sm:text-3xl">#{standing.rank}</strong></div>
            <div>Puntos<strong className="block text-2xl text-white sm:text-3xl">{standing.points}</strong></div>
            <div>Jugados<strong className="block text-2xl text-white sm:text-3xl">{standing.played}</strong></div>
            <div className="col-span-full flex items-center gap-3 min-[440px]:col-span-1 min-[440px]:block">Racha
              <div className="flex min-h-8 items-center gap-1">{recent.map((m, i) => <Dot key={m.id} date={gameDate(m.date)} value={standing.recentForm[i]} />)}</div>
            </div>
          </div>
          <p className="text-sm text-(--muted)">{standing.wins} G · {standing.draws} E · {standing.losses} P</p>
        </section>
        {finance && <section className="panel flex flex-col justify-between gap-3 p-4 sm:p-5">
          <div className="flex items-center justify-between"><h2 className="font-bold sm:text-lg">{monthly ? "Mensualidad" : "Pagos"}</h2>
            <span className={`rounded-md px-2 py-1 text-xs font-semibold ${debt ? "bg-orange-300/10 text-orange-200" : "bg-emerald-300/10 text-emerald-300"}`}>{debt ? "Pendiente" : "Al día"}</span>
          </div>
          <p className="text-sm text-(--muted)">Saldo pendiente <strong className="block text-2xl text-white">{formatCurrency(debt)}</strong></p>
          {nextFee && <p className="border-t border-(--border) pt-3 text-sm text-(--muted)">Próxima cuota · {monthTitle(nextFee.monthKey)} · {formatCurrency(nextFee.amount)}</p>}
        </section>}
      </div>
      {career && standing.performance ? (
        <section className="grid grid-cols-4 items-center gap-x-1 gap-y-4 border-b border-(--border) py-5 text-center text-xs text-(--muted) md:grid-cols-[2fr_repeat(4,1fr)_1.4fr] md:text-sm">
          <div className="col-span-2 text-left md:col-span-1">
            <h2 className="text-base font-bold text-white">Trayectoria</h2>
            <p>Jugador desde el {new Date(`${career.since}T12:00:00`).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" })}</p>
          </div>
          {[["Partidos", standing.performance.games], ["Victorias", career.wins], ["Empates", career.draws], ["Derrotas", career.losses]].map(([label, value]) => (
            <div key={label}><b className="block text-xl text-white">{value}</b>{label}</div>
          ))}
          <button type="button" className="col-span-2 col-start-3 row-start-1 cursor-pointer text-right hover:text-(--lime) md:col-auto md:row-auto md:text-center" onClick={() => setExplain(true)}>
            <b className="block text-xl text-white">{grade.format(standing.performance.historical)} / 5</b>Nota histórica ⓘ
          </button>
        </section>
      ) : <p className="pt-4 text-sm text-(--muted)">Sin partidos con resultado registrado.</p>}
      {explain && <Modal title="Nota histórica" onClose={() => setExplain(false)}>
        <p>Promedio de todos los partidos jugados con resultado: victoria 5, empate 3 y derrota 1. Las ausencias no cuentan.</p>
        <p className="mt-3 text-(--muted)">La trayectoria empieza en el primer partido registrado con resultado. El ranking solo considera las últimas {STANDINGS_WINDOW} fechas del grupo.</p>
      </Modal>}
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
