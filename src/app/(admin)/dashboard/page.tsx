import Link from "next/link";
import { NextMatch } from "@/components/admin/MatchesList";
import { getClientSifupData } from "@/lib/client-sifup-data";
import { hasPermission } from "@/lib/auth";
import { santiagoMatchTime, upcomingDashboardMatch } from "@/lib/dashboard-match-time";
import { STANDINGS_WINDOW, TEAM_NAME, squadTargetFor } from "@/lib/sifup-constants";
import { computePlayerStats } from "@/lib/standings";
import { formatCurrency, summarizeMatch } from "@/lib/store";

const dateLabel = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long", timeZone: "America/Santiago" });
const row = "flex min-h-12 items-center justify-between gap-3 py-3 text-sm hover:bg-white/5";

export default async function Page() {
  const [data, canManage, canViewPayments] = await Promise.all([
    getClientSifupData(), hasPermission("matches"), hasPermission("payments"),
  ]);
  const now = new Date();
  const next = upcomingDashboardMatch(data.matches, now);
  const remaining = next ? squadTargetFor(next) - data.matchPlayers.filter(item => item.matchId === next.id && item.attendanceStatus === "confirmed").length : 0;
  const nextStep = !next ? "Sin programar" : next.status === "roster_locked" ? "Lista cerrada"
    : remaining > 0 ? `${remaining} ${remaining === 1 ? "cupo libre" : "cupos libres"}`
    : remaining === 0 ? "Plantel completo" : "Cupo excedido";
  const previous = data.matches.filter(match => match.status !== "suspended" && santiagoMatchTime(match) < now.getTime())
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
  const last = previous.flatMap(match => {
    const date = dateLabel.format(santiagoMatchTime(match));
    if (match.matchFormat === "rey_de_la_cancha") {
      const champion = data.matchTeams.find(team => team.matchId === match.id && team.finalRank === 1);
      return champion ? [{ match, date, label: `Ganó ${champion.name}`, color: String(champion.color) }] : [];
    }
    const winner = data.results.find(result => result.matchId === match.id)?.winner;
    if (!winner) return [];
    return [{ match, date, label: winner === "draw" ? "Empate" : `Ganó ${TEAM_NAME[winner]}`,
      color: winner === "A" ? "red" : winner === "B" ? "gold" : "" }];
  })[0];
  const pending = canViewPayments && last ? data.matchPlayers.filter(item => item.matchId === last.match.id && item.attendanceStatus !== "out" && item.amountDue > item.amountPaid) : [];
  const standings = data.players.map(player => ({ player, ...computePlayerStats(player, data) }))
    .sort((a, b) => b.points - a.points || b.winRate - a.winRate || b.played - a.played).slice(0, 5);

  return (
    <div className="mx-auto max-w-5xl text-white">
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Esta semana</h1>
      <div className="grid items-start gap-4 lg:grid-cols-[1.35fr_1fr]">
        <div className="min-w-0 space-y-4">
          <NextMatch match={next} data={data} dashboard={{ canManage }} />
          <section className="panel px-5 pt-5 pb-2">
            <h2 className="mb-2 text-lg font-bold">Pendientes</h2>
            {canViewPayments && last && <Link href="/payments" className={`${row} border-b border-(--border)`}>
              <span><strong>{pending.length ? `${pending.length} ${pending.length === 1 ? "cobro pendiente" : "cobros pendientes"}` : "Todos al día"}</strong>
                <span className="mt-1 block text-(--muted)">Partido del {last.date}</span></span>
              <span className="shrink-0 font-semibold text-(--gold)">{formatCurrency(summarizeMatch(pending).pendingAmount)} →</span>
            </Link>}
            <Link href={next ? `/matches/${next.id}` : "/matches"} className={row}>
              <span><strong>Próxima fecha</strong><span className="mt-1 block text-(--muted)">{nextStep}</span></span>
              <span className="text-(--lime)">{next ? "Ver partido" : "Ver calendario"} →</span>
            </Link>
          </section>
        </div>
        <div className="min-w-0 space-y-4">
          <section className="panel p-5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-(--gold)">Último resultado</h2>
            {last ? <Link href={`/matches/${last.match.id}`} className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm hover:underline">
              <span className="text-(--muted)">{last.date}</span>
              <strong className={last.color === "red" ? "text-red-300" : last.color === "gold" ? "text-(--gold)" : "text-white"}>{last.label}</strong>
              <span>Ver partido ›</span>
            </Link> : <p className="mt-3 text-sm text-(--muted)">Sin resultados registrados.</p>}
          </section>
          <section className="panel px-5 pt-5 pb-2">
            <h2 className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-lg font-bold">Top 5 <span className="text-sm font-normal text-(--muted)">Últimos {STANDINGS_WINDOW} partidos</span></h2>
            <ol className="divide-y divide-(--border)">
              {standings.map(({ player, points }, i) => <li key={player.id}>
                <Link className={row} href={`/players/${player.id}`}>
                  <span className="font-bold tabular-nums text-(--gold)">0{i + 1}</span>
                  <span className="min-w-0 flex-1 break-words">{player.name}</span>
                  <strong className="tabular-nums">{points} pts</strong>
                </Link>
              </li>)}
            </ol>
            {!standings.length && <p className="text-sm text-(--muted)">Sin jugadores registrados.</p>}
            <Link className="inline-flex min-h-11 items-center text-sm font-semibold text-(--lime) hover:underline" href="/standings">Ver ranking →</Link>
          </section>
        </div>
      </div>
    </div>
  );
}
