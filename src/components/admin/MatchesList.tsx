import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";
import { matchesOverview, matchStatusLabels } from "@/lib/matches-overview";
import { squadTargetFor } from "@/lib/sifup-constants";
import type { Match, SifupData } from "@/lib/types";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--lime)";
const shortDate = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", year: "numeric" });
const longDate = new Intl.DateTimeFormat("es-CL", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

export function NextMatch({ match, data, dashboard }: {
  match?: Match; data: SifupData; dashboard?: { canManage: boolean };
}) {
  const players = match ? data.matchPlayers.filter(row => row.matchId === match.id && row.attendanceStatus === "confirmed") : [];
  const target = match ? squadTargetFor(match) : 0;
  const royal = match?.matchFormat === "rey_de_la_cancha";
  const ready = match && players.length === target && (royal
    ? data.matchTeams.filter(team => team.matchId === match.id && players.filter(row => row.teamId === team.id).length === target / 3).length === 3
    : ["A", "B"].every(team => players.filter(row => row.team === team).length === target / 2));
  const status = ready ? "Equipos listos" : players.length === target ? "Completo" : players.length > target ? "Cupo excedido" : "Faltan jugadores";

  const teamsLink = dashboard && match?.status === "roster_locked" && (ready || dashboard.canManage);
  const action = `mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-(--lime) px-4 text-sm font-bold text-(--bg) hover:brightness-110 ${focus}`;

  return (
    <section aria-labelledby="next-match-title" className="relative isolate overflow-hidden rounded-2xl border border-(--border) bg-linear-to-r from-[#0c201c] to-[#094938] p-5 sm:p-6">
      <svg aria-hidden="true" className="pointer-events-none absolute -right-16 top-1/2 -z-10 w-64 -translate-y-1/2 -rotate-15 opacity-10 sm:-right-6 sm:w-72 sm:opacity-20" viewBox="0 0 280 280" fill="none" stroke="#abedbb" strokeWidth="2">
        <rect x="6" y="28" width="350" height="220" />
        <circle cx="181" cy="138" r="48" />
        <path d="M181 28V248M6 80H65V196H6M6 106H28V170H6" />
      </svg>
      <p className="text-xs font-black uppercase tracking-wider text-(--lime)">Próximo partido</p>
      <h2 id="next-match-title" className="mt-3 text-2xl font-bold tracking-tight text-white first-letter:uppercase sm:text-3xl">
        {match ? <time dateTime={match.date}>{longDate.format(new Date(`${match.date}T12:00:00`))} <span className="whitespace-nowrap">· {match.time}</span></time> : "Sin fecha programada"}
      </h2>
      {!match && dashboard?.canManage && <Link href="/matches/new" className={action}>+ Programar partido</Link>}
      {match && <>
        <p className="mt-3 break-words text-sm text-slate-200">{match.location || "Cancha por definir"} · {royal ? "Rey de la cancha" : `${target / 2} contra ${target / 2}`}</p>
        {!dashboard && match.status === "open" && match.notes && <p className="mt-2 break-words text-sm text-slate-200">{match.notes}</p>}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-sm">
          <strong className="text-white">{players.length} de {target} confirmados</strong>
          <span className="rounded-full bg-emerald-950/70 px-3 py-1 text-xs font-semibold text-emerald-200">
            {match.status === "roster_locked" && "Lista cerrada · "}{status}
          </span>
        </div>
        {dashboard && <div aria-hidden="true" className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15">
          <div className="h-full rounded-full bg-(--lime)" style={{ width: `${Math.min(players.length / target, 1) * 100}%` }} />
        </div>}
        <Link href={`/matches/${match.id}${teamsLink ? "/teams" : ""}`} className={action}>
          {teamsLink ? ready ? "Ver equipos" : "Armar equipos" : dashboard ? "Ver convocatoria" : "Ver partido"} <ArrowRight aria-hidden="true" size={16} />
        </Link>
      </>}
    </section>
  );
}

function MatchRows({ title, matches, data, history = false }: { title: string; matches: Match[]; data: SifupData; history?: boolean }) {
  if (!matches.length) return null;
  return (
    <section className="rounded-2xl border border-(--border) bg-(--panel) px-4 pt-5 pb-1 sm:px-6">
      <h2 className="mb-2 text-lg font-bold text-white">{title}</h2>
      <ul className="divide-y divide-white/10">
        {matches.map(match => {
          const showResult = history && match.status !== "suspended";
          const royal = match.matchFormat === "rey_de_la_cancha";
          const champion = showResult && royal ? data.matchTeams.find(team => team.matchId === match.id && team.finalRank === 1) : undefined;
          const winner = showResult && !royal ? data.results.find(item => item.matchId === match.id)?.winner : undefined;
          const played = Boolean(champion || winner || match.status === "played");
          const color = champion?.color ?? (winner === "A" ? "red" : winner === "B" ? "gold" : undefined);
          const label = champion ? `Ganó ${champion.name}` : winner === "draw" ? "Empate" : winner ? `Ganó ${winner === "A" ? "Rojo" : "Amarillo"}` : matchStatusLabels[match.status];
          const tone = color === "gold" ? "text-(--gold)" : color === "red" ? "text-red-300" : match.status === "suspended" ? "text-orange-200" : "text-white";
          return (
            <li key={match.id}>
              <Link href={`/matches/${match.id}`} className={`grid min-h-14 grid-cols-[auto_1fr_auto] items-center gap-3 py-3 text-sm hover:bg-white/5 sm:grid-cols-[30%_1fr_auto] ${focus}`}>
                <time dateTime={match.date} className="text-slate-200">{shortDate.format(new Date(`${match.date}T12:00:00`))}</time>
                <div className="min-w-0 break-words">
                  <strong className={tone}>{label}</strong>
                  {!played && <p className="text-xs text-slate-300">{match.time} · {match.location || "Cancha por definir"}</p>}
                  {!played && ["open", "suspended"].includes(match.status) && match.notes && <p className="mt-1 text-xs text-slate-300">{match.notes}</p>}
                </div>
                <span className="flex items-center text-(--muted)"><span className="max-sm:sr-only">Ver partido</span><ChevronRight aria-hidden="true" size={16} /></span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function MatchesList({ data, today }: { data: SifupData; today: string }) {
  const { next, months } = matchesOverview(data.matches, today);
  const remaining = months.flatMap(group => group.matches);
  const future = (match: Match) => match.date >= today && match.status !== "played";
  const history = remaining.filter(match => !future(match));
  return (
    <div className="space-y-5">
      <NextMatch match={next} data={data} />
      <MatchRows title="Otras fechas" matches={remaining.filter(future).reverse()} data={data} />
      <MatchRows history title="Partidos anteriores" matches={history} data={data} />
      {!history.length && <p className="text-sm text-(--muted)">Aún no hay partidos anteriores.</p>}
    </div>
  );
}
