"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ChevronRight, Pencil, Share } from "lucide-react";
import { usePermission } from "./AuthMode";
import { Button, Modal, PlayerEditorForm, useSifupData, type InitialDataProps } from "./ui";
import { savePlayerAction } from "@/app/actions";
import Image from "next/image";
import { WIN_POINTS, DRAW_POINTS, LOSS_POINTS, STANDINGS_WINDOW, TEAM_NAME } from "@/lib/sifup-constants";
import { calculateRoyalRecord, computePlayerStats, pointsForMatchRow, rankingMatches } from "@/lib/standings";
import { currentMonthKey, isPlayerMonthlyForMonth, nextMatch, syncSavedPlayer } from "@/lib/store";
import { buildStandingsImage, downloadBlob, shareRanking, type FormResult } from "@/lib/teams-image";
import type { PaymentPlan, Player } from "@/lib/types";

const outcomes = {
  win: ["✓", "Ganó", WIN_POINTS], loss: ["×", "Perdió", LOSS_POINTS],
  draw: ["−", "Empató", DRAW_POINTS], none: ["", "No jugó", 0],
} as const;

function Dot({ value, date }: { value: FormResult; date?: string }) {
  const [symbol, label] = outcomes[value];
  const title = date ? `${date}: ${label}` : label;
  return <span className={`rank-dot ${value}`} role="img" title={title} aria-label={title}>{symbol}</span>;
}

function RankingPreview({ blob, close }: { blob: Blob; close: () => void }) {
  const [url, setUrl] = useState("");
  const name = `sifup-ranking-${new Date().toISOString().slice(0, 10)}.png`;
  useEffect(() => {
    const src = URL.createObjectURL(blob);
    const frame = requestAnimationFrame(() => setUrl(src));
    return () => { cancelAnimationFrame(frame); URL.revokeObjectURL(src); };
  }, [blob]);
  const canShare = navigator.canShare?.({ files: [new File([blob], name, { type: blob.type })] });
  return (
    <Modal title="Imagen del ranking" onClose={close}>
      <div className="flex flex-wrap justify-center gap-2 pb-3">
        {canShare && <Button onClick={() => shareRanking(blob, name)}>Compartir imagen</Button>}
        <Button variant="secondary" onClick={() => downloadBlob(blob, name)}>Descargar PNG</Button>
      </div>
      {url && <Image src={url} alt="Ranking completo con puntos y rachas" unoptimized width={600} height={600} className="h-auto w-full" />}
    </Modal>
  );
}

export function StandingsPage({ initialData }: InitialDataProps) {
  const isAdmin = usePermission("players");
  const { data, commit } = useSifupData(initialData);
  const [editingPlayer, setEditingPlayer] = useState<Player | null>(null);
  const [error, setError] = useState("");

  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [preview, setPreview] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const matches = useMemo(() => rankingMatches(data.matches, data.results, data.matchTeams), [data]);
  const upcoming = useMemo(() => nextMatch(data.matches), [data.matches]);
  const rows = useMemo(() => {
    const month = currentMonthKey();
    return data.players.map((player) => {
      const stats = computePlayerStats(player, data);
      const form = matches.map((match): FormResult => {
        const appearance = stats.appearances.find((row) => row.matchId === match.id);
        if (!appearance) return "none";
        const points = match.matchFormat === "rey_de_la_cancha"
          ? calculateRoyalRecord([appearance], data.matchTeams).points
          : pointsForMatchRow(appearance, data.results.find((item) => item.matchId === match.id));
        return points === WIN_POINTS ? "win" : points === DRAW_POINTS ? "draw" : points === LOSS_POINTS ? "loss" : "none";
      });
      const plan: PaymentPlan | undefined = data.clubFinance.id
        ? isPlayerMonthlyForMonth(player.id, month, data.players, data.monthlyPayments) ? "monthly" : "perMatch"
        : undefined;
      return { ...stats, id: player.id, player: player.name, nickname: player.nickname, shortName: player.shortName,
        isGoalkeeper: player.isGoalkeeper, plan, form, source: player };
    }).sort((a, b) => b.points - a.points || b.winRate - a.winRate || b.played - a.played);
  }, [data, matches]);
  const detail = rows.find((row) => row.id === selected);
  const attendance = upcoming && detail && data.matchPlayers.find((mp) => mp.matchId === upcoming.id &&
    (mp.playerId ? mp.playerId === detail.id : mp.name.toLowerCase() === detail.player.toLowerCase()))?.attendanceStatus;
  const search = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const visible = rows.map((row, index) => ({ row, rank: index + 1 }))
    .filter(({ row }) => search(`${row.player} ${row.nickname || ""}`).includes(search(query.trim())));

  async function handleShare() {
    setBusy(true);
    setError("");
    try {
      const blob = await buildStandingsImage(rows);
      if (!blob) throw new Error();
      setPreview(blob);
    } catch {
      setError("No se pudo generar la imagen. Inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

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

  return (
    <div className="ranking">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Ranking</h1>
          <p className="text-sm text-(--muted)">Últimos {STANDINGS_WINDOW} partidos</p>
        </div>
        <Button variant="secondary" disabled={busy || !rows.length} onClick={handleShare}>
          <Share size={16} /> {busy ? "Preparando…" : "Compartir"}
        </Button>
      </div>
      {error && !editingPlayer && <p role="alert">{error}</p>}
      {matches.length > 0 && <div className="rank-podium">
        {rows.slice(0, 3).map((row, i) => (
          <button key={row.id} type="button" onClick={() => setSelected(row.id)}>
            <span className="min-w-0"><small>{i + 1}.º · {["Oro", "Plata", "Bronce"][i]}</small><b className="block sm:text-lg">{row.player}</b></span>
            <strong className="whitespace-nowrap text-xl sm:text-2xl">{row.points} <small className="text-xs">pts</small></strong>
          </button>
        ))}
      </div>}
      <div className="my-3 flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Clasificación</h2>
        <input type="search" aria-label="Buscar jugador" placeholder="Buscar jugador" className="w-[48%] max-w-56 rounded-lg border border-(--border) bg-(--row) px-3 py-2" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      <div className="rank-row text-xs text-(--muted)">
        <span>#</span><span>Jugador</span><span>Pts</span><span>PJ</span><span>G</span><span>E</span><span>P</span><span>Racha</span>
      </div>
      {!visible.length && <p role="status">{query ? "Sin coincidencias. Prueba con otro nombre." : "Todavía no hay jugadores."}</p>}
      {visible.map(({ row, rank }) => (
        <button type="button" key={row.id} className="rank-row" onClick={() => setSelected(row.id)}>
          <span className="text-sm text-(--muted)">{rank}</span>
          <span className="flex min-w-0 items-center gap-2">
            <span className="rank-initials shrink-0 rounded-lg bg-white/5 p-2 text-xs" aria-hidden>{(row.shortName || row.player).slice(0, 2).toUpperCase()}</span>
            <b className="min-w-0">{row.player}{row.isGoalkeeper && " 🧤"}</b>
          </span>
          <strong className="text-lg text-(--gold)">{row.points}</strong>
          <span>{row.played}</span><span>{row.wins}</span><span>{row.draws}</span><span>{row.losses}</span>
          <span className="rank-form">{row.form.map((value, i) => <Dot key={matches[i].id} value={value} date={matches[i].date} />)}</span>
          <ChevronRight size={13} aria-hidden />
        </button>
      ))}
      <section className="mt-6 space-y-3 text-sm text-(--muted)">
        <h2 className="text-lg font-bold text-white">¿Cómo se calcula el ranking?</h2>
        <p>Se suman los puntos de los últimos {STANDINGS_WINDOW} partidos del grupo, no los últimos de cada jugador. Si no jugaste, sumas 0. Cuando entra un nuevo resultado, sale el más antiguo.</p>
        <div className="flex flex-wrap gap-4">{(Object.keys(outcomes) as FormResult[]).map((value) => (
          <span key={value} className="flex items-center gap-2"><Dot value={value} /> {outcomes[value][1]} · {outcomes[value][2]}</span>
        ))}</div>
        <p>El partido más reciente está a la izquierda. Los empates en puntos se ordenan por porcentaje de victorias y luego por partidos jugados.</p>
      </section>
      {preview && <RankingPreview blob={preview} close={() => setPreview(null)} />}
      {detail && (
        <Modal title={detail.player} onClose={() => setSelected("")}>
          <p>{detail.points} puntos · {detail.played} PJ · {detail.wins} G · {detail.draws} E · {detail.losses} P</p>
          {detail.plan && <p>{detail.plan === "monthly" ? "Oficial" : "Galleta"}</p>}
          {upcoming && <p className="my-2 text-sm text-(--muted)">Próximo partido: {attendance === "confirmed" ? "Confirmado" : attendance === "out" ? "No asiste" : "Pendiente"}</p>}
          {matches.map((match, i) => {
            const value = detail.form[i];
            const result = data.results.find((item) => item.matchId === match.id);
            const winner = match.matchFormat === "rey_de_la_cancha" ? "Rey de la Cancha" : !result || result.winner === "draw" ? "Empate" : `Ganó ${TEAM_NAME[result.winner]}`;
            return (
              <Link key={match.id} href={`/matches/${match.id}`} className="flex items-center justify-between gap-2 border-t border-(--border) py-3 text-sm hover:underline">
                <span>{match.date.split("-").reverse().join("/")}<small className="block text-(--muted)">{winner}</small></span>
                <span className="flex items-center gap-2"><Dot value={value} />{outcomes[value][1]} · +{outcomes[value][2]} ›</span>
              </Link>
            );
          })}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <Link href={`/players/${detail.id}`} className="text-(--lime)">Ver ficha →</Link>
            {isAdmin && <Button variant="secondary" onClick={() => { setSelected(""); setEditingPlayer(detail.source); }}><Pencil size={14} /> Editar jugador</Button>}
          </div>
        </Modal>
      )}
      {editingPlayer ? (
        <Modal title={`Editar ${editingPlayer.name}`} onClose={() => setEditingPlayer(null)}>
          {error && <p role="alert">{error}</p>}
          <PlayerEditorForm player={editingPlayer} onSave={savePlayer} players={data.players} allowMerge={false} />
        </Modal>
      ) : null}
    </div>
  );
}
