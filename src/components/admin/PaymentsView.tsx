"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Pencil, WalletCards } from "lucide-react";
import { ClubCashCard } from "./ClubCashCard";
import { usePermission } from "./AuthMode";
import { AdminOnlyNotice, Button, Card, CtaLink, Modal, PageTitle, PlayerEditorForm, Stat, changeRosterMembership, useSifupData, type InitialDataProps } from "./ui";
import { saveMonthlyPaymentAction, savePlayerAction, setMatchPlayerPaymentStatusAction } from "@/app/actions";
import { clubCashSnapshot, clubCashYear } from "@/lib/club-cash";
import { courtFinanceSummary } from "@/lib/court-payments";
import { MONTHLY_AMOUNT } from "@/lib/sifup-constants";
import { todayInSantiago } from "@/lib/sifup-date";
import { formatCurrency, isMonthlyMatchRow, isPlayerMonthlyForMonth, monthLabel, monthlyPaymentFor, newPlayerId, normalizeName, shiftMonthKey, syncSavedPlayer, upsertMonthlyPayment } from "@/lib/store";
import type { ClubExpense, MatchPlayer, MonthlyPayment, Player, SifupData } from "@/lib/types";

function PaymentAccountCard({ data }: { data: SifupData }) {
  const finance = data.clubFinance;
  return (
    <Card className="space-y-3">
      <div>
        <p className="text-xs font-bold uppercase tracking-wide text-(--muted)">Transferencias</p>
        <h2 className="mt-1 text-lg font-black text-white">{finance.bank}</h2>
      </div>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div><dt className="text-(--muted)">Cuenta</dt><dd className="font-bold text-white">{finance.account}</dd></div>
        <div><dt className="text-(--muted)">Mail</dt><dd className="font-bold text-white">{finance.email}</dd></div>
        <div><dt className="text-(--muted)">RUT</dt><dd className="font-bold text-white">{finance.rut}</dd></div>
        <div><dt className="text-(--muted)">Cancha</dt><dd className="font-bold text-white">{formatCurrency(finance.courtCost)}</dd></div>
      </dl>
      <p className="rounded-md bg-(--green)/15 px-3 py-2 text-sm font-bold text-(--green)">
        Referencia histórica: {finance.prepaidCourts} canchas / {formatCurrency(finance.prepaidTotal)}. No acredita saldo de caja ni crédito vigente conciliado.
      </p>
    </Card>
  );
}


const MONTH_ABBR = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

function pendingPayments(payments: MonthlyPayment[], rows: MatchPlayer[]) {
  return payments.reduce((sum, payment) => sum + Math.max(payment.expectedAmount - payment.amountPaid, 0), 0) + rows.reduce((sum, row) => sum + Math.max(row.amountDue - row.amountPaid, 0), 0);
}

type MonthlyFinanceRow = ReturnType<typeof clubCashYear>[number];


export function PaymentsPage({ initialData }: InitialDataProps) {
  const canPlayers = usePermission("players");
  const canUsers = usePermission("users");
  const isAdmin = usePermission("payments");
  const { data, commit } = useSifupData(initialData);
  const [error, setError] = useState("");
  const [editingPlayer, setEditingPlayer] = useState<Player | null>(null);
  const [editingGuestName, setEditingGuestName] = useState<string | null>(null);
  const cutoff = todayInSantiago();
  const month = cutoff.slice(0, 7);
  const [planYear, setPlanYear] = useState(() => Number(month.slice(0, 4)));
  const [rosterMonth, setRosterMonth] = useState(month);
  const monthlyPlayers = data.players
    .filter((player) => player.active && (player.paymentPlan === "monthly" || data.monthlyPayments.some((payment) => payment.playerId === player.id)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const allMonthlyPayments = data.monthlyPayments;
  const rosterHasExplicitData = data.monthlyPayments.some((payment) => payment.monthKey === rosterMonth);
  const currentMonthlyPayments = allMonthlyPayments
    .filter((payment) => payment.monthKey === month)
    .sort((a, b) => {
      const playerA = data.players.find((player) => player.id === a.playerId)?.name ?? "";
      const playerB = data.players.find((player) => player.id === b.playerId)?.name ?? "";
      return playerA.localeCompare(playerB);
    });
  const perMatchPending = data.matchPlayers.filter((row) => row.amountDue > row.amountPaid);
  const cash = useMemo(() => clubCashSnapshot(data, cutoff), [data, cutoff]);
  const court = courtFinanceSummary(data, month);
  const matchMonth = (row: MatchPlayer) => data.matches.find(match => match.id === row.matchId)?.date.slice(0, 7);
  const pending = pendingPayments(currentMonthlyPayments, perMatchPending.filter(row => matchMonth(row) === month));
  const historicalPending = perMatchPending.filter(row => (matchMonth(row) ?? month) < month).reduce((sum,row) => sum + row.amountDue - row.amountPaid, 0);
  const expenses = [...data.clubExpenses].sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || a.label.localeCompare(b.label));
  const financeSummary = useMemo(() => clubCashYear(cash, planYear), [cash, planYear]);

  function markPaid(row: MatchPlayer) {
    const updated = { ...row, paymentStatus: "paid" as const, amountPaid: row.amountDue, updatedAt: new Date().toISOString() };
    setMatchPlayerPaymentStatusAction(row.id, "paid")
      .then(() => commit({ ...data, matchPlayers: data.matchPlayers.map((item) => (item.id === row.id ? updated : item)) }))
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo marcar como pagado."));
  }

  function toggleMonthly(player: Player, monthKey: string, paid: boolean) {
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

  function toggleRosterMembership(player: Player, monthKey: string, shouldBeMonthly: boolean) {
    changeRosterMembership(data, commit, setError, player, monthKey, shouldBeMonthly);
  }

  function initRosterFromSuggested(monthKey: string) {
    const suggested = data.players.filter((player) => player.active && isPlayerMonthlyForMonth(player.id, monthKey, data.players, data.monthlyPayments));
    Promise.all(suggested.map((player) => {
      const payment = monthlyPaymentFor(player, monthKey, data.monthlyPayments.find((item) => item.playerId === player.id && item.monthKey === monthKey));
      return saveMonthlyPaymentAction(payment).then(() => payment);
    }))
      .then((payments) => {
        commit({ ...data, monthlyPayments: payments.reduce((acc, payment) => upsertMonthlyPayment(acc, payment), data.monthlyPayments) });
      })
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo guardar el roster sugerido."));
  }

  function startEditMonthly(player: Player) {
    setEditingPlayer(player);
    setEditingGuestName(null);
  }

  function startEditGalleta(name: string, key: string) {
    const isGuest = key.startsWith("name:");
    const existing = isGuest ? null : data.players.find((p) => p.id === key);
    if (existing) {
      setEditingPlayer(existing);
      setEditingGuestName(null);
    } else {
      const now = new Date().toISOString();
      setEditingPlayer({
        id: newPlayerId(name, data.players.map((item) => item.id)),
        name: name,
        nickname: name.split(" ")[0],
        phone: "",
        paymentPlan: "perMatch",
        skillLevel: 3,
        active: true,
        shortName: name.slice(0, 3).toUpperCase(),
        isGoalkeeper: name.toLowerCase().includes("arquero"),
        createdAt: now,
        updatedAt: now,
      });
      setEditingGuestName(name);
    }
  }

  function savePlayer(patch: Partial<Player>) {
    if (!editingPlayer) return;
    const updated = { ...editingPlayer, ...patch, updatedAt: new Date().toISOString() };
    savePlayerAction(updated, editingGuestName || undefined)
      .then(() => {
        commit(syncSavedPlayer(data, updated, editingGuestName || undefined));
        setEditingPlayer(null);
        setEditingGuestName(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo guardar el jugador."));
  }

  return (
    <>
      <PageTitle
        title="Pagos"
        description={`Mensualidades con vencimiento los dias 10, pagos por partido y balance del club.`}
        action={<CtaLink href={`/payments/resumen?date=${month}`}><WalletCards size={16} />Resumen mensual</CtaLink>}
      />
      {!isAdmin ? <AdminOnlyNotice label="Vista publica: el marcado de pagos queda reservado para admin." /> : null}
      {error ? <p className="mb-4 rounded-md bg-(--gold)/15 px-3 py-2 text-sm font-bold text-(--gold)">{error}</p> : null}
      <ClubCashCard cash={cash} />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Recibido fechado del mes" value={formatCurrency(cash.periodReceived)} />
        <Stat label="Desembolsado del mes" value={formatCurrency(cash.periodDisbursed)} />
        <Stat label={`Por cobrar ${month}`} value={formatCurrency(pending)} />
        <Stat label="Galletas históricas pendientes" value={formatCurrency(historicalPending)} />
      </div>
      <div className="mb-4 grid gap-4 lg:grid-cols-[1fr_0.7fr]">
        <PaymentAccountCard data={data} />
        <Card>
          <p className="text-xs font-semibold uppercase tracking-wide text-(--muted)">Cancha</p>
          <p className="mt-2 text-2xl font-semibold text-white">{formatCurrency(court.scheduledCredit)}</p>
          <p className="mt-1 text-sm text-(--muted)">Crédito asignado a fechas pendientes de {month}. No es dinero disponible.</p>
          <p className="mt-3 text-sm text-(--muted)">Saldo técnico sin asignar: {formatCurrency(court.expenses.reduce((sum,expense) => sum + expense.unallocated,0))}. Requiere conciliación; no acredita crédito vigente.</p>
        </Card>
      </div>
      {isAdmin ? (
        <div className="mb-4">
          <MonthlyRosterEditor
            players={data.players}
            monthlyPayments={data.monthlyPayments}
            monthKey={rosterMonth}
            onMonthChange={setRosterMonth}
            hasExplicitRoster={rosterHasExplicitData}
            onInit={() => initRosterFromSuggested(rosterMonth)}
            onToggle={(player, shouldBeMonthly) => toggleRosterMembership(player, rosterMonth, shouldBeMonthly)}
          />
        </div>
      ) : null}
      <div className="mb-4">
        <MonthlyPaymentPlan
          players={monthlyPlayers}
          payments={data.monthlyPayments}
          year={planYear}
          currentMonthKey={month}
          isAdmin={isAdmin}
          onToggle={toggleMonthly}
          onYear={setPlanYear}
          financeSummary={financeSummary}
          onEdit={canPlayers ? startEditMonthly : undefined}
        />
      </div>
      <div className="mb-4">
        <GalletaMatchBreakdown data={data} isAdmin={isAdmin} onMarkPaid={markPaid} onEdit={canPlayers ? startEditGalleta : undefined} />
      </div>
      {editingPlayer ? (
        <Modal title={editingGuestName ? `Registrar ${editingGuestName}` : `Editar ${editingPlayer.name}`} onClose={() => { setEditingPlayer(null); setEditingGuestName(null); }}>
          <PlayerEditorForm allowMerge={canUsers} player={editingPlayer} onSave={savePlayer} players={data.players} />
        </Modal>
      ) : null}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="space-y-3 xl:col-span-2">
          <div>
            <h2 className="font-semibold">Gastos registrados</h2>
            <p className="text-sm text-(--muted)">Incluye cancha, pelota nueva y petos para que el balance vaya fluyendo con lo cobrado.</p>
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            {expenses.map((expense) => (
              <ExpenseRow key={expense.id} expense={expense} />
            ))}
          </div>
        </Card>
      </div>
    </>
  );
}

function MonthlyRosterEditor({
  players,
  monthlyPayments,
  monthKey,
  onMonthChange,
  hasExplicitRoster,
  onInit,
  onToggle,
}: {
  players: Player[];
  monthlyPayments: MonthlyPayment[];
  monthKey: string;
  onMonthChange: (monthKey: string) => void;
  hasExplicitRoster: boolean;
  onInit: () => void;
  onToggle: (player: Player, shouldBeMonthly: boolean) => void;
}) {
  const activePlayers = [...players].filter((player) => player.active).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Card className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-wide text-(--cyan)">Renovacion mensual</p>
          <h2 className="mt-1 text-xl font-black text-white">Roster fijo de {monthLabel(monthKey)}</h2>
          <p className="mt-1 text-sm text-(--muted)">Marca quien va como fijo este mes. El resto queda como galleta (paga por partido).</p>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => onMonthChange(shiftMonthKey(monthKey, -1))} className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-(--border) bg-white/[0.06] text-white transition hover:bg-white/[0.12]" aria-label="Mes anterior">
            <ChevronLeft size={16} />
          </button>
          <span className="min-w-24 rounded-md border border-(--border) bg-white/[0.04] px-3 py-1.5 text-center text-sm font-black text-white">{monthKey}</span>
          <button type="button" onClick={() => onMonthChange(shiftMonthKey(monthKey, 1))} className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-(--border) bg-white/[0.06] text-white transition hover:bg-white/[0.12]" aria-label="Mes siguiente">
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      {!hasExplicitRoster ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-(--gold)/40 bg-(--gold)/10 px-3 py-2">
          <p className="text-sm text-(--gold)">Este mes aun no tiene roster propio: se muestra el plan por defecto de cada jugador.</p>
          <Button variant="secondary" onClick={onInit}>Guardar roster sugerido</Button>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {activePlayers.map((player) => {
          const checked = isPlayerMonthlyForMonth(player.id, monthKey, players, monthlyPayments);
          return (
            <label
              key={player.id}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-bold transition ${
                checked ? "border-(--cyan)/50 bg-(--cyan)/15 text-(--cyan)" : "border-(--border) bg-white/[0.03] text-(--muted)"
              }`}
            >
              <input type="checkbox" className="accent-(--cyan)" checked={checked} onChange={(event) => onToggle(player, event.target.checked)} />
              {player.name}
            </label>
          );
        })}
      </div>
    </Card>
  );
}

function MonthlyPaymentPlan({
  players,
  payments,
  year,
  currentMonthKey,
  isAdmin,
  onToggle,
  onYear,
  financeSummary,
  onEdit,
}: {
  players: Player[];
  payments: MonthlyPayment[];
  year: number;
  currentMonthKey: string;
  isAdmin: boolean;
  onToggle: (player: Player, monthKey: string, paid: boolean) => void;
  onYear: (year: number) => void;
  financeSummary: MonthlyFinanceRow[];
  onEdit?: (player: Player) => void;
}) {
  const months = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, "0"));
  return (
    <Card className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-wide text-(--cyan)">Plan de pagos mensual</p>
          <h2 className="mt-1 text-xl font-black text-white">Calendario {year}</h2>
          <p className="mt-1 text-sm text-(--muted)">Cuota de {formatCurrency(MONTHLY_AMOUNT)}, vence el 10 de cada mes. {isAdmin ? "Marca cada mes cuando el jugador paga: queda registrada la fecha." : "Verde pagado, rojo pendiente."}</p>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => onYear(year - 1)} className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-(--border) bg-white/[0.06] text-white transition hover:bg-white/[0.12]" aria-label="Ano anterior">
            <ChevronLeft size={16} />
          </button>
          <span className="min-w-16 rounded-md border border-(--border) bg-white/[0.04] px-3 py-1.5 text-center text-sm font-black text-white">{year}</span>
          <button type="button" onClick={() => onYear(year + 1)} className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-(--border) bg-white/[0.06] text-white transition hover:bg-white/[0.12]" aria-label="Ano siguiente">
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-separate border-spacing-1 text-sm">
          <thead>
            <tr>
              <th className="pr-2 text-left text-[11px] font-black uppercase tracking-wide text-(--muted)">Jugador</th>
              {MONTH_ABBR.map((label) => (
                <th key={label} className="text-center text-[11px] font-bold uppercase text-(--muted)">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {players.map((player) => (
              <tr key={player.id}>
                <td className="whitespace-nowrap pr-2 font-semibold text-white">
                  <div className="flex items-center gap-1.5">
                    <span>{player.name}</span>
                    {isAdmin && onEdit ? (
                      <button
                        type="button"
                        onClick={() => onEdit(player)}
                        className="text-(--muted) hover:text-white transition"
                        title="Editar jugador"
                      >
                        <Pencil size={12} />
                      </button>
                    ) : null}
                  </div>
                </td>
                {months.map((mm) => {
                  const key = `${year}-${mm}`;
                  const payment = payments.find((item) => item.playerId === player.id && item.monthKey === key);
                  const paid = payment?.paymentStatus === "paid";
                  const future = key > currentMonthKey;
                  const title = paid
                    ? `Pagado${payment?.paidAt ? ` el ${payment.paidAt.slice(0, 10)}` : ""}`
                    : future
                      ? "Mes futuro"
                      : "Pendiente";
                  const cls = paid
                    ? "border-(--green) bg-(--green)/20 text-(--green)"
                    : future
                      ? "border-(--border) bg-white/[0.02] text-(--muted)"
                      : "border-(--red)/35 bg-(--red)/10 text-(--red)";
                  return (
                    <td key={mm} className="text-center">
                      <button
                        type="button"
                        disabled={!isAdmin || future}
                        title={title}
                        onClick={() => onToggle(player, key, paid)}
                        className={`h-8 w-full min-w-9 rounded-md border text-xs font-black transition disabled:cursor-not-allowed ${cls} ${isAdmin && !future ? "hover:opacity-80" : ""}`}
                      >
                        {paid ? "✓" : future ? "·" : "✗"}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
            {players.length === 0 ? (
              <tr>
                <td colSpan={13} className="py-2 text-sm text-(--muted)">No hay jugadores mensuales activos.</td>
              </tr>
            ) : null}
            <tr>
              <td colSpan={13} className="pt-3 pb-1 text-[11px] font-black uppercase tracking-wide text-(--muted)">Movimientos fechados · sin recibos sin fecha ni ajustes sin clasificar</td>
            </tr>
            <FinanceRow label="Ingresos galletas" values={financeSummary.map((row) => row.galletas)} tone="green" />
            <FinanceRow label="Ingresos mensuales" values={financeSummary.map((row) => row.mensual)} tone="green" />
            <FinanceRow label="Gastos cancha" values={financeSummary.map((row) => -row.gastosCancha)} tone="red" />
            <FinanceRow label="Otros gastos" values={financeSummary.map((row) => -row.otrosGastos)} tone="red" />
            <FinanceRow label="Acumulado fechado del año (no caja)" values={financeSummary.map((row) => row.running)} tone="auto" bold />
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function FinanceRow({
  label,
  values,
  tone,
  bold,
}: {
  label: string;
  values: number[];
  tone: "green" | "red" | "auto";
  bold?: boolean;
}) {
  return (
    <tr>
      <td className={`whitespace-nowrap pr-2 text-xs ${bold ? "font-black text-white" : "font-semibold text-(--muted)"}`}>{label}</td>
      {values.map((value, index) => {
        const color = tone === "auto" ? (value >= 0 ? "text-(--green)" : "text-(--red)") : tone === "green" ? "text-(--green)" : "text-(--red)";
        return (
          <td key={index} className={`whitespace-nowrap text-center text-[11px] ${bold ? "font-black" : "font-bold"} ${color}`}>
            {value === 0 && !bold ? "-" : formatCurrency(value)}
          </td>
        );
      })}
    </tr>
  );
}

function isGalletaRow(row: MatchPlayer, players: Player[], monthKey: string, monthlyPayments: MonthlyPayment[]) {
  return !isMonthlyMatchRow(row, players, monthKey, monthlyPayments);
}

function recentMonthKeys(count: number) {
  const now = new Date();
  const keys: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    keys.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
  }
  return keys;
}

function matchDateLabel(date: string) {
  const parsed = new Date(`${date}T12:00:00`);
  return `${parsed.getDate()} ${MONTH_ABBR[parsed.getMonth()].toLowerCase()}`;
}

type GalletaPlayerRow = {
  key: string;
  name: string;
  byMatch: Map<string, MatchPlayer>;
  pending: number;
};

function GalletaMatchBreakdown({
  data,
  isAdmin,
  onMarkPaid,
  onEdit,
}: {
  data: SifupData;
  isAdmin: boolean;
  onMarkPaid: (row: MatchPlayer) => void;
  onEdit?: (name: string, key: string) => void;
}) {
  const allowedMonths = new Set(recentMonthKeys(4));
  const matches = [...data.matches].filter((match) => allowedMonths.has(match.monthKey)).sort((a, b) => a.date.localeCompare(b.date));

  const playersByKey = new Map<string, GalletaPlayerRow>();
  for (const match of matches) {
    const rows = data.matchPlayers.filter((row) => row.matchId === match.id && isGalletaRow(row, data.players, match.monthKey, data.monthlyPayments));
    for (const row of rows) {
      const key = row.playerId ?? `name:${normalizeName(row.name)}`;
      const entry = playersByKey.get(key) ?? { key, name: row.name, byMatch: new Map(), pending: 0 };
      entry.byMatch.set(match.id, row);
      if (row.attendanceStatus !== "out") entry.pending += Math.max(row.amountDue - row.amountPaid, 0);
      playersByKey.set(key, entry);
    }
  }
  const players = [...playersByKey.values()].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="font-semibold">Galletas por partido</h2>
        <p className="text-sm text-(--muted)">Cobro por partido de los ultimos meses. {isAdmin ? "Toca una celda pendiente para marcarla pagada." : ""}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] border-separate border-spacing-x-1 border-spacing-y-1.5 text-sm">
          <thead>
            <tr>
              <th className="pr-2 text-left text-[11px] font-black uppercase tracking-wide text-(--muted)">Jugador</th>
              {matches.map((match) => (
                <th key={match.id} title={match.weekLabel} className="text-center text-[11px] font-bold uppercase text-(--muted)">
                  <Link href={`/matches/${match.id}`} className="hover:text-(--cyan)">{matchDateLabel(match.date)}</Link>
                </th>
              ))}
              <th className="text-center text-[11px] font-black uppercase tracking-wide text-(--muted)">Total</th>
            </tr>
          </thead>
          <tbody>
            {players.map((player) => (
              <tr key={player.key}>
                <td className="whitespace-nowrap pr-2">
                  <div className="flex items-center gap-1.5 font-semibold text-white">
                    <span>{player.name}</span>
                    {player.pending > 0 ? <span className="font-bold text-(--red)">({formatCurrency(player.pending)})</span> : null}
                    {isAdmin && onEdit ? (
                      <button
                        type="button"
                        onClick={() => onEdit(player.name, player.key)}
                        className="text-(--muted) hover:text-white transition"
                        title="Editar o registrar jugador"
                      >
                        <Pencil size={12} />
                      </button>
                    ) : null}
                  </div>
                </td>
                {matches.map((match) => {
                  const row = player.byMatch.get(match.id);
                  const played = row && row.attendanceStatus !== "out";
                  const paid = played && row.paymentStatus === "paid";
                  const pending = played ? Math.max(row.amountDue - row.amountPaid, 0) : 0;
                  const title = !played
                    ? "No jugo este partido"
                    : paid
                      ? `Pagado ${formatCurrency(row.amountPaid)}`
                      : `Pendiente ${formatCurrency(pending)}${isAdmin ? " - toca para marcar pagado" : ""}`;
                  const cls = !played
                    ? "border-(--border) bg-white/[0.02] text-(--muted)"
                    : paid
                      ? "border-(--green)/35 bg-(--green)/15 text-(--green)"
                      : "border-(--red)/35 bg-(--red)/10 text-(--red)";
                  return (
                    <td key={match.id} className="text-center">
                      <button
                        type="button"
                        disabled={!played || paid || !isAdmin}
                        title={title}
                        onClick={() => row && onMarkPaid(row)}
                        className={`h-8 w-9 rounded-md border text-xs font-black transition disabled:cursor-not-allowed ${cls} ${isAdmin && played && !paid ? "hover:opacity-80" : ""}`}
                      >
                        {!played ? "-" : paid ? "✓" : "✗"}
                      </button>
                    </td>
                  );
                })}
                <td className={`text-center text-sm font-black ${player.pending > 0 ? "text-(--red)" : "text-(--green)"}`}>
                  {player.pending > 0 ? formatCurrency(player.pending) : "-"}
                </td>
              </tr>
            ))}
            {players.length === 0 ? (
              <tr>
                <td colSpan={matches.length + 2} className="py-2 text-sm text-(--muted)">No hay galletas registradas en los ultimos meses.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-(--muted)">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-(--green)" />Jugo y pago</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-(--red)" />Jugo, debe{isAdmin ? " (toca para marcar pagado)" : ""}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-white/15" />No jugo ese partido</span>
      </div>
    </Card>
  );
}

function ExpenseRow({ expense }: { expense: ClubExpense }) {
  const category = {
    court: "Cancha",
    equipment: "Equipamiento",
    other: "Otro",
  }[expense.category];
  return (
    <div className="rounded-md border border-(--border) bg-white/[0.04] p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-white">{expense.label}</p>
          <p className="mt-1 text-xs font-bold uppercase tracking-wide text-(--muted)">{category} - {expense.expenseDate}</p>
        </div>
        <p className="font-black text-white">{formatCurrency(expense.amount)}</p>
      </div>
      {expense.note ? <p className="mt-2 text-sm text-(--muted)">{expense.note}</p> : null}
    </div>
  );
}
