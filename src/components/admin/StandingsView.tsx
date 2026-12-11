"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Check, Medal, Pencil, Share, Sparkles, Trophy, X } from "lucide-react";
import { useIsAdmin } from "./AuthMode";
import { Button, Modal, PlayerEditorForm, useSifupData, type InitialDataProps } from "./ui";
import { savePlayerAction } from "@/app/actions";
import { TEAM_NAME } from "@/lib/sifup-constants";
import { computePlayerStats, rankingMatches } from "@/lib/standings";
import { currentMonthKey, isPlayerMonthlyForMonth, nextMatch, syncSavedPlayer } from "@/lib/store";
import { downloadStandingsImage, type FormResult } from "@/lib/teams-image";
import type { PaymentPlan, Player } from "@/lib/types";

export function StandingsPage({ initialData }: InitialDataProps) {
  const isAdmin = useIsAdmin();
  const { data, commit } = useSifupData(initialData);
  const [editingPlayer, setEditingPlayer] = useState<Player | null>(null);
  const [error, setError] = useState("");

  const filteredStandings = useMemo(() => {
    const rankingMonth = currentMonthKey();
    const baseStandings = data.players.map((player) => {
      const stats = computePlayerStats(player, data);
      return {
        id: player.id,
        player: player.name,
        nickname: player.nickname,
        plan: (isPlayerMonthlyForMonth(player.id, rankingMonth, data.players, data.monthlyPayments) ? "monthly" : "perMatch") as PaymentPlan,
        shortName: player.shortName,
        isGoalkeeper: player.isGoalkeeper,
        ...stats,
      };
    }).sort((a, b) => b.points - a.points || b.winRate - a.winRate || b.played - a.played);

    let lastMonthlyIndex = -1;
    for (let i = baseStandings.length - 1; i >= 0; i--) {
      if (baseStandings[i].plan === "monthly") {
        lastMonthlyIndex = i;
        break;
      }
    }

    if (lastMonthlyIndex === -1) {
      return baseStandings;
    }

    return baseStandings.slice(0, lastMonthlyIndex + 1);
  }, [data]);

  const upcomingMatch = useMemo(() => nextMatch(data.matches), [data.matches]);

  const confirmedForNextMatch = useMemo(() => {
    if (!upcomingMatch) return new Set<string>();
    return new Set(
      data.matchPlayers
        .filter((mp) => mp.matchId === upcomingMatch.id && mp.attendanceStatus === "confirmed")
        .map((mp) => mp.playerId || mp.name.toLowerCase())
    );
  }, [upcomingMatch, data.matchPlayers]);

  const outForNextMatch = useMemo(() => {
    if (!upcomingMatch) return new Set<string>();
    return new Set(
      data.matchPlayers
        .filter((mp) => mp.matchId === upcomingMatch.id && mp.attendanceStatus === "out")
        .map((mp) => mp.playerId || mp.name.toLowerCase())
    );
  }, [upcomingMatch, data.matchPlayers]);

  const last5Matches = useMemo(() => rankingMatches(data.matches, data.results, data.matchTeams), [data]);

  const topThree = filteredStandings.slice(0, 3);
  const totalPlayed = data.results.length;
  const activePlayers = data.players.filter((player) => player.active).length;
  const recentResults = [...data.results]
    .map((result) => ({ result, match: data.matches.find((match) => match.id === result.matchId) }))
    .filter((item) => item.match)
    .sort((a, b) => (b.match?.date ?? "").localeCompare(a.match?.date ?? ""))
    .slice(0, 3);

  const rankClass = ["first", "second", "third"];

  function savePlayer(patch: Partial<Player>) {
    if (!editingPlayer) return;
    const updated = { ...editingPlayer, ...patch, updatedAt: new Date().toISOString() };
    savePlayerAction(updated)
      .then(() => {
        commit(syncSavedPlayer(data, updated));
        setEditingPlayer(null);
        setError("");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo guardar el jugador."));
  }

  function handleShare() {
    const rows = filteredStandings.map((row) => ({
      player: row.player,
      nickname: row.nickname,
      plan: row.plan,
      shortName: row.shortName,
      isGoalkeeper: row.isGoalkeeper,
      points: row.points,
      played: row.played,
      form: last5Matches.map((match): FormResult => {
        const mp = data.matchPlayers.find(
          (rowMp) =>
            rowMp.matchId === match.id &&
            (rowMp.playerId === row.id || rowMp.name === row.player) &&
            rowMp.attendanceStatus === "confirmed",
        );
        if (!mp || mp.team === "none") return "none";
        const result = data.results.find((r) => r.matchId === match.id);
        if (!result) return "none";
        if (result.winner === "draw") return "draw";
        return result.winner === mp.team ? "win" : "loss";
      }),
    }));
    downloadStandingsImage(rows).catch((err) => setError(err instanceof Error ? err.message : "No se pudo compartir la imagen."));
  }

  return (
    <div className="max-w-4xl mx-auto w-full px-4 pt-4 pb-12 space-y-6">
      <section className="hero">
        <div className="hero-bg" aria-hidden="true"></div>
        <div className="hero-copy">
          <div className="label-row">
            <span>SIFUP</span>
            <strong>Tabla viva de los martes</strong>
          </div>
          <h1>Rankings</h1>
          <p>Vision general, resultados y rendimiento acumulado por jugador, con deudas e invitados acotados.</p>
        </div>
        <div className="hero-metrics" aria-label="Vision general">
          <article className="metric cyan">
            <span>Partidos</span>
            <strong>{totalPlayed}</strong>
          </article>
          <article className="metric lime">
            <span>Jugadores</span>
            <strong>{activePlayers}</strong>
          </article>
        </div>
      </section>

      {error ? <p className="mb-4 rounded-md bg-(--gold)/15 px-3 py-2 text-sm font-bold text-(--gold)">{error}</p> : null}

      <section id="vision" className="vision-grid">
        <article id="top3" className="panel top-panel">
          <div className="panel-heading">
            <div>
              <h2>Top 3</h2>
              <p>Puntos primero, win rate despues.</p>
            </div>
            <span className="panel-icon gold"><Trophy size={16} /></span>
          </div>

          <div className="podium-grid">
            {topThree.map((row, index) => (
              <article key={row.player} className={`podium-card ${rankClass[index]}`} data-rank={index + 1}>
                <div className="podium-card-main-content">
                  <span className="medal"><Medal size={14} /></span>
                  <div className="podium-card-name-group">
                    <h3>{row.player}</h3>
                    <p>{row.nickname || (row.plan === "monthly" ? "Oficial" : "Galleta")}</p>
                  </div>
                </div>
                <div className="podium-footer">
                  <strong>{row.points} <span className="text-[10px] uppercase font-bold tracking-wider opacity-60">pts</span></strong>
                  <div className="flex items-center gap-1 shrink-0">
                    {last5Matches.map((match) => {
                      const mp = data.matchPlayers.find(
                        (rowMp) => rowMp.matchId === match.id &&
                          (rowMp.playerId === row.id || rowMp.name === row.player) &&
                          rowMp.attendanceStatus === "confirmed"
                      );
                      if (!mp || mp.team === "none") {
                        return <div key={match.id} className="h-3 w-3 rounded-full border border-current opacity-30" title={`${match.weekLabel}: No jugó`} />;
                      }
                      const result = data.results.find((r) => r.matchId === match.id);
                      if (!result) {
                        return <div key={match.id} className="h-3 w-3 rounded-full border border-current opacity-30" title={`${match.weekLabel}: No jugó`} />;
                      }
                      if (result.winner === "draw") {
                        return (
                          <div key={match.id} className="flex h-3 w-3 items-center justify-center rounded-full bg-current/25 text-[8px] font-black text-current" title={`${match.weekLabel}: Empate`}>
                            -
                          </div>
                        );
                      }
                      const win = result.winner === mp.team;
                      if (win) {
                        return (
                          <div key={match.id} className="flex h-3 w-3 items-center justify-center rounded-full bg-emerald-600 text-white" title={`${match.weekLabel}: Victoria`}>
                            <Check size={8} strokeWidth={4} />
                          </div>
                        );
                      } else {
                        return (
                          <div key={match.id} className="flex h-3 w-3 items-center justify-center rounded-full bg-red-600 text-white" title={`${match.weekLabel}: Derrota`}>
                            <X size={8} strokeWidth={3} />
                          </div>
                        );
                      }
                    })}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </article>

        <article id="resultados" className="panel results-panel">
          <div className="panel-heading">
            <div>
              <h2>Resultados</h2>
              <p>Ultimas fechas cerradas.</p>
            </div>
            <span className="panel-icon cyan"><Sparkles size={16} /></span>
          </div>

          <div className="result-list">
            {recentResults.map(({ result }, index) => {
              const winners = result.winner !== "draw"
                ? data.matchPlayers.filter((mp) => mp.matchId === result.matchId && mp.team === result.winner && mp.attendanceStatus === "confirmed")
                : [];
              return (
                <article
                  key={result.id}
                  style={{ background: "var(--row)", border: "1px solid rgba(255, 255, 255, 0.08)", borderRadius: "10px", padding: "12px" }}
                  className="flex flex-col gap-1.5"
                >
                  <div className="flex flex-col gap-0.5">
                    <strong className="text-sm font-bold text-white">
                      {result.winner === "draw" ? "Empate" : `Ganó el equipo ${TEAM_NAME[result.winner]}`}
                    </strong>
                    <span className="text-[11px] text-(--muted) font-medium">
                      {index === 0 ? "Semana pasada" : `Hace ${index + 1} semanas`}
                    </span>
                  </div>
                  {winners.length > 0 ? (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {winners.map((w) => (
                        <span key={w.id} className="inline-flex items-center rounded bg-(--green)/15 px-1.5 py-0.5 text-[9px] font-black text-(--green) uppercase tracking-wider">
                          {w.name}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-[10px] text-(--muted) italic mt-0.5">Empate</span>
                  )}
                </article>
              );
            })}
            {recentResults.length === 0 ? <p className="text-sm text-(--muted)">Aun no hay resultados cerrados.</p> : null}
          </div>
        </article>
      </section>

      <section id="ranking" className="panel ranking-panel">
        <div className="ranking-head">
          <div>
            <h2>Ranking general</h2>
            <p>Ordenado por puntos, rendimiento y PJ. Acotado hasta el ultimo oficial mensual.</p>
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={handleShare} variant="secondary" className="h-9 px-3 text-xs flex items-center gap-1.5">
              <Share size={14} /> Compartir
            </Button>
            <strong className="season-chip">Temporada actual</strong>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Jugador</th>
                <th className="text-center font-bold" style={{ color: "var(--gold)" }}>Puntos</th>
                <th className="optional text-center">PJ</th>
                <th className="optional text-center">G</th>
                <th className="optional text-center">E</th>
                <th className="optional text-center">P</th>
                <th className="text-center">Racha</th>
                {upcomingMatch ? <th className="text-center">Próx.</th> : null}
              </tr>
            </thead>
            <tbody>
              {filteredStandings.map((row, index) => (
                <tr key={row.player}>
                  <td>{index + 1}</td>
                  <td>
                    <div className="player">
                      <span className={row.plan !== "monthly" ? "galleta-bubble" : undefined}>
                        {row.shortName ? row.shortName.toUpperCase() : row.player.slice(0, 2).toUpperCase()}
                      </span>
                      <strong>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link href={`/players/${row.id}`} className="hover:text-(--green) hover:underline transition">
                            <b>{row.player}</b>
                          </Link>
                          {row.isGoalkeeper ? (
                            <span className="inline-flex items-center rounded bg-amber-500/15 px-1 py-0.5 text-[8px] font-black text-amber-500 uppercase tracking-wider gap-0.5" title="Arquero">
                              🧤 ARQ
                            </span>
                          ) : null}
                          {isAdmin ? (
                            <button
                              type="button"
                              onClick={() => {
                                const p = data.players.find((item) => item.id === row.id);
                                if (p) setEditingPlayer(p);
                              }}
                              className="text-(--muted) hover:text-white transition inline-flex"
                              title="Editar jugador"
                            >
                              <Pencil size={12} />
                            </button>
                          ) : null}
                        </div>
                        <small>{row.plan === "monthly" ? "Oficial" : "Galleta"} · {row.form}</small>
                      </strong>
                    </div>
                  </td>
                  <td className="points-cell text-center" style={{ fontSize: "20px", color: "var(--gold)", fontWeight: "1000" }}>{row.points}</td>
                  <td className="optional text-center">{row.played}</td>
                  <td className="optional text-center">{row.wins}</td>
                  <td className="optional text-center">{row.draws}</td>
                  <td className="optional text-center">{row.losses}</td>
                  <td className="align-middle">
                    <div className="flex items-center gap-1.5 justify-center">
                      {last5Matches.map((match) => {
                        const mp = data.matchPlayers.find(
                          (rowMp) => rowMp.matchId === match.id &&
                            (rowMp.playerId === row.id || rowMp.name === row.player) &&
                            rowMp.attendanceStatus === "confirmed"
                        );
                        if (!mp || mp.team === "none") {
                          return <div key={match.id} className="h-5 w-5 rounded-full border border-white/[0.12] bg-transparent" title={`${match.weekLabel}: No jugó`} />;
                        }
                        const result = data.results.find((r) => r.matchId === match.id);
                        if (!result) {
                          return <div key={match.id} className="h-5 w-5 rounded-full border border-white/[0.12] bg-transparent" title={`${match.weekLabel}: No jugó`} />;
                        }
                        if (result.winner === "draw") {
                          return (
                            <div key={match.id} className="flex h-5 w-5 items-center justify-center rounded-full bg-white/[0.12] text-[10px] font-black text-(--muted) border border-white/[0.08]" title={`${match.weekLabel}: Empate`}>
                              -
                            </div>
                          );
                        }
                        const win = result.winner === mp.team;
                        if (win) {
                          return (
                            <div key={match.id} className="flex h-5 w-5 items-center justify-center rounded-full bg-(--green) text-(--bg-deep)" title={`${match.weekLabel}: Victoria`}>
                              <Check size={11} strokeWidth={4} />
                            </div>
                          );
                        } else {
                          return (
                            <div key={match.id} className="flex h-5 w-5 items-center justify-center rounded-full bg-(--red)/85 text-white" title={`${match.weekLabel}: Derrota`}>
                              <X size={10} strokeWidth={3} />
                            </div>
                          );
                        }
                      })}
                    </div>
                  </td>
                  {upcomingMatch ? (
                    <td className="text-center align-middle">
                      {confirmedForNextMatch.has(row.id) || confirmedForNextMatch.has(row.player.toLowerCase()) ? (
                        <div className="inline-flex items-center justify-center text-(--green)" title="Confirmado para el próximo partido">
                          <Check size={16} strokeWidth={3} />
                        </div>
                      ) : outForNextMatch.has(row.id) || outForNextMatch.has(row.player.toLowerCase()) ? (
                        <div className="inline-flex items-center justify-center text-(--red)" title="No asiste al próximo partido">
                          <X size={14} strokeWidth={3} />
                        </div>
                      ) : (
                        <span className="text-(--muted) opacity-45" title="Pendiente de confirmación">
                          -
                        </span>
                      )}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {editingPlayer ? (
        <Modal title={`Editar ${editingPlayer.name}`} onClose={() => setEditingPlayer(null)}>
          <PlayerEditorForm player={editingPlayer} onSave={savePlayer} players={data.players} />
        </Modal>
      ) : null}
    </div>
  );
}
