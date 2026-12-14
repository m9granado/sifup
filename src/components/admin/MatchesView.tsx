"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Plus, Save, WalletCards } from "lucide-react";
import { MatchesList } from "./MatchesList";
import { usePermission } from "./AuthMode";
import { HandicapStars, starsText, Button, Card, CtaLink, Input, NewMatchTeamSuggestion, PageTitle, useSifupData, type InitialDataProps } from "./ui";
import { saveMatchAction } from "@/app/actions";
import { parseWhatsAppList } from "@/lib/parser";
import { monthKey, todayInSantiago, weekLabel } from "@/lib/sifup-date";
import { COURT_COST, DEFAULT_MATCH_FORMAT, MATCH_TEAM_COLOR_CLASSES, MATCH_TEAM_COLOR_LABEL, MATCH_TEAM_DEFAULT_COLORS, PER_MATCH_AMOUNT, SQUAD_TARGET, squadTargetFor } from "@/lib/sifup-constants";
import { applyBalancedRoyalTeams, applyBalancedTeams, buildRankedRoyalTeamRows, buildStandingsMap, type PlayerStanding, type RoyalAssignableRow, type TeamAssignableRow } from "@/lib/standings";
import { findPlayerByAlias, isPlayerMonthlyForMonth, newId, newMatchId, playerForMatchRow, replaceMatchPlayers, upsertMatch } from "@/lib/store";
import type { Match, MatchFormat, MatchPlayer, MatchTeam, MatchTeamColor, PaymentStatus, Player, Team } from "@/lib/types";

const sampleInput = `martes 30 junio, 21 horas, agrupacion de sordos:

1. Wictor (pagado)
2. Galleta
3. Marcio (pagado)
4. Juanjo (pagado)
5. Beto (no pagado)
6. Francis (pagado)
7. Cooper (pagado)
8. Mantelli (no pagado)
9. Pololo de Francis (no pagado)
10. Mario Quintana (pagado)
11. Alonso Duran (pago manana)
12. Felipe arquero (galleta Cooper)`;


function nextWeekDates(latestDate: string, count: number) {
  const base = new Date(`${latestDate}T12:00:00`);
  const dates: string[] = [];
  for (let i = 1; i <= count; i += 1) {
    const next = new Date(base);
    next.setDate(next.getDate() + i * 7);
    dates.push(next.toISOString().slice(0, 10));
  }
  return dates;
}

export function MatchesPage({ initialData }: InitialDataProps) {
  const isAdmin = usePermission("matches");
  const { data, commit } = useSifupData(initialData);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");

  function createUpcomingMatches() {
    const latest = [...data.matches].sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!latest) return;
    const dates = nextWeekDates(latest.date, 2).filter((date) => !data.matches.some((match) => match.date === date));
    if (dates.length === 0) return;
    startTransition(async () => {
      try {
        let next = data;
        for (const date of dates) {
          const now = new Date().toISOString();
          const match: Match = {
            id: newMatchId(date, next.matches.map((item) => item.id)),
            date,
            time: latest.time,
            location: latest.location,
            status: "confirmed",
            totalCost: latest.totalCost,
            weekLabel: weekLabel(date),
            monthKey: monthKey(date),
            courtCost: latest.courtCost,
            courtPrepaid: true,
            notes: "",
            matchFormat: DEFAULT_MATCH_FORMAT,
            squadTarget: SQUAD_TARGET,
            createdAt: now,
            updatedAt: now,
          };
          await saveMatchAction(match, []);
          next = upsertMatch(next, match);
        }
        commit(next);
        setError("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudieron crear los proximos partidos.");
      }
    });
  }

  return (
    <>
      <PageTitle
        title="Partidos"
        description="Tu próxima fecha y el historial del equipo, por mes."
        action={
          isAdmin ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={createUpcomingMatches} disabled={isPending}>
                <CalendarPlus size={16} />
                Crear proximas 2 fechas
              </Button>
              <CtaLink href="/matches/new"><Plus size={16} />Nuevo partido</CtaLink>
            </div>
          ) : undefined
        }
      />
      {error ? <p className="mb-4 rounded-md bg-(--gold)/15 px-3 py-2 text-sm font-bold text-(--gold)">{error}</p> : null}
      <MatchesList data={data} today={todayInSantiago()} />
    </>
  );
}


type RoyalTeamDraft = { id: string; name: string; color: MatchTeamColor };

function NewMatchRoyalTeamSuggestion<T extends RoyalAssignableRow>({
  rows,
  players,
  standings,
  teams,
  onRenameTeam,
  onRecolorTeam,
}: {
  rows: T[];
  players: Player[];
  standings: Map<string, PlayerStanding>;
  teams: [RoyalTeamDraft, RoyalTeamDraft, RoyalTeamDraft];
  onRenameTeam: (index: 0 | 1 | 2, name: string) => void;
  onRecolorTeam: (index: 0 | 1 | 2, color: MatchTeamColor) => void;
}) {
  const teamIds = teams.map((team) => team.id) as [string, string, string];
  const rankedRows = buildRankedRoyalTeamRows(rows, players, standings);

  if (rankedRows.length === 0) {
    return (
      <div className="rounded-md border border-(--border) bg-white/[0.04] p-3">
        <p className="text-sm font-semibold text-white">Sin jugadores confirmados para sugerir equipos.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-md border border-(--border) bg-white/[0.04] p-3">
      <div>
        <p className="text-sm font-black uppercase tracking-wide text-white">Sugerencia automatica · 3 equipos</p>
        <p className="mt-1 text-xs text-(--muted)">Primero los arqueros. Se reparte por posición y hándicap en grupos de tres. El ranking desempata.</p>
      </div>
      <div className="grid gap-2 lg:grid-cols-3">
        {teamIds.map((teamId, teamIndex) => {
          const teamRows = rankedRows.filter((item) => teamId === teamIds[item.suggestedTeamIndex]);
          const points = teamRows.reduce((sum, item) => sum + (item.standing?.points ?? 0), 0);
          const colorClasses = MATCH_TEAM_COLOR_CLASSES[teams[teamIndex].color];
          return (
            <div key={teamId} className={`space-y-2 rounded-md border p-2 ${colorClasses.border} ${colorClasses.bg}`}>
              <div className="flex items-center gap-2">
                <input
                  value={teams[teamIndex].name}
                  aria-label={`Nombre del equipo ${teamIndex + 1}`}
                  onChange={(event) => onRenameTeam(teamIndex as 0 | 1 | 2, event.target.value)}
                  className="min-w-0 flex-1 rounded-md border border-white/10 bg-black/20 px-2 py-1 text-sm font-black uppercase tracking-wide text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-(--green)"
                />
                <select
                  value={teams[teamIndex].color}
                  aria-label={`Color del equipo ${teamIndex + 1}`}
                  onChange={(event) => onRecolorTeam(teamIndex as 0 | 1 | 2, event.target.value as MatchTeamColor)}
                  className="rounded-md border border-white/10 bg-black/20 px-1 py-1 text-sm font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-(--green)"
                >
                  {(Object.keys(MATCH_TEAM_COLOR_LABEL) as MatchTeamColor[]).map((color) => (
                    <option key={color} value={color}>{MATCH_TEAM_COLOR_LABEL[color]}</option>
                  ))}
                </select>
              </div>
              <p className={`text-xs font-black uppercase ${colorClasses.text}`}>{teamRows.length} jug · {points} pts · {starsText(teamRows.reduce((sum, item) => sum + item.handicap, 0))} ★</p>
              <div className="space-y-1">
                {teamRows.map((item) => {
                  const isArq = playerForMatchRow(item.row, players)?.isGoalkeeper === true;
                  return (
                    <div key={`${item.index}-${item.row.name}`} className="rounded border border-white/10 bg-black/10 px-2 py-1">
                      <p className="truncate text-xs font-semibold text-white">
                        {item.row.name} · {item.displayRole} · <HandicapStars value={item.handicap} />
                        {isArq ? <span className="ml-1 text-[8px] font-black text-amber-500 uppercase">ARQ</span> : null}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function NewMatchPage({ initialData }: InitialDataProps) {
  const router = useRouter();
  const { data, commit } = useSifupData(initialData);
  const [isPending, startTransition] = useTransition();
  const [raw, setRaw] = useState(sampleInput);
  const [match, setMatch] = useState({ date: "", time: "21:00", location: "", totalCost: data.clubFinance.courtCost ?? COURT_COST, notes: "" });
  const [rows, setRows] = useState<Omit<MatchPlayer, "id" | "matchId" | "createdAt" | "updatedAt">[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [matchFormat, setMatchFormat] = useState<MatchFormat>(DEFAULT_MATCH_FORMAT);
  const [royalTeams, setRoyalTeams] = useState<[RoyalTeamDraft, RoyalTeamDraft, RoyalTeamDraft]>(
    () => [0, 1, 2].map((index) => ({ id: newId("team"), name: `Equipo ${index + 1}`, color: MATCH_TEAM_DEFAULT_COLORS[index] })) as [RoyalTeamDraft, RoyalTeamDraft, RoyalTeamDraft],
  );
  const standings = useMemo(() => buildStandingsMap(data, match), [data, match]);
  const royalTeamIds = useMemo(() => royalTeams.map((team) => team.id) as [string, string, string], [royalTeams]);

  function balanceRows<T extends RoyalAssignableRow & TeamAssignableRow>(source: T[], ratings = standings): T[] {
    return matchFormat === "rey_de_la_cancha"
      ? applyBalancedRoyalTeams(source, data.players, ratings, royalTeamIds)
      : applyBalancedTeams(source, data.players, ratings);
  }

  function parse() {
    const parsed = parseWhatsAppList(raw, PER_MATCH_AMOUNT);
    setMatch((current) => ({ ...parsed.match, totalCost: current.totalCost }));
    setRows(balanceRows(parsed.players, buildStandingsMap(data, parsed.match)));
    setErrors(parsed.errors);
  }

  function updateRow(index: number, patch: Partial<(typeof rows)[number]>) {
    setRows((current) => {
      const nextRows = current.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row));
      return balanceRows(nextRows);
    });
  }

  function renameRoyalTeam(index: 0 | 1 | 2, name: string) {
    setRoyalTeams((current) => current.map((team, teamIndex) => (teamIndex === index ? { ...team, name } : team)) as [RoyalTeamDraft, RoyalTeamDraft, RoyalTeamDraft]);
  }

  function recolorRoyalTeam(index: 0 | 1 | 2, color: MatchTeamColor) {
    setRoyalTeams((current) => current.map((team, teamIndex) => (teamIndex === index ? { ...team, color } : team)) as [RoyalTeamDraft, RoyalTeamDraft, RoyalTeamDraft]);
  }

  function save() {
    if (!match.date || !match.time || rows.length === 0) {
      setErrors(["Completa fecha, hora y al menos un jugador antes de guardar."]);
      return;
    }
    const now = new Date().toISOString();
    const matchId = newMatchId(match.date, data.matches.map((item) => item.id));
    const nextMatch: Match = {
      id: matchId,
      date: match.date,
      time: match.time,
      location: match.location || "Por definir",
      status: "open",
      totalCost: Number(match.totalCost),
      weekLabel: weekLabel(match.date),
      monthKey: monthKey(match.date),
      courtCost: data.clubFinance.courtCost ?? COURT_COST,
      courtPrepaid: true,
      notes: match.notes,
      matchFormat,
      squadTarget: squadTargetFor({ matchFormat }),
      createdAt: now,
      updatedAt: now,
    };
    const balancedRows = balanceRows(rows);
    const nextRows: MatchPlayer[] = balancedRows.map((row) => {
      const player = findPlayerByAlias(data.players, row.name);
      const monthly = player ? isPlayerMonthlyForMonth(player.id, nextMatch.monthKey, data.players, data.monthlyPayments) : false;
      return {
        ...row,
        id: newId("mp"),
        matchId,
        playerId: player?.id,
        paymentStatus: monthly ? "paid" : row.paymentStatus,
        amountDue: monthly ? 0 : row.amountDue,
        amountPaid: monthly ? 0 : row.amountPaid,
        note: monthly && !row.note ? "mensualidad" : row.note,
        createdAt: now,
        updatedAt: now,
      };
    });
    const nextTeams: MatchTeam[] | undefined = matchFormat === "rey_de_la_cancha"
      ? royalTeams.map((team, index) => ({
          id: team.id,
          matchId,
          name: team.name,
          color: team.color,
          seq: index + 1,
          createdAt: now,
          updatedAt: now,
        }))
      : undefined;
    startTransition(async () => {
      try {
        const assigned = await saveMatchAction(nextMatch, nextRows, nextTeams, true);
        commit({
          ...replaceMatchPlayers(upsertMatch(data, nextMatch), matchId, assigned ?? nextRows),
          matchTeams: nextTeams ? [...data.matchTeams, ...nextTeams] : data.matchTeams,
        });
        router.push(`/matches/${matchId}`);
      } catch (error) {
        setErrors([error instanceof Error ? error.message : "No se pudo guardar el partido."]);
      }
    });
  }

  return (
    <>
      <PageTitle title="Nuevo partido" description="Pega la lista WhatsApp, revisa la tabla editable y guarda en la base." />
      <div className="mb-4 inline-flex flex-wrap rounded-md border border-(--border) bg-white/[0.04] p-1 text-sm font-bold">
        {([
          ["7x7", "7x7 (14 cupos)"],
          ["clasico", "6x6 Clasico (12 cupos)"],
          ["rey_de_la_cancha", "Rey de la Cancha (3 equipos)"],
        ] as const).map(([format, label]) => (
          <button
            key={format}
            type="button"
            aria-pressed={matchFormat === format}
            onClick={() => setMatchFormat(format)}
            className={`rounded px-3 py-1.5 transition ${matchFormat === format ? "bg-(--green) text-black" : "text-(--muted) hover:text-white"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <Card className="space-y-3">
          <textarea
            value={raw}
            aria-label="Lista de jugadores de WhatsApp"
            onChange={(event) => setRaw(event.target.value)}
            className="min-h-72 w-full rounded-md border border-(--border) bg-(--panel-strong) p-3 text-sm text-white outline-none focus:border-(--green) focus:ring-4 focus:ring-(--green)/20"
          />
          <div className="flex flex-wrap gap-2">
            <Button onClick={parse}><WalletCards size={16} />Pegar lista WhatsApp</Button>
            <Button onClick={save} variant="secondary" disabled={isPending}><Save size={16} />Guardar partido</Button>
          </div>
          {errors.map((error) => <p key={error} className="rounded-md bg-(--gold)/15 px-3 py-2 text-sm font-bold text-(--gold)">{error}</p>)}
        </Card>
        <div className="space-y-4">
          {matchFormat === "rey_de_la_cancha" ? (
            <NewMatchRoyalTeamSuggestion rows={rows} players={data.players} standings={standings} teams={royalTeams} onRenameTeam={renameRoyalTeam} onRecolorTeam={recolorRoyalTeam} />
          ) : (
            <NewMatchTeamSuggestion rows={rows} players={data.players} standings={standings} />
          )}
          <MatchEditor match={match} setMatch={setMatch} rows={rows} updateRow={updateRow} knownLocations={data.matches.map((item) => item.location)} lastLocation={data.matches[0]?.location ?? ""} showTeamColumn={matchFormat !== "rey_de_la_cancha"} />
        </div>
      </div>
    </>
  );
}


function MatchEditor({
  match,
  setMatch,
  rows,
  updateRow,
  knownLocations,
  lastLocation,
  showTeamColumn = true,
}: {
  match: { date: string; time: string; location: string; totalCost: number; notes: string };
  setMatch: (value: { date: string; time: string; location: string; totalCost: number; notes: string }) => void;
  rows: Omit<MatchPlayer, "id" | "matchId" | "createdAt" | "updatedAt">[];
  updateRow: (index: number, patch: Partial<Omit<MatchPlayer, "id" | "matchId" | "createdAt" | "updatedAt">>) => void;
  knownLocations: string[];
  lastLocation: string;
  showTeamColumn?: boolean;
}) {
  const locations = Array.from(new Set(knownLocations.filter(Boolean)));
  return (
    <Card className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Fecha" type="date" value={match.date} onChange={(date) => setMatch({ ...match, date })} />
        <Input label="Hora" type="time" value={match.time} onChange={(time) => setMatch({ ...match, time })} />
        <div className="space-y-1 sm:col-span-2">
          <label className="space-y-1 text-sm font-medium text-(--muted)">
            <span>Ubicacion</span>
            <div className="flex flex-wrap gap-2">
              <input
                list="known-locations"
                value={match.location}
                onChange={(event) => setMatch({ ...match, location: event.target.value })}
                className="h-10 min-w-0 flex-1 rounded-md border border-(--border) bg-(--panel-strong) px-3 text-sm text-white outline-none focus:border-(--green) focus:ring-4 focus:ring-(--green)/20"
              />
              <datalist id="known-locations">
                {locations.map((location) => <option key={location} value={location} />)}
              </datalist>
              {lastLocation ? (
                <Button variant="secondary" onClick={() => setMatch({ ...match, location: lastLocation })}>
                  Repetir semana pasada
                </Button>
              ) : null}
            </div>
          </label>
        </div>
        <Input label="Costo total" type="number" value={String(match.totalCost)} onChange={(totalCost) => setMatch({ ...match, totalCost: Number(totalCost) })} />
      </div>
      <EditableRows rows={rows} updateRow={updateRow} showTeamColumn={showTeamColumn} />
    </Card>
  );
}

function EditableRows({
  rows,
  updateRow,
  showTeamColumn = true,
}: {
  rows: Array<Omit<MatchPlayer, "id" | "matchId" | "createdAt" | "updatedAt"> | MatchPlayer>;
  updateRow: (index: number, patch: Partial<MatchPlayer>) => void;
  showTeamColumn?: boolean;
}) {
  return (
    <>
      <div className="space-y-3 md:hidden">
        {rows.map((row, index) => (
          <div key={`${row.name}-${index}-card`} className="rounded-md border border-(--border) bg-white/[0.04] p-3">
            <div className="grid gap-3">
              <Input label="# WhatsApp" type="number" value={String(row.whatsappOrder || index + 1)} onChange={(value) => updateRow(index, { whatsappOrder: Number(value) })} />
              <Input label="Jugador" value={row.name} onChange={(value) => updateRow(index, { name: value })} />
              <label className="space-y-1 text-sm font-medium text-(--muted)">
                <span>Pago</span>
                <select className="h-10 w-full rounded-md border border-(--border) bg-(--panel-strong) px-3 text-sm text-white" value={row.paymentStatus} onChange={(event) => updateRow(index, { paymentStatus: event.target.value as PaymentStatus })}>
                  <option value="paid">Pagado</option><option value="unpaid">No pagado</option><option value="promised">Prometido</option>
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <Input label="Debe" type="number" value={String(row.amountDue)} onChange={(value) => updateRow(index, { amountDue: Number(value) })} />
                <Input label="Pagado" type="number" value={String(row.amountPaid)} onChange={(value) => updateRow(index, { amountPaid: Number(value) })} />
              </div>
              {showTeamColumn ? (
                <label className="space-y-1 text-sm font-medium text-(--muted)">
                  <span>Equipo</span>
                  <select className="h-10 w-full rounded-md border border-(--border) bg-(--panel-strong) px-3 text-sm text-white" value={row.team} onChange={(event) => updateRow(index, { team: event.target.value as Team })}>
                    <option value="none">Sin equipo</option><option value="A">Rojo</option><option value="B">Amarillo</option>
                  </select>
                </label>
              ) : null}
              <Input label="Nota" value={row.note} onChange={(value) => updateRow(index, { note: value })} />
            </div>
          </div>
        ))}
      </div>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead className="border-b border-(--border) text-xs uppercase text-(--muted)">
            <tr><th className="py-2 pr-2">#</th><th className="py-2 pr-2">Jugador</th><th className="py-2 pr-2">Pago</th><th className="py-2 pr-2">Debe</th><th className="py-2 pr-2">Pagado</th>{showTeamColumn ? <th className="py-2 pr-2">Equipo</th> : null}<th className="py-2 pr-2">Nota</th></tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {rows.map((row, index) => (
              <tr key={`${row.name}-${index}`}>
                <td className="py-2 pr-2"><input aria-label={`Orden WhatsApp de jugador ${index + 1}`} className="h-9 w-16 rounded-md border border-(--border) bg-(--panel-strong) px-2 text-white" type="number" value={row.whatsappOrder || index + 1} onChange={(event) => updateRow(index, { whatsappOrder: Number(event.target.value) })} /></td>
                <td className="py-2 pr-2"><input aria-label={`Jugador de jugador ${index + 1}`} className="h-9 w-44 rounded-md border border-(--border) bg-(--panel-strong) px-2 text-white" value={row.name} onChange={(event) => updateRow(index, { name: event.target.value })} /></td>
                <td className="py-2 pr-2"><select aria-label={`Pago de jugador ${index + 1}`} className="h-9 rounded-md border border-(--border) bg-(--panel-strong) px-2 text-white" value={row.paymentStatus} onChange={(event) => updateRow(index, { paymentStatus: event.target.value as PaymentStatus })}><option value="paid">Pagado</option><option value="unpaid">No pagado</option><option value="promised">Prometido</option></select></td>
                <td className="py-2 pr-2"><input aria-label={`Debe de jugador ${index + 1}`} className="h-9 w-24 rounded-md border border-(--border) bg-(--panel-strong) px-2 text-white" type="number" value={row.amountDue} onChange={(event) => updateRow(index, { amountDue: Number(event.target.value) })} /></td>
                <td className="py-2 pr-2"><input aria-label={`Pagado de jugador ${index + 1}`} className="h-9 w-24 rounded-md border border-(--border) bg-(--panel-strong) px-2 text-white" type="number" value={row.amountPaid} onChange={(event) => updateRow(index, { amountPaid: Number(event.target.value) })} /></td>
                {showTeamColumn ? <td className="py-2 pr-2"><select aria-label={`Equipo de jugador ${index + 1}`} className="h-9 rounded-md border border-(--border) bg-(--panel-strong) px-2 text-white" value={row.team} onChange={(event) => updateRow(index, { team: event.target.value as Team })}><option value="none">Sin equipo</option><option value="A">Rojo</option><option value="B">Amarillo</option></select></td> : null}
                <td className="py-2 pr-2"><input aria-label={`Nota de jugador ${index + 1}`} className="h-9 w-44 rounded-md border border-(--border) bg-(--panel-strong) px-2 text-white" value={row.note} onChange={(event) => updateRow(index, { note: event.target.value })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
