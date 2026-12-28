"use client";

import { ClassicBoard } from "./ClassicBoard";
import { PrivateBalancePanel } from "./PrivateBalancePanel";
import type { TeamRule } from "@/lib/private-balance";
import { usePermission } from "./AuthMode";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Save, Shield, Sparkles } from "lucide-react";
import { Modal, PlayerEditorForm, HandicapComparison, HandicapStars, starsText, Button, Card, NewMatchTeamSuggestion, PageTitle, RoyalTeamRoster, useSifupData, type InitialDataProps } from "./ui";
import { savePlayerAction, saveMatchDetailAction, saveMatchTeamsAction } from "@/app/actions";
import { squadTargetFor } from "@/lib/sifup-constants";
import { playersForLineup, teamHandicap, comparePositions, handicapFor, lineupRole, applyBalancedRoyalTeams, applyBalancedTeams, buildStandingsMap, standingForMatchRow, type PlayerStanding } from "@/lib/standings";
import { syncSavedPlayer, playerForMatchRow, sortByWhatsappOrder, whatsappOrderFor } from "@/lib/store";
import type { AttendanceStatus, MatchPlayer, MatchTeam, Player, Team } from "@/lib/types";

export function TeamsPage({ id, initialData, initialRules }: { id: string; initialRules: TeamRule[] | null } & InitialDataProps) {
  const [rules, setRules] = useState(initialRules);
  const { data, commit } = useSifupData(initialData);
  const match = data.matches.find((item) => item.id === id);
  const [rows, setRows] = useState(() => data.matchPlayers.filter((row) => row.matchId === id));
  const [sort, setSort] = useState("position");
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();
  const canMatches = usePermission("matches");
  const canEditPlayers = usePermission("players");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [playerError, setPlayerError] = useState("");
  const standings = useMemo(() => buildStandingsMap(data, match), [data, match]);

  if (!match) return <PageTitle title="Partido no encontrado" description="No existe en la base de datos." />;
  const currentMatch = match;
  const canAssign = canMatches && currentMatch.status === "roster_locked";

  const lineup = playersForLineup(rows, data.players, standings, currentMatch.matchFormat === "rey_de_la_cancha" ? 3 : 2);

  const assigned = new Map<string, string>();
  const present = new Set<string>();
  for (const row of rows) {
    if (row.attendanceStatus !== "confirmed") continue;
    const player = playerForMatchRow(row, data.players);
    if (!player) continue;
    present.add(player.id);
    const side = match.matchFormat === "rey_de_la_cancha" ? row.teamId : row.team;
    if (side && side !== "none") assigned.set(player.id, side);
  }
  const conflict = rules?.find(r => r.kind === "apart" && assigned.has(r.a) && assigned.get(r.a) === assigned.get(r.b));
  const privatePanel = rules && (
    <>
      <PrivateBalancePanel players={data.players} present={present} standings={standings} rules={rules} onChange={setRules} />
      {conflict && <p role="alert" className="my-3 rounded-md bg-amber-400/10 p-3 text-sm text-amber-300">
        Solo administradores · Separa a {data.players.find(p => p.id === conflict.a)?.name} y {data.players.find(p => p.id === conflict.b)?.name} antes de guardar.
      </p>}
    </>
  );

  function rebalance(generate: () => MatchPlayer[]) {
    setError("");
    try {
      setRows(generate());
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo equilibrar el plantel.");
    }
  }

  // Edit the saved profile, not the temporary position chosen for this lineup.
  const editing = data.players.find(player => player.id === editingId);
  const openPlayer = canEditPlayers ? (playerId: string) => {
    setPlayerError("");
    setEditingId(playerId);
  } : undefined;

  function saveProfile(patch: Partial<Player>) {
    if (!editing || isPending) return;
    const updated = { ...editing, ...patch, updatedAt: new Date().toISOString() };
    if (!updated.name.trim()) {
      setPlayerError("Ingresa el nombre del jugador.");
      return;
    }
    setPlayerError("");
    startTransition(async () => {
      try {
        await savePlayerAction(updated);
        commit(current => syncSavedPlayer(current, updated));
        setRows(current => current.map(row => row.playerId === updated.id ? { ...row, name: updated.name } : row));
        setEditingId(null);
      } catch (err) {
        setPlayerError(err instanceof Error ? err.message : "No se pudo guardar la ficha.");
      }
    });
  }

  const playerEditor = canEditPlayers && editing ? (
    <Modal title={`Editar ficha de ${editing.name}`} onClose={() => { if (!isPending) setEditingId(null); }}>
      <fieldset disabled={isPending} aria-busy={isPending}>
        <PlayerEditorForm player={editing} onSave={saveProfile} allowMerge={false} />
      </fieldset>
      {playerError && <p role="alert" className="mt-2 text-sm text-(--gold)">{playerError}</p>}
    </Modal>
  ) : null;

  const orderControl = (
    <label className="flex items-center gap-2 text-xs font-semibold text-(--muted)">
      Ordenar por
      <select value={sort} onChange={event => setSort(event.target.value)}
        className="h-9 rounded-md border border-(--border) bg-(--panel-strong) px-2 text-sm text-white">
        <option value="position">Posición</option>
        <option value="rank">Ranking</option>
        <option value="name">Nombre</option>
        <option value="order">N.º WhatsApp</option>
      </select>
    </label>
  );
  function compareRows(left: MatchPlayer, right: MatchPlayer) {
    if (sort === "name") return left.name.localeCompare(right.name, "es");
    if (sort === "order") return whatsappOrderFor(left) - whatsappOrderFor(right);
    if (sort === "position") {
      const byPosition = comparePositions(playerForMatchRow(left, lineup), playerForMatchRow(right, lineup), standings);
      if (byPosition) return byPosition;
    }
    const rankA = standingForMatchRow(left, lineup, standings)?.rank ?? Infinity;
    const rankB = standingForMatchRow(right, lineup, standings)?.rank ?? Infinity;
    return rankA - rankB || whatsappOrderFor(left) - whatsappOrderFor(right) || left.name.localeCompare(right.name, "es");
  }

  if (currentMatch.matchFormat === "rey_de_la_cancha") {
    const matchTeams = data.matchTeams.filter((team) => team.matchId === currentMatch.id).sort((a, b) => a.seq - b.seq);

    function renameRoyalTeam(teamId: string, patch: Partial<Pick<MatchTeam, "name" | "color">>) {
      const now = new Date().toISOString();
      const nextTeams = data.matchTeams.map((team) => (team.id === teamId ? { ...team, ...patch, updatedAt: now } : team));
      commit({ ...data, matchTeams: nextTeams });
      const team = nextTeams.find((item) => item.id === teamId);
      if (team) saveMatchTeamsAction(currentMatch.id, [team]).catch((err) => setError(err instanceof Error ? err.message : "No se pudo guardar el equipo."));
    }

    function assignRoyalTeam(rowId: string, teamId: string) {
      setRows((current) => current.map((row) => (row.id === rowId ? { ...row, teamId, updatedAt: new Date().toISOString() } : row)));
    }

    function rebalanceRoyalTeams() {
      if (matchTeams.length !== 3) return;
      const teamIds = matchTeams.map((team) => team.id) as [string, string, string];
      rebalance(() => applyBalancedRoyalTeams(rows, data.players, standings, teamIds, rules ?? undefined));
    }

    const unassignedRows = rows.filter((row) => row.attendanceStatus === "confirmed" && !matchTeams.some((team) => team.id === row.teamId)).sort(compareRows);

    function saveRoyalRoster() {
      setError("");
      startTransition(async () => {
        try {
          await saveMatchDetailAction(currentMatch.id, rows);
          commit({ ...data, matchPlayers: data.matchPlayers.map((item) => rows.find((r) => r.id === item.id) ?? item) });
          router.push(`/matches/${currentMatch.id}`);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Error al guardar equipos.");
        }
      });
    }

    return (
      <>
        <PageTitle
          title={`Equipos - ${currentMatch.weekLabel || currentMatch.date}`}
          description={`${currentMatch.date} - ${currentMatch.location} - Rey de la Cancha`}
          action={
            <div className="flex gap-2">
              <Link href={`/matches/${currentMatch.id}`} className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-(--border) bg-white/[0.06] px-3 text-sm font-semibold text-white transition hover:bg-white/[0.12]">
                Volver al partido
              </Link>
              <Button onClick={saveRoyalRoster} disabled={isPending || !canAssign || !!conflict}>
                <Save size={16} />
                Guardar equipos
              </Button>
            </div>
          }
        />
        {canMatches && !canAssign ? (
          <div className="mb-4 flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm font-bold text-amber-400">
            <Shield size={18} />
            <span>La asignación de equipos está bloqueada. Debes cerrar la lista de jugadores primero desde la vista del partido.</span>
          </div>
        ) : null}
        {error ? <p className="mb-4 rounded-md bg-(--gold)/15 px-3 py-2 text-sm font-bold text-(--gold)">{error}</p> : null}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-(--border) bg-white/[0.04] px-3 py-2">
          <p className="text-xs font-bold text-(--muted)">{unassignedRows.length > 0 ? `${unassignedRows.length} jugador(es) sin equipo` : "Todos los confirmados tienen equipo"}</p>
          {orderControl}
          <Button variant="secondary" onClick={rebalanceRoyalTeams} disabled={isPending || !canAssign} className="h-8 px-2.5 text-xs">
            <Sparkles size={14} />
            Autoasignar por posición
          </Button>
        </div>
        {privatePanel}
        {playerEditor}
        <HandicapComparison showDuels={rules !== null} onEditPlayer={openPlayer} players={lineup} standings={standings}
          unassigned={unassignedRows} canAssign={canAssign && !isPending} teams={matchTeams.map(team => ({
          ...team, assign: rowId => assignRoyalTeam(rowId, team.id),
          rows: rows.filter(row => row.attendanceStatus === "confirmed" && row.teamId === team.id),
        }))} />
        {unassignedRows.length > 0 ? (
          <Card className="mb-4 space-y-2">
            <h2 className="text-sm font-bold text-white">Sin equipo ({unassignedRows.length})</h2>
            <ul className="space-y-1.5">
              {unassignedRows.map((row) => {
                const player = playerForMatchRow(row, lineup);
                return (
                  <li key={row.id} className="flex items-center justify-between gap-2 rounded border border-white/10 bg-black/10 px-2 py-1.5">
                    <span className="truncate text-sm font-semibold text-white">
                      {row.name}
                       · {lineupRole(player)} · <HandicapStars value={handicapFor(player, standingForMatchRow(row, lineup, standings))} />
                    </span>
                    <select
                      value=""
                      disabled={!canAssign}
                      onChange={(event) => assignRoyalTeam(row.id, event.target.value)}
                      className={`rounded border border-white/10 bg-black/30 px-1 py-0.5 text-xs font-bold text-white outline-none ${!canAssign ? "opacity-50 cursor-not-allowed" : ""}`}
                    >
                      <option value="" disabled>Asignar a...</option>
                      {matchTeams.map((team) => (
                        <option key={team.id} value={team.id}>{team.name}</option>
                      ))}
                    </select>
                  </li>
                );
              })}
            </ul>
          </Card>
        ) : null}
        <RoyalTeamRoster compareRows={compareRows} teams={matchTeams} rows={rows} players={lineup} standings={standings} isAdmin={canAssign} onRenameTeam={renameRoyalTeam} onAssignTeam={assignRoyalTeam} />
      </>
    );
  }

  const confirmedRows = rows.filter((r) => r.attendanceStatus === "confirmed");
  const squadTarget = squadTargetFor(currentMatch);
  const openSlots = Math.max(squadTarget - confirmedRows.length, 0);
  const galletaRows = sortByWhatsappOrder(rows.filter((row) => (row.attendanceStatus === "galleta" || row.attendanceStatus === "waitlist") && !row.note.toLowerCase().includes("banca")));
  const classicBoard = squadTarget === 14;
  const playableGalletas = classicBoard ? [] : galletaRows.slice(0, openSlots);
  const playableRowIds = new Set(playableGalletas.map((row) => row.id));
  const teamRows = [...confirmedRows, ...playableGalletas];
  const teamA = teamRows.filter((row) => row.team === "A");
  const teamB = teamRows.filter((row) => row.team === "B");
  const unassigned = teamRows.filter((row) => row.team !== "A" && row.team !== "B");

  const pointsA = teamA.reduce((sum, row) => sum + (standingForMatchRow(row, data.players, standings)?.points ?? 0), 0);
  const pointsB = teamB.reduce((sum, row) => sum + (standingForMatchRow(row, data.players, standings)?.points ?? 0), 0);
  const handicapA = teamHandicap(teamA, lineup, standings);
  const handicapB = teamHandicap(teamB, lineup, standings);
  const pointsDifference = Math.abs(pointsA - pointsB);
  const sortedTeamA = teamA.sort(compareRows);
  const sortedTeamB = teamB.sort(compareRows);
  const sortedUnassigned = unassigned.sort(compareRows);

  function handleTeamChange(rowId: string, team: Team) {
    setRows((current) =>
      current.map((row) => (row.id === rowId ? { ...row, team, updatedAt: new Date().toISOString() } : row))
    );
  }

  function resetBalancedTeams() {
    rebalance(() => applyBalancedTeams(rows, data.players, standings, playableRowIds, rules ?? undefined));
  }

  function save() {
    setError("");
    const nextRows = rows.map((row) => (
      playableRowIds.has(row.id) && row.team !== "none"
        ? { ...row, attendanceStatus: "confirmed" as AttendanceStatus, note: row.note.includes("Lista de espera") ? "galleta incorporada" : row.note, updatedAt: new Date().toISOString() }
        : row
    ));
    startTransition(async () => {
      try {
        await saveMatchDetailAction(currentMatch.id, nextRows);
        commit({ ...data, matchPlayers: data.matchPlayers.map((item) => nextRows.find((r) => r.id === item.id) ?? item) });
        router.push(`/matches/${currentMatch.id}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Error al guardar equipos.");
      }
    });
  }

  return (
    <>
      <PageTitle
        title={`Equipos - ${currentMatch.weekLabel || currentMatch.date}`}
        description={`${currentMatch.date} - ${currentMatch.location}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Link href={`/matches/${currentMatch.id}`} className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-(--border) bg-white/[0.06] px-3 text-sm font-semibold text-white transition hover:bg-white/[0.12]">
              Volver al partido
            </Link>
            <Button onClick={save} disabled={isPending || !canAssign || !!conflict || (classicBoard && (teamA.length !== 7 || teamB.length !== 7 || unassigned.length > 0))}>
              <Save size={16} />
              {classicBoard ? "Guardar equipos" : "Guardar y cerrar lista"}
            </Button>
          </div>
        }
      />

      {canMatches && !canAssign ? (
        <div className="mb-4 flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm font-bold text-amber-400">
          <Shield size={18} />
          <span>La asignación de equipos está bloqueada. Debes cerrar la lista de jugadores primero desde la vista del partido.</span>
        </div>
      ) : null}

      {error ? <p className="mb-4 rounded-md bg-(--gold)/15 px-3 py-2 text-sm font-bold text-(--gold)">{error}</p> : null}

      <div className="space-y-4">
        {classicBoard && <ClassicBoard key={id} rows={rows} players={data.players} lineup={lineup} standings={standings}
          rules={rules ?? []} editable={canAssign && !isPending} update={setRows} />}
        {privatePanel}
        {playerEditor}
        <details open={!classicBoard}>
          <summary className="cursor-pointer py-3 text-sm font-semibold">Comparar hándicap y ajustar el reparto</summary>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-(--border) bg-white/[0.04] px-3 py-2">
              <p className="text-xs font-bold text-(--muted)">
                Rojo {starsText(handicapA)} ★ · Amarillo {starsText(handicapB)} ★ · Diferencia {starsText(Math.abs(handicapA - handicapB))} ★<br />
                {pointsDifference === 0 ? "Igual puntaje de ranking" : `Diferencia: ${pointsDifference} pts`} · {teamRows.length}/{squadTarget} para jugar
              </p>
              {orderControl}
              <Button variant="secondary" onClick={resetBalancedTeams} disabled={isPending || !canAssign} className="h-8 px-2.5 text-xs">
                <Sparkles size={14} />
                Equilibrar por posición
              </Button>
            </div>


            <HandicapComparison showDuels={rules !== null} onEditPlayer={openPlayer} players={lineup} standings={standings}
              unassigned={sortedUnassigned} canAssign={canAssign && !isPending} teams={[
              { name: "Rojo", color: "red", rows: teamA, assign: rowId => handleTeamChange(rowId, "A") },
              { name: "Amarillo", color: "gold", rows: teamB, assign: rowId => handleTeamChange(rowId, "B") },
            ]} />
            {!rules?.length && <details className="rounded-md border border-(--border) p-3">
              <summary className="cursor-pointer text-sm font-semibold text-white">Revisar orden y reparto sugerido</summary>
              <div className="mt-3"><NewMatchTeamSuggestion rows={rows} players={data.players} standings={standings} /></div>
            </details>}

            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              <Card className="space-y-2 border-t-2 border-t-(--red)/70 bg-(--red)/5 p-3">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="flex items-center gap-2 text-sm font-bold text-white"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-(--red)" />Equipo Rojo</h2>
                  <div className="flex items-baseline gap-2"><span className="text-xs font-black text-(--muted)">{teamA.length} jug.</span><span className="text-lg font-black leading-none text-(--red)">{pointsA} pts</span></div>
                </div>
                <div className="space-y-1.5">
                  {sortedTeamA.map((row) => (
                    <TeamSelectorRow key={row.id} row={row} onChange={(team) => handleTeamChange(row.id, team)} players={lineup} standings={standings} disabled={!canAssign} />
                  ))}
                  {teamA.length === 0 ? <p className="text-sm text-(--muted) italic">Sin jugadores asignados</p> : null}
                </div>
              </Card>

              <Card className="space-y-2 border-t-2 border-t-(--gold)/70 bg-(--gold)/5 p-3">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="flex items-center gap-2 text-sm font-bold text-white"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-(--gold)" />Equipo Amarillo</h2>
                  <div className="flex items-baseline gap-2"><span className="text-xs font-black text-(--muted)">{teamB.length} jug.</span><span className="text-lg font-black leading-none text-(--gold)">{pointsB} pts</span></div>
                </div>
                <div className="space-y-1.5">
                  {sortedTeamB.map((row) => (
                    <TeamSelectorRow key={row.id} row={row} onChange={(team) => handleTeamChange(row.id, team)} players={lineup} standings={standings} disabled={!canAssign} />
                  ))}
                  {teamB.length === 0 ? <p className="text-sm text-(--muted) italic">Sin jugadores asignados</p> : null}
                </div>
              </Card>

              <Card className="space-y-2 border-t-2 border-t-white/25 p-3 md:col-span-2 lg:col-span-1">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="flex items-center gap-2 text-sm font-bold text-white"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-white/50" />Sin equipo</h2>
                  <span className="text-xs font-black text-(--muted)">{unassigned.length} pendientes</span>
                </div>
                <div className="space-y-1.5">
                  {sortedUnassigned.map((row) => (
                    <TeamSelectorRow key={row.id} row={row} onChange={(team) => handleTeamChange(row.id, team)} players={lineup} standings={standings} disabled={!canAssign} />
                  ))}
                  {unassigned.length === 0 ? <p className="rounded-md border border-(--green)/25 bg-(--green)/10 px-3 py-2 text-sm font-semibold text-(--green)">Todos los jugadores están asignados.</p> : null}
                </div>
              </Card>
            </div>
            {!classicBoard && galletaRows.length > playableGalletas.length ? (
              <Card className="border-(--gold)/30 bg-(--gold)/5 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-sm font-bold text-(--gold)">Galletas de respaldo</h2>
                  <span className="text-xs font-black text-(--muted)">{galletaRows.length - playableGalletas.length} disponibles</span>
                </div>
                <p className="text-xs text-(--muted)">El plantel ya tiene el cupo completo; quedan fuera de los equipos hasta que alguien se caiga o cambies el cupo.</p>
                <div className="flex flex-wrap gap-2">
                  {galletaRows.slice(playableGalletas.length).sort(compareRows).map((row) => <span key={row.id} className="rounded-md border border-(--gold)/30 bg-(--gold)/10 px-2.5 py-1.5 text-sm font-bold text-white">🍪 {row.name}</span>)}
                </div>
              </Card>
            ) : null}
          </div>
        </details>
      </div>
    </>
  );
}

function TeamSelectorRow({ row, onChange, players, standings, disabled }: { row: MatchPlayer; onChange: (team: Team) => void; players: Player[]; standings: Map<string, PlayerStanding>; disabled?: boolean }) {
  const player = playerForMatchRow(row, players);
  const isArq = player?.isGoalkeeper === true;
  const standing = standingForMatchRow(row, players, standings);

  return (
    <div className="flex items-center justify-between gap-2 rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-2">
      <div className="min-w-0">
        <p className="truncate font-semibold text-white">
          <span className="md:hidden">{row.name}</span>
          {player ? <Link href={`/players/${player.id}`} className="hidden hover:text-(--green) hover:underline md:inline">{row.name}</Link> : <span className="hidden md:inline">{row.name}</span>}
          {isArq ? (
            <span aria-label="Arquero" title="Arquero" className="ml-2 inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.2)]">
              <span aria-hidden="true" className="text-sm leading-none">🧤</span> ARQ
            </span>
          ) : null}
        </p>
        <p className="text-xs text-(--muted)">{lineupRole(player)} · <HandicapStars value={handicapFor(player, standing)} /> · {standing ? <><span>#{standing.rank} · </span><span className="text-sm font-black text-(--gold)">{standing.points} pts</span></> : "Sin ranking"}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1" role="group" aria-label={`Asignar equipo a ${row.name}`}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange("A")}
          aria-pressed={row.team === "A"}
          aria-label="Mover a Equipo Rojo"
          title="Mover a Equipo Rojo"
          className={`grid h-7 w-7 place-items-center rounded-full transition ${disabled ? "opacity-40 cursor-not-allowed pointer-events-none" : ""} ${row.team === "A" ? "bg-(--red) ring-2 ring-(--red)/30 ring-offset-2 ring-offset-(--panel)" : "bg-(--red)/35 hover:bg-(--red)"}`}
        >
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-white/90" />
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange("B")}
          aria-pressed={row.team === "B"}
          aria-label="Mover a Equipo Amarillo"
          title="Mover a Equipo Amarillo"
          className={`grid h-7 w-7 place-items-center rounded-full transition ${disabled ? "opacity-40 cursor-not-allowed pointer-events-none" : ""} ${row.team === "B" ? "bg-(--gold) ring-2 ring-(--gold)/30 ring-offset-2 ring-offset-(--panel)" : "bg-(--gold)/35 hover:bg-(--gold)"}`}
        >
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-white/90" />
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange("none")}
          aria-pressed={row.team === "none"}
          aria-label="Quitar del equipo"
          title="Quitar del equipo"
          className={`grid h-7 w-7 place-items-center rounded-full transition ${disabled ? "opacity-40 cursor-not-allowed pointer-events-none" : ""} ${row.team === "none" ? "bg-white/35 ring-2 ring-white/20 ring-offset-2 ring-offset-(--panel)" : "bg-white/15 hover:bg-white/35"}`}
        >
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-white/90" />
        </button>
      </div>
    </div>
  );
}
