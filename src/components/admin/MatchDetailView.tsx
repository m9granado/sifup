"use client";

import { CallUp } from "./CallUp";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Cookie, MapPin, MessageCircle, Pencil, Plus, RotateCcw, Save, Search, Share, Shield, Trophy, UserMinus, UserPlus, Users, X } from "lucide-react";
import { usePermission } from "./AuthMode";
import { HandicapStars, AdminOnlyNotice, Button, Card, CopyBlock, Input, Modal, NewMatchTeamSuggestion, PositionFields, PageTitle, PaymentBadge, RoyalTeamRoster, Stat, royalTeamRankingTotal, useSifupData, whatsappHref, type InitialDataProps } from "./ui";
import { clearMatchFinalStandingAction, closeMatchRosterAction, finishMatchGameAction, saveMatchAction, saveMatchDetailAction, savePlayerAction, savePositionAction, setMatchFinalStandingAction, startMatchGameAction, updateMatchAction, updateMatchGameScoreAction } from "@/app/actions";
import { matchStatusLabels } from "@/lib/matches-overview";
import { waitlistCapacityLabel } from "@/lib/match-detail-ux";
import { monthKey, weekLabel } from "@/lib/sifup-date";
import { LOSS_POINTS, MATCH_TEAM_COLOR_CLASSES, MATCH_TEAM_DEFAULT_COLORS, PER_MATCH_AMOUNT, ROYAL_GAME_TIME_LIMIT_MIN, ROYAL_GOAL_DIFF_TO_WIN, TEAM_NAME, WIN_POINTS, squadTargetFor } from "@/lib/sifup-constants";
import { playersForLineup, rolesFor, roleLabel, comparePositions, handicapFor, lineupRole, applyBalancedRoyalTeams, buildStandingsMap, rankingMatches, standingForMatchRow, type PlayerStanding } from "@/lib/standings";
import { adjacentMatches, findPlayerByAlias, formatCurrency, isMonthlyMatchRow, isPlayerMonthlyForMonth, matchRowBelongsToPlayer, newId, newPlayerId, playerForMatchRow, replaceMatchPlayers, prioritizedRows, skipsOfficial, rosterCloseProposal, rosterWaitlistRows, sortByWhatsappOrder, sortRowsMonthlyFirst, summarizeMatch, upsertMatch, upsertPlayer, upsertResult, whatsappOrderFor, type RosterCloseChoice, type RosterCloseProposal, type RosterCloseResult } from "@/lib/store";
import { downloadTeamsChallengeImage, type FormResult } from "@/lib/teams-image";
import { matchSummaryMessage, royalTeamsMessage, teamsMessage } from "@/lib/whatsapp";
import { positions } from "@/lib/types";
import type { AttendanceStatus, GameEndReason, Match, MatchGame, MatchPlayer, MatchResult, MatchStatus, MatchTeam, MonthlyPayment, Player, SifupData, Team } from "@/lib/types";

function addPlayerAlias(player: Player, alias: string) {
  const cleanAlias = alias.trim();
  if (!cleanAlias) return player;
  const aliases = player.nickname.split(/[|,/]/).map((item) => item.trim()).filter(Boolean);
  if (aliases.some((item) => item.toLocaleLowerCase("es-CL") === cleanAlias.toLocaleLowerCase("es-CL"))) return player;
  return { ...player, nickname: [...aliases, cleanAlias].join(", "), updatedAt: new Date().toISOString() };
}


function googleMapsHref(location: string) {
  if (!location.trim()) return "";
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
}

function matchStatusLabel(status: string) {
  return matchStatusLabels[status as MatchStatus] ?? status;
}


function sortRowsWithMonthlyLast(rows: MatchPlayer[], players: Player[], monthKey: string, monthlyPayments: MonthlyPayment[]) {
  return [...rows].sort((a, b) => {
    const monthlyA = isMonthlyMatchRow(a, players, monthKey, monthlyPayments) ? 1 : 0;
    const monthlyB = isMonthlyMatchRow(b, players, monthKey, monthlyPayments) ? 1 : 0;
    if (monthlyA !== monthlyB) return monthlyA - monthlyB;
    return whatsappOrderFor(a) - whatsappOrderFor(b) || a.name.localeCompare(b.name);
  });
}


type MatchPlayerSortKey = "position" | "order" | "name" | "rank" | "points" | "played" | "wins" | "draws" | "losses" | "team";
type FilterTab = "all" | "confirmed" | "waitlist" | "out" | "unanswered";

type UnansweredPlayerItem = {
  player: Player;
  existingRow?: MatchPlayer;
  totalPlayed: number;
  standing?: PlayerStanding;
  isMonthly: boolean;
  priorityScore: number;
};

function AttendanceStatusButtonGroup({
  currentStatus,
  name,
  onSelect,
}: {
  currentStatus?: string;
  name: string;
  onSelect: (status: AttendanceStatus) => void;
}) {
  const isWaitlist = currentStatus === "waitlist" || currentStatus === "galleta" || currentStatus === "banca";
  const isConfirmed = currentStatus === "confirmed";
  const isOut = currentStatus === "out";
  const isMaybe = currentStatus === "maybe";

  return (
    <div role="group" aria-label={`Asistencia de ${name}`} className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-black/40 p-1 shadow-inner md:flex-nowrap">
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onSelect("waitlist");
        }}
        className={`cursor-pointer inline-flex items-center justify-center rounded-md px-2 py-1 text-xs font-black transition-all active:scale-95 ${
          isWaitlist
            ? "bg-(--gold) text-black shadow-md ring-2 ring-(--gold)/50"
            : "border border-white/10 bg-white/[0.04] text-(--gold) hover:bg-(--gold)/20 hover:border-(--gold)/40"
        }`}
        title="Abierto / en espera / galleta"
        aria-pressed={isWaitlist}
      >
        Abierto
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onSelect("confirmed");
        }}
        className={`cursor-pointer inline-flex items-center justify-center rounded-md px-2 py-1 text-xs font-black transition-all active:scale-95 ${
          isConfirmed
            ? "bg-(--green) text-black shadow-md ring-2 ring-(--green)/50"
            : "border border-white/10 bg-white/[0.04] text-(--green) hover:bg-(--green)/20 hover:border-(--green)/40"
        }`}
        title="Sí voy (confirmar asistencia)"
        aria-pressed={isConfirmed}
      >
        Sí voy
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onSelect("out");
        }}
        className={`cursor-pointer inline-flex items-center justify-center rounded-md px-2 py-1 text-xs font-black transition-all active:scale-95 ${
          isOut
            ? "bg-(--red) text-white shadow-md ring-2 ring-(--red)/50"
            : "border border-white/10 bg-white/[0.04] text-(--red) hover:bg-(--red)/20 hover:border-(--red)/40"
        }`}
        title="No voy (baja)"
        aria-pressed={isOut}
      >
        No voy
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onSelect("maybe");
        }}
        className={`cursor-pointer inline-flex items-center justify-center rounded-md px-2 py-1 text-xs font-black transition-all active:scale-95 ${
          isMaybe
            ? "bg-amber-400 text-black shadow-md ring-2 ring-amber-400/50"
            : "border border-white/10 bg-white/[0.04] text-amber-300 hover:bg-amber-400/20 hover:border-amber-400/40"
        }`}
        title="Sin respuesta"
        aria-pressed={isMaybe}
      >
        Sin resp.
      </button>
    </div>
  );
}

function UnifiedRosterRow({
  order,
  name,
  player,
  row,
  standing,
  isMonthly,
  isArq,
  team,
  teamsAssigned,
  isAdmin,
  currentStatus,
  whatsappUrl,
  onOpenDetails,
  onSetStatus,
  onAssociate,
  onRemove,
}: {
  order: string;
  name: string;
  player?: Player;
  row?: MatchPlayer;
  standing?: PlayerStanding;
  isMonthly: boolean | undefined;
  isArq: boolean;
  team?: Team;
  teamsAssigned: boolean;
  isAdmin: boolean;
  currentStatus?: string;
  whatsappUrl?: string;
  onOpenDetails?: () => void;
  onSetStatus?: (status: AttendanceStatus) => void;
  onAssociate?: () => void;
  onRemove?: () => void;
}) {
  const isOut = currentStatus === "out";

  return (
    <tr className={`flex flex-wrap items-center border-b border-(--border) px-3 py-2 last:border-0 hover:bg-white/[0.04] transition md:table-row md:p-0 ${isOut ? "opacity-75" : ""}`}>
      <td className="hidden px-3 py-2.5 text-center text-xs font-bold text-(--muted) md:table-cell">
        {order}
      </td>
      <td className="block w-full min-w-0 break-words py-1 font-bold text-white md:table-cell md:w-auto md:px-3 md:py-2.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          {player ? (
            <Link
              href={`/players/${player.id}`}
              className={`hover:underline ${isOut ? "line-through text-(--muted)" : ""}`}
            >
              {name}
            </Link>
          ) : (
            <span className={isOut ? "line-through text-(--muted)" : ""}>{name}</span>
          )}
          {isArq ? (
            <span className="inline-flex items-center rounded bg-amber-500/15 px-1 py-0.5 text-[8px] font-black text-amber-400 uppercase tracking-wider">
              🧤 ARQ
            </span>
          ) : null}
          {player && !isArq ? <span className="text-xs text-(--muted)">{roleLabel(player)}</span> : null}
          {isMonthly === undefined ? null : isMonthly ? (
            <span className="inline-flex items-center rounded bg-(--cyan)/15 px-1 py-0.5 text-[8px] font-black text-(--cyan) uppercase tracking-wider">
              Mensual
            </span>
          ) : (
            <span
              title="Invitado (galleta)"
              aria-label="Invitado (galleta)"
              className="inline-flex items-center text-(--gold)"
            >
              <Cookie size={14} className="shrink-0" />
            </span>
          )}
        </div>
      </td>
      <td className="block py-1 pr-3 text-xs font-bold text-(--muted) md:table-cell md:px-3 md:py-2.5 md:text-center">
        {standing ? `#${standing.rank} · ${standing.played} PJ` : "Sin ranking"}
      </td>
      <td className={`block py-1 pr-3 font-black md:table-cell md:px-3 md:py-2.5 md:text-center ${isOut ? "text-(--muted)" : "text-(--gold)"}`}><span className="md:hidden">Pts: </span>
        {standing?.points ?? "—"}
      </td>
      <td className={`block py-1 pr-3 font-bold md:table-cell md:px-3 md:py-2.5 md:text-center ${isOut ? "text-(--muted)" : "text-white"}`}><span className="md:hidden">PJ: </span>
        {standing?.played ?? "—"}
      </td>
      <td className={`block py-1 pr-3 font-bold md:table-cell md:px-3 md:py-2.5 md:text-center ${isOut ? "text-(--muted)" : "text-(--green)"}`}><span className="md:hidden">G: </span>
        {standing?.wins ?? "—"}
      </td>
      <td className="block py-1 pr-3 font-bold text-(--muted) md:table-cell md:px-3 md:py-2.5 md:text-center"><span className="md:hidden">E: </span>
        {standing?.draws ?? "—"}
      </td>
      <td className={`block py-1 pr-3 font-bold md:table-cell md:px-3 md:py-2.5 md:text-center ${isOut ? "text-(--muted)" : "text-(--red)"}`}><span className="md:hidden">P: </span>
        {standing?.losses ?? "—"}
      </td>
      {teamsAssigned ? (
        <td className={`block py-1 pr-3 text-xs font-bold md:table-cell md:px-3 md:py-2.5 md:text-center ${team === "A" ? "text-(--red)" : team === "B" ? "text-(--gold)" : "text-(--muted)"}`}><span className="md:hidden">Equipo: </span>
          {team === "A" ? "Rojo" : team === "B" ? "Amarillo" : "—"}
        </td>
      ) : null}
      {isAdmin ? (
        <td className="block w-full py-1 text-left md:table-cell md:w-auto md:px-3 md:py-2.5 md:text-center">
          {onSetStatus ? (
            <AttendanceStatusButtonGroup
              currentStatus={currentStatus}
              name={name}
              onSelect={onSetStatus}
            />
          ) : null}
        </td>
      ) : null}
      {isAdmin ? (
        <td className="block w-full py-1 text-left md:table-cell md:w-auto md:px-3 md:py-2.5 md:text-center">
          <div className="flex flex-wrap items-center gap-1 md:justify-center">
            {onOpenDetails ? (
              <button
                type="button"
                onClick={onOpenDetails}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md p-1.5 text-(--muted) hover:bg-white/[0.14] transition cursor-pointer md:min-h-0 md:min-w-0"
                aria-label={`Editar ${name}`}
                title={`Editar ${name}`}
              >
                <Pencil size={15} />
              </button>
            ) : null}
            {whatsappUrl ? (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md p-1.5 text-(--green) hover:bg-(--green)/15 transition md:min-h-0 md:min-w-0"
                aria-label={`WhatsApp ${name}`}
                title={`WhatsApp ${name}`}
              >
                <MessageCircle size={15} />
              </a>
            ) : null}
            {!player && onAssociate ? (
              <button
                type="button"
                onClick={onAssociate}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md p-1.5 text-(--cyan) hover:bg-(--cyan)/15 transition md:min-h-0 md:min-w-0"
                aria-label={`Asociar ${name} a jugador existente`}
                title="Asociar a jugador existente"
              >
                <UserPlus size={15} />
              </button>
            ) : null}
            {row && onRemove ? (
              <button
                type="button"
                onClick={onRemove}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md p-1.5 text-(--red) hover:bg-(--red)/15 transition md:min-h-0 md:min-w-0"
                aria-label={`Quitar a ${name} del partido`}
                title={`Quitar a ${name} del partido`}
              >
                <UserMinus size={15} />
              </button>
            ) : null}
          </div>
        </td>
      ) : null}
    </tr>
  );
}

function UnifiedMatchRoster({
  rows,
  players,
  allMatchPlayers,
  standings,
  match,
  monthlyPayments,
  canViewFinances,
  isAdmin,
  onOpenDetails,
  onRemove,
  onAssociate,
  onAddPlayer,
  onQuickSetAttendanceStatus,
  onSetAttendanceStatus,
}: {
  rows: MatchPlayer[];
  players: Player[];
  allMatchPlayers: MatchPlayer[];
  standings: Map<string, PlayerStanding>;
  match: Match;
  monthlyPayments: MonthlyPayment[];
  canViewFinances: boolean;
  isAdmin: boolean;
  onOpenDetails?: (rowId?: string, player?: Player) => void;
  onRemove?: (rowId: string) => void;
  onAssociate?: (rowId: string) => void;
  onAddPlayer?: () => void;
  onQuickSetAttendanceStatus?: (player: Player, status: MatchPlayer["attendanceStatus"]) => void;
  onSetAttendanceStatus?: (rowId: string, status: MatchPlayer["attendanceStatus"]) => void;
}) {
  const isLocked = match.status === "roster_locked";
  const [tab, setTab] = useState<FilterTab>(() => (isLocked ? "confirmed" : "all"));
  const [prevIsLocked, setPrevIsLocked] = useState(isLocked);
  if (isLocked !== prevIsLocked) {
    setPrevIsLocked(isLocked);
    setTab(isLocked ? "confirmed" : "all");
  }
  const [search, setSearch] = useState("");
  const [showAllUnanswered, setShowAllUnanswered] = useState(false);
  const [unansweredExpanded, setUnansweredExpanded] = useState(false);
  const [sort, setSort] = useState<{ key: MatchPlayerSortKey; direction: "asc" | "desc" }>({ key: "order", direction: "asc" });

  const squadTarget = squadTargetFor(match);
  const teamsAssigned = hasTeamsAssigned(rows);

  const confirmedRows = useMemo(() => {
    return rows.filter((row) => row.attendanceStatus === "confirmed");
  }, [rows]);

  const confirmedOrderMap = useMemo(() => {
    const ordered = sortByWhatsappOrder(confirmedRows);
    const map = new Map<string, number>();
    ordered.forEach((row, idx) => {
      map.set(row.id, idx + 1);
    });
    return map;
  }, [confirmedRows]);

  const outRows = useMemo(() => {
    return sortRowsWithMonthlyLast(rows.filter((row) => row.attendanceStatus === "out"), players, match.monthKey, monthlyPayments);
  }, [rows, players, match.monthKey, monthlyPayments]);

  const waitlistRows = useMemo(() => {
    return rosterWaitlistRows(prioritizedRows(rows, players, match.monthKey, monthlyPayments));
  }, [rows, players, match.monthKey, monthlyPayments]);

  const unansweredItems = useMemo(() => {
    return players
      .filter((player) => {
        if (!player.active) return false;
        const row = rows.find((r) => matchRowBelongsToPlayer(r, player, players));
        if (row && (row.attendanceStatus === "confirmed" || row.attendanceStatus === "out" || row.attendanceStatus === "galleta" || row.attendanceStatus === "banca" || row.attendanceStatus === "waitlist")) {
          return false;
        }
        return true;
      })
      .map((player): UnansweredPlayerItem => {
        const existingRow = rows.find((r) => matchRowBelongsToPlayer(r, player, players));
        const totalPlayed = allMatchPlayers.filter((r) => matchRowBelongsToPlayer(r, player, players) && r.attendanceStatus === "confirmed").length;
        const standing = standingForMatchRow({ playerId: player.id, name: player.name }, players, standings);
        const isMonthly = isPlayerMonthlyForMonth(player.id, match.monthKey, players, monthlyPayments);
        const priorityScore = (isMonthly ? 100 : 0) + (totalPlayed * 10) + (standing?.points ?? 0);
        return {
          player,
          existingRow,
          totalPlayed,
          standing,
          isMonthly,
          priorityScore,
        };
      })
      .sort((a, b) => b.priorityScore - a.priorityScore || b.totalPlayed - a.totalPlayed || a.player.name.localeCompare(b.player.name));
  }, [players, rows, allMatchPlayers, standings, match.monthKey, monthlyPayments]);

  const confirmedCount = confirmedRows.length;
  const missing = Math.max(squadTarget - confirmedCount, 0);


  const sortedConfirmed = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = confirmedRows.filter((r) => {
      if (!query) return true;
      const p = playerForMatchRow(r, players);
      return r.name.toLowerCase().includes(query) || (p?.nickname?.toLowerCase().includes(query) ?? false);
    });

    if (sort.key === "order") {
      return [...list].sort((a, b) => {
        const keeperOrder = Number(!!playerForMatchRow(b, players)?.isGoalkeeper) - Number(!!playerForMatchRow(a, players)?.isGoalkeeper);
        if (keeperOrder) return keeperOrder;
        const monthlyA = isMonthlyMatchRow(a, players, match.monthKey, monthlyPayments) ? 0 : 1;
        const monthlyB = isMonthlyMatchRow(b, players, match.monthKey, monthlyPayments) ? 0 : 1;
        if (monthlyA !== monthlyB) return (sort.direction === "asc" ? 1 : -1) * (monthlyA - monthlyB);
        const orderA = confirmedOrderMap.get(a.id) ?? 999;
        const orderB = confirmedOrderMap.get(b.id) ?? 999;
        return (sort.direction === "asc" ? 1 : -1) * (orderA - orderB || a.name.localeCompare(b.name));
      });
    }

    return [...list].sort((left, right) => {
      const leftPlayer = playerForMatchRow(left, players);
      const rightPlayer = playerForMatchRow(right, players);
      if (sort.key === "position") return comparePositions(leftPlayer, rightPlayer, standings);
      const leftStanding = standingForMatchRow(left, players, standings);
      const rightStanding = standingForMatchRow(right, players, standings);

      const value = (row: MatchPlayer, player: Player | undefined, standing: PlayerStanding | undefined) => {
        if (sort.key === "name") return player?.name ?? row.name;
        if (sort.key === "team") return row.team;
        if (sort.key === "rank") return standing?.rank ?? Number.POSITIVE_INFINITY;
        return standing?.[sort.key as "points" | "played" | "wins" | "draws" | "losses"] ?? -1;
      };

      const leftVal = value(left, leftPlayer, leftStanding);
      const rightVal = value(right, rightPlayer, rightStanding);
      const comparison = typeof leftVal === "string" && typeof rightVal === "string"
        ? leftVal.localeCompare(rightVal, "es")
        : Number(leftVal) - Number(rightVal);

      if (comparison !== 0) return sort.direction === "asc" ? comparison : -comparison;
      return (leftStanding?.rank ?? Number.POSITIVE_INFINITY) - (rightStanding?.rank ?? Number.POSITIVE_INFINITY);
    });
  }, [confirmedRows, confirmedOrderMap, players, standings, sort, search, match.monthKey, monthlyPayments]);

  const sortedUnanswered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = unansweredItems.filter((item) => {
      if (!query) return true;
      return item.player.name.toLowerCase().includes(query) || (item.player.nickname?.toLowerCase().includes(query) ?? false);
    });

    if (sort.key === "order") {
      return [...list].sort((a, b) => (sort.direction === "asc" ? 1 : -1) * (b.priorityScore - a.priorityScore || b.totalPlayed - a.totalPlayed));
    }

    return [...list].sort((left, right) => {
      if (sort.key === "position") return comparePositions(left.player, right.player, standings);
      const value = (item: UnansweredPlayerItem) => {
        if (sort.key === "name") return item.player.name;
        if (sort.key === "team") return "";
        if (sort.key === "rank") return item.standing?.rank ?? Number.POSITIVE_INFINITY;
        if (sort.key === "played") return item.totalPlayed;
        return item.standing?.[sort.key as "points" | "wins" | "draws" | "losses"] ?? -1;
      };

      const leftVal = value(left);
      const rightVal = value(right);
      const comparison = typeof leftVal === "string" && typeof rightVal === "string"
        ? leftVal.localeCompare(rightVal, "es")
        : Number(leftVal) - Number(rightVal);

      if (comparison !== 0) return sort.direction === "asc" ? comparison : -comparison;
      return right.priorityScore - left.priorityScore;
    });
  }, [unansweredItems, sort, search, standings]);

  const visibleUnanswered = useMemo(() => {
    const hasQuery = Boolean(search.trim());
    if (!canViewFinances || tab === "unanswered" || showAllUnanswered || hasQuery) {
      return sortedUnanswered;
    }
    return sortedUnanswered.filter((item) => item.isMonthly || item.totalPlayed > 0);
  }, [sortedUnanswered, tab, showAllUnanswered, search, canViewFinances]);

  const occasionalCount = canViewFinances ? sortedUnanswered.filter((item) => !item.isMonthly && item.totalPlayed === 0).length : 0;

  const sortedOut = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = outRows.filter((r) => {
      if (!query) return true;
      const p = playerForMatchRow(r, players);
      return r.name.toLowerCase().includes(query) || (p?.nickname?.toLowerCase().includes(query) ?? false);
    });

    if (sort.key === "order") {
      return [...list].sort((a, b) => (sort.direction === "asc" ? 1 : -1) * (whatsappOrderFor(a) - whatsappOrderFor(b) || a.name.localeCompare(b.name)));
    }

    return [...list].sort((left, right) => {
      const leftPlayer = playerForMatchRow(left, players);
      const rightPlayer = playerForMatchRow(right, players);
      if (sort.key === "position") return comparePositions(leftPlayer, rightPlayer, standings);
      const leftStanding = standingForMatchRow(left, players, standings);
      const rightStanding = standingForMatchRow(right, players, standings);

      const value = (row: MatchPlayer, player: Player | undefined, standing: PlayerStanding | undefined) => {
        if (sort.key === "name") return player?.name ?? row.name;
        if (sort.key === "team") return "";
        if (sort.key === "rank") return standing?.rank ?? Number.POSITIVE_INFINITY;
        return standing?.[sort.key as "points" | "played" | "wins" | "draws" | "losses"] ?? -1;
      };

      const leftVal = value(left, leftPlayer, leftStanding);
      const rightVal = value(right, rightPlayer, rightStanding);
      const comparison = typeof leftVal === "string" && typeof rightVal === "string"
        ? leftVal.localeCompare(rightVal, "es")
        : Number(leftVal) - Number(rightVal);

      if (comparison !== 0) return sort.direction === "asc" ? comparison : -comparison;
      return (leftStanding?.rank ?? Number.POSITIVE_INFINITY) - (rightStanding?.rank ?? Number.POSITIVE_INFINITY);
    });
  }, [outRows, players, standings, sort, search]);

  const sortedWaitlist = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = waitlistRows.filter((r) => {
      if (!query) return true;
      const p = playerForMatchRow(r, players);
      return r.name.toLowerCase().includes(query) || (p?.nickname?.toLowerCase().includes(query) ?? false);
    });

    if (sort.key === "order") {
      return [...list].sort((a, b) => (sort.direction === "asc" ? 1 : -1) * (whatsappOrderFor(a) - whatsappOrderFor(b) || a.name.localeCompare(b.name)));
    }

    return [...list].sort((left, right) => {
      const leftPlayer = playerForMatchRow(left, players);
      const rightPlayer = playerForMatchRow(right, players);
      if (sort.key === "position") return comparePositions(leftPlayer, rightPlayer, standings);
      const leftStanding = standingForMatchRow(left, players, standings);
      const rightStanding = standingForMatchRow(right, players, standings);

      const value = (row: MatchPlayer, player: Player | undefined, standing: PlayerStanding | undefined) => {
        if (sort.key === "name") return player?.name ?? row.name;
        if (sort.key === "team") return "";
        if (sort.key === "rank") return standing?.rank ?? Number.POSITIVE_INFINITY;
        return standing?.[sort.key as "points" | "played" | "wins" | "draws" | "losses"] ?? -1;
      };

      const leftVal = value(left, leftPlayer, leftStanding);
      const rightVal = value(right, rightPlayer, rightStanding);
      const comparison = typeof leftVal === "string" && typeof rightVal === "string"
        ? leftVal.localeCompare(rightVal, "es")
        : Number(leftVal) - Number(rightVal);

      if (comparison !== 0) return sort.direction === "asc" ? comparison : -comparison;
      return (leftStanding?.rank ?? Number.POSITIVE_INFINITY) - (rightStanding?.rank ?? Number.POSITIVE_INFINITY);
    });
  }, [waitlistRows, players, standings, sort, search]);

  const toggleSort = (key: MatchPlayerSortKey) => {
    setSort((current) => ({
      key,
      direction: current.key === key && current.direction === "asc" ? "desc" : "asc",
    }));
  };

  const tabs: { key: FilterTab; label: string; count: number; colorClass: string }[] = [
    { key: "all", label: "Todos", count: confirmedCount + waitlistRows.length + outRows.length + unansweredItems.length, colorClass: "bg-white/10 text-white" },
    { key: "confirmed", label: "Confirmados", count: confirmedCount, colorClass: "bg-(--green)/20 text-(--green)" },
    { key: "waitlist", label: "En espera", count: waitlistRows.length, colorClass: "bg-(--gold)/20 text-(--gold)" },
    { key: "out", label: "No pueden", count: outRows.length, colorClass: "bg-(--red)/20 text-(--red)" },
    { key: "unanswered", label: "Sin respuesta", count: unansweredItems.length, colorClass: "bg-amber-500/20 text-amber-300" },
  ];

  const columns: { key: MatchPlayerSortKey; label: string; className?: string; hideOnMobile?: boolean }[] = [
    { key: "order", label: "#", className: "w-12 text-center" },
    { key: "name", label: "Jugador", className: "text-left" },
    { key: "rank", label: "Ranking", className: "text-center" },
    { key: "points", label: "Pts", className: "text-center text-(--gold)" },
    { key: "played", label: "PJ", className: "text-center" },
    { key: "wins", label: "G", className: "text-center text-(--green)", hideOnMobile: true },
    { key: "draws", label: "E", className: "text-center text-(--muted)", hideOnMobile: true },
    { key: "losses", label: "P", className: "text-center text-(--red)", hideOnMobile: true },
  ];

  const showConfirmed = tab === "all" || tab === "confirmed";
  const showWaitlist = tab === "all" || tab === "waitlist";
  const showOut = tab === "all" || tab === "out";
  const showUnanswered = tab === "all" || tab === "unanswered";

  const totalCols = columns.length + (teamsAssigned ? 1 : 0) + (isAdmin ? 2 : 0);

  return (
    <div className="space-y-4">
      {/* Barra superior de filtros, busqueda y contador */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className={`rounded-md border px-3 py-1.5 ${missing > 0 ? "border-(--gold)/40 bg-(--gold)/10" : "border-(--green)/40 bg-(--green)/10"}`}>
            <p className="text-[10px] font-black uppercase tracking-wide text-(--muted)">Plantel</p>
            <p className={`text-lg font-black leading-none ${missing > 0 ? "text-(--gold)" : "text-(--green)"}`}>
              {confirmedCount}/{squadTarget} · {missing > 0 ? `faltan ${missing}` : "completo"}
            </p>
          </div>
          <div className="flex max-w-full flex-wrap rounded-lg border border-(--border) bg-white/[0.03] p-1 text-xs font-bold">
            {tabs.map((t) => {
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTab(t.key)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition ${
                    active ? "bg-white/[0.14] text-white shadow-sm" : "text-(--muted) hover:text-white hover:bg-white/[0.05]"
                  }`}
                >
                  <span>{t.label}</span>
                  <span className={`rounded-full px-1.5 py-0.2 text-[10px] font-black ${t.colorClass}`}>
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px]">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-(--muted)" />
            <input
              type="text"
              value={search}
              aria-label="Buscar jugador en el plantel"
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar jugador..."
              className="w-full rounded-md border border-(--border) bg-black/20 py-1.5 pl-8 pr-2.5 text-xs text-white placeholder-(--muted) focus:border-(--green) focus:outline-none"
            />
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-(--muted)">
            Ordenar por
            <select value={sort.key} onChange={event => setSort({ key: event.target.value as MatchPlayerSortKey, direction: "asc" })}
              className="h-9 rounded-md border border-(--border) bg-(--panel-strong) px-2 text-sm text-white">
              <option value="order">Predeterminado</option>
              <option value="position">Posición</option>
              {columns.slice(1).map(column => <option key={column.key} value={column.key}>{column.label}</option>)}
              {teamsAssigned && <option value="team">Equipo</option>}
            </select>
          </label>
          {isAdmin && onAddPlayer ? (
            <Button variant="secondary" onClick={onAddPlayer}>
              <UserPlus size={16} />
              Agregar jugador
            </Button>
          ) : null}
        </div>
      </div>

      {/* Tabla Unificada */}
      <div className="overflow-x-auto rounded-lg border border-(--border)" role="region" aria-label="Tabla del plantel" tabIndex={0}>
        <table className="block w-full text-sm md:table md:min-w-[720px]">
          <thead className="block border-b border-(--border) bg-white/[0.04] text-[10px] font-black uppercase tracking-wide text-(--muted) md:table-header-group">
            <tr className="flex flex-wrap md:table-row">
              {columns.map((column) => {
                const active = sort.key === column.key;
                return (
                  <th
                    key={column.key}
                    aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}
                    className={`px-3 py-2 ${column.key === "order" ? "hidden md:table-cell" : ""} ${column.className ?? ""}`}
                  >
                    <button type="button" onClick={() => toggleSort(column.key)} className="inline-flex items-center gap-1 hover:text-white">
                      {column.label}
                      <span aria-hidden="true" className={active ? "text-white" : "text-(--muted)/60"}>
                        {active ? (sort.direction === "asc" ? "↑" : "↓") : "↕"}
                      </span>
                    </button>
                  </th>
                );
              })}
              {teamsAssigned ? (
                <th className="px-3 py-2 text-center">
                  <button type="button" onClick={() => toggleSort("team")} className="inline-flex items-center gap-1 hover:text-white">
                    Equipo
                    <span aria-hidden="true" className={sort.key === "team" ? "text-white" : "text-(--muted)/60"}>
                      {sort.key === "team" ? (sort.direction === "asc" ? "↑" : "↓") : "↕"}
                    </span>
                  </button>
                </th>
              ) : null}
              {isAdmin ? <th className="hidden px-3 py-2 text-center md:table-cell">Estado</th> : null}
              {isAdmin ? <th className="hidden px-3 py-2 text-center md:table-cell">Gestion</th> : null}
            </tr>
          </thead>
          <tbody className="block md:table-row-group">
            {/* 1. SECCION: 1) Confirmado */}
            {showConfirmed ? (
              <>
                {tab === "all" ? (
                  <tr className="block border-b border-(--border) bg-(--green)/10 md:table-row">
                    <td colSpan={totalCols} className="block px-3 py-1.5 md:table-cell">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-(--green)">
                          <span>1) Confirmado ({sortedConfirmed.length} / {squadTarget})</span>
                          {missing > 0 ? (
                            <span className="text-[11px] font-semibold text-(--muted)">· faltan {missing} para completar cupo</span>
                          ) : (
                            <span className="text-[11px] font-semibold text-(--green)">· plantel completo</span>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : null}
                {sortedConfirmed.length === 0 ? (
                  <tr className="border-b border-(--border)">
                    <td colSpan={totalCols} className="py-4 text-center text-xs text-(--muted)">
                      No hay jugadores confirmados {search ? "que coincidan con la busqueda" : "aun"}.
                    </td>
                  </tr>
                ) : (
                  sortedConfirmed.map((row, index) => {
                    const player = playerForMatchRow(row, players);
                    const standing = standingForMatchRow(row, players, standings);
                    const playerName = player?.name ?? row.name;
                    const isMonthly = isMonthlyMatchRow(row, players, match.monthKey, monthlyPayments);
                    const isArq = player?.isGoalkeeper === true;
                    const whatsapp = whatsappHref(row.phone || player?.phone || "");

                    return (
                      <UnifiedRosterRow
                        key={row.id}
                        order={`#${confirmedOrderMap.get(row.id) ?? index + 1}`}
                        name={playerName}
                        player={player}
                        row={row}
                        standing={standing}
                        isMonthly={canViewFinances ? isMonthly : undefined}
                        isArq={isArq}
                        team={row.team}
                        teamsAssigned={teamsAssigned}
                        isAdmin={isAdmin}
                        currentStatus={row.attendanceStatus}
                        whatsappUrl={whatsapp}
                        onOpenDetails={onOpenDetails ? () => onOpenDetails(row.id, player) : undefined}
                        onSetStatus={isLocked ? undefined : (onSetAttendanceStatus ? (status) => onSetAttendanceStatus(row.id, status) : undefined)}
                        onAssociate={!player && onAssociate ? () => onAssociate(row.id) : undefined}
                      />
                    );
                  })
                )}
              </>
            ) : null}

            {/* 2. SECCION: 2) En espera */}
            {showWaitlist ? (
              <>
                {tab === "all" ? (
                  <tr className="block border-b border-(--border) bg-(--gold)/10 md:table-row">
                    <td colSpan={totalCols} className="block px-3 py-1.5 md:table-cell">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-(--gold)">
                          <span>2) En espera ({sortedWaitlist.length})</span>
                          <span className="text-[11px] font-semibold text-(--muted)">
                            · {waitlistCapacityLabel(confirmedCount, waitlistRows.length, squadTarget)}
                          </span>
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : null}
                {sortedWaitlist.length === 0 ? (
                  <tr className="border-b border-(--border)">
                    <td colSpan={totalCols} className="py-4 text-center text-xs text-(--muted)">
                      No hay jugadores en espera {search ? "que coincidan con la busqueda" : ""}.
                    </td>
                  </tr>
                ) : (
                  sortedWaitlist.map((row, index) => {
                    const player = playerForMatchRow(row, players);
                    const standing = standingForMatchRow(row, players, standings);
                    const playerName = player?.name ?? row.name;
                    const isMonthly = isMonthlyMatchRow(row, players, match.monthKey, monthlyPayments);
                    const isArq = player?.isGoalkeeper === true;
                    const whatsapp = whatsappHref(row.phone || player?.phone || "");

                    return (
                      <UnifiedRosterRow
                        key={row.id}
                        order={`#${index + 1}`}
                        name={playerName}
                        player={player}
                        row={row}
                        standing={standing}
                        isMonthly={canViewFinances ? isMonthly : undefined}
                        isArq={isArq}
                        team={row.team}
                        teamsAssigned={teamsAssigned}
                        isAdmin={isAdmin}
                        currentStatus={row.attendanceStatus}
                        whatsappUrl={whatsapp}
                        onOpenDetails={onOpenDetails ? () => onOpenDetails(row.id, player) : undefined}
                        onSetStatus={isLocked ? undefined : (onSetAttendanceStatus ? (status) => onSetAttendanceStatus(row.id, status) : undefined)}
                        onAssociate={!player && onAssociate ? () => onAssociate(row.id) : undefined}
                        onRemove={onRemove ? () => onRemove(row.id) : undefined}
                      />
                    );
                  })
                )}
              </>
            ) : null}

            {/* 3. SECCION: 3) No pueden */}
            {showOut ? (
              <>
                {tab === "all" ? (
                  <tr className="block border-b border-(--border) bg-(--red)/10 md:table-row">
                    <td colSpan={totalCols} className="block px-3 py-1.5 md:table-cell">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-(--red)">
                          <span>3) No pueden ({sortedOut.length})</span>
                          <span className="text-[11px] font-semibold text-(--muted)">· bajas confirmadas para este partido</span>
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : null}
                {sortedOut.length === 0 ? (
                  <tr className="border-b border-(--border)">
                    <td colSpan={totalCols} className="py-4 text-center text-xs text-(--muted)">
                      No hay bajas registradas {search ? "que coincidan con la busqueda" : ""}.
                    </td>
                  </tr>
                ) : (
                  sortedOut.map((row) => {
                    const player = playerForMatchRow(row, players);
                    const standing = standingForMatchRow(row, players, standings);
                    const playerName = player?.name ?? row.name;
                    const isMonthly = isMonthlyMatchRow(row, players, match.monthKey, monthlyPayments);
                    const isArq = player?.isGoalkeeper === true;
                    const whatsapp = whatsappHref(row.phone || player?.phone || "");

                    return (
                      <UnifiedRosterRow
                        key={row.id}
                        order="—"
                        name={playerName}
                        player={player}
                        row={row}
                        standing={standing}
                        isMonthly={canViewFinances ? isMonthly : undefined}
                        isArq={isArq}
                        team={row.team}
                        teamsAssigned={teamsAssigned}
                        isAdmin={isAdmin}
                        currentStatus={row.attendanceStatus}
                        whatsappUrl={whatsapp}
                        onOpenDetails={onOpenDetails ? () => onOpenDetails(row.id, player) : undefined}
                        onSetStatus={isLocked ? undefined : (onSetAttendanceStatus ? (status) => onSetAttendanceStatus(row.id, status) : undefined)}
                        onAssociate={!player && onAssociate ? () => onAssociate(row.id) : undefined}
                        onRemove={onRemove ? () => onRemove(row.id) : undefined}
                      />
                    );
                  })
                )}
              </>
            ) : null}

            {/* 4. SECCION: 4) Sin respuesta */}
            {showUnanswered ? (
              <>
                {tab === "all" ? (
                  <tr className="block border-b border-(--border) bg-amber-500/10 md:table-row">
                    <td colSpan={totalCols} className="block px-3 py-1.5 md:table-cell">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-amber-400">
                          {search.trim() ? <span>4) Sin respuesta ({sortedUnanswered.length}) · resultados de búsqueda</span> : <button type="button" aria-expanded={unansweredExpanded} onClick={() => setUnansweredExpanded(!unansweredExpanded)} className="rounded py-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-(--green)">4) Sin respuesta ({sortedUnanswered.length}) · {unansweredExpanded ? "Ocultar" : "Mostrar"}</button>}
                          <span className="text-[11px] font-semibold text-(--muted)">· habituales priorizados por frecuencia de asistencia</span>
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : null}
                {(tab === "unanswered" || unansweredExpanded || Boolean(search.trim())) && (visibleUnanswered.length === 0 ? (
                  <tr className="border-b border-(--border)">
                    <td colSpan={totalCols} className="py-4 text-center text-xs text-(--muted)">
                      No hay jugadores pendientes {search ? "que coincidan con la busqueda" : ""}.
                    </td>
                  </tr>
                ) : (
                  visibleUnanswered.map((item) => {
                    const standing = item.standing;
                    const isArq = item.player.isGoalkeeper;
                    const pingText = `Hola ${item.player.nickname || item.player.name.split(" ")[0]}! ¿Juegas este martes en el SIFUP? Avisame para anotarte en la lista.`;
                    const whatsapp = whatsappHref(item.player.phone, pingText);
                    const existingRow = item.existingRow;

                    return (
                      <UnifiedRosterRow
                        key={item.player.id}
                        order="—"
                        name={item.player.name}
                        player={item.player}
                        row={existingRow}
                        standing={standing}
                        isMonthly={canViewFinances ? item.isMonthly : undefined}
                        isArq={isArq}
                        team={existingRow?.team}
                        teamsAssigned={teamsAssigned}
                        isAdmin={isAdmin}
                        currentStatus={existingRow?.attendanceStatus}
                        whatsappUrl={whatsapp}
                        onOpenDetails={onOpenDetails ? () => onOpenDetails(existingRow?.id, item.player) : undefined}
                        onSetStatus={isLocked ? undefined : (status) => {
                          if (existingRow && onSetAttendanceStatus) {
                            onSetAttendanceStatus(existingRow.id, status);
                          } else if (onQuickSetAttendanceStatus) {
                            onQuickSetAttendanceStatus(item.player, status);
                          }
                        }}
                      />
                    );
                  })
                ))}
                {tab === "all" && unansweredExpanded && !showAllUnanswered && occasionalCount > 0 && !search.trim() ? (
                  <tr className="border-b border-(--border) bg-white/[0.02]">
                    <td colSpan={totalCols} className="py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => setShowAllUnanswered(true)}
                        className="text-xs font-bold text-(--muted) hover:text-white transition inline-flex items-center gap-1"
                      >
                        + Mostrar {occasionalCount} jugadores ocasionales sin asistencia previa...
                      </button>
                    </td>
                  </tr>
                ) : tab === "all" && unansweredExpanded && showAllUnanswered && occasionalCount > 0 && !search.trim() ? (
                  <tr className="border-b border-(--border) bg-white/[0.02]">
                    <td colSpan={totalCols} className="py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => setShowAllUnanswered(false)}
                        className="text-xs font-bold text-(--muted) hover:text-white transition inline-flex items-center gap-1"
                      >
                        - Ocultar jugadores ocasionales
                      </button>
                    </td>
                  </tr>
                ) : null}
              </>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AddPlayerModal({
  standings,
  candidates,
  onClose,
  onAddExisting,
  onCreateAndAdd,
}: {
  standings: Map<string, PlayerStanding>;
  candidates: Player[];
  onClose: () => void;
  onAddExisting: (player: Player) => void;
  onCreateAndAdd?: (name: string, phone: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState("");
  const normalizedQuery = query.trim().toLocaleLowerCase("es-CL");
  const filteredCandidates = [...candidates].sort((a, b) => comparePositions(a, b, standings)).filter((player) => (
    (!role || roleLabel(player) === "Todas" || rolesFor(player).some(p => p === role)) &&
    (!normalizedQuery || `${player.name} ${player.nickname}`.toLocaleLowerCase("es-CL").includes(normalizedQuery))
  ));
  return (
    <Modal title="Agregar jugador al partido" onClose={onClose}>
      <div className="space-y-4">
        <div className="space-y-2">
          <p className="text-sm font-medium text-(--muted)">Jugadores existentes</p>
          <Input label="Buscar jugador" value={query} onChange={setQuery} />
          <select aria-label="Filtrar por posición" value={role} onChange={event => setRole(event.target.value)} className="w-full rounded-md bg-(--panel-strong) p-2">
            <option value="">Sin filtro de posición</option>
            {positions.map(p => <option key={p}>{p}</option>)}
          </select>
          <div className="max-h-56 space-y-1 overflow-auto">
            {candidates.length === 0 ? <p className="text-sm text-(--muted)">Todos los jugadores activos ya estan en este partido.</p> : null}
            {filteredCandidates.map((player) => (
              <button
                key={player.id}
                type="button"
                onClick={() => onAddExisting(player)}
                className="flex w-full items-center justify-between rounded-md border border-(--border) px-3 py-2 text-left text-sm hover:bg-white/[0.04]"
              >
                <span className="font-medium text-white">{player.name} · {roleLabel(player)} · <HandicapStars value={handicapFor(player, standings.get(player.id))} /></span>
                <Plus size={16} className="text-(--muted)" />
              </button>
            ))}
            {candidates.length > 0 && filteredCandidates.length === 0 ? <p className="py-4 text-center text-sm text-(--muted)">No hay jugadores que coincidan.</p> : null}
          </div>
        </div>
        {onCreateAndAdd ? <div className="space-y-2 border-t border-(--border) pt-3">
          <p className="text-sm font-medium text-(--muted)">Jugador nuevo</p>
          <Input label="Nombre" value={name} onChange={setName} />
          <Input label="Telefono (opcional)" value={phone} onChange={setPhone} />
          <Button onClick={() => onCreateAndAdd(name, phone)} disabled={!name.trim()}>
            <UserPlus size={16} />
            Crear y agregar
          </Button>
        </div> : null}
      </div>
    </Modal>
  );
}

function AssociatePlayerModal({
  row,
  candidates,
  matchPlayers,
  onClose,
  onAssociate,
}: {
  row?: MatchPlayer;
  candidates: Player[];
  matchPlayers: MatchPlayer[];
  onClose: () => void;
  onAssociate: (player: Player) => void;
}) {
  const [query, setQuery] = useState("");
  if (!row) return null;
  const normalizedQuery = query.trim().toLocaleLowerCase("es-CL");
  const filtered = candidates.filter((player) => !normalizedQuery || `${player.name} ${player.nickname}`.toLocaleLowerCase("es-CL").includes(normalizedQuery));
  const playedMatches = (player: Player) => matchPlayers.filter((item) =>
    item.attendanceStatus === "confirmed" &&
    (item.playerId === player.id || findPlayerByAlias(candidates, item.name)?.id === player.id),
  ).length;

  return (
    <Modal title={`Asociar ${row.name}`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-(--muted)">Elige el jugador correspondiente. El nombre de WhatsApp se agregará a su lista de apodos, separada por comas, para reconocerlo automáticamente después.</p>
        <Input label="Buscar jugador" value={query} onChange={setQuery} />
        <div className="max-h-[45vh] space-y-1 overflow-auto overscroll-contain rounded-md">
          {filtered.map((player) => (
            <button key={player.id} type="button" onClick={() => onAssociate(player)} className="flex w-full items-center justify-between gap-3 rounded-md border border-(--border) px-3 py-3 text-left transition active:bg-white/[0.10] hover:bg-white/[0.06]">
              <span className="min-w-0"><span className="block truncate font-bold text-white">{player.name}</span><span className="block truncate text-xs text-(--muted)">{player.nickname || "Sin apodo"} · {playedMatches(player)} PJ</span></span>
              <span className="shrink-0 text-xs font-bold text-(--cyan)">Asociar</span>
            </button>
          ))}
          {filtered.length === 0 ? <p className="py-4 text-center text-sm text-(--muted)">No hay jugadores que coincidan.</p> : null}
        </div>
      </div>
    </Modal>
  );
}

function PlayerDetailModal({
  row,
  onClose,
  onSave,
  onAssociate,
}: {
  row: MatchPlayer;
  onClose: () => void;
  onSave: (patch: Partial<MatchPlayer>) => void;
  onAssociate?: () => void;
}) {
  const [draft, setDraft] = useState(row);
  return (
    <Modal title={`Editar ${row.name}`} onClose={onClose}>
      <div className="space-y-3 pb-2">
        <Input label="Nombre" value={draft.name} onChange={(value) => setDraft({ ...draft, name: value })} />
        <Input label="Telefono" value={draft.phone} onChange={(value) => setDraft({ ...draft, phone: value })} />
        <label className="space-y-1 text-sm font-medium text-(--muted)">
          <span>Asistencia</span>
          <select className="h-10 w-full rounded-md border border-(--border) bg-(--panel-strong) px-3 text-sm text-white" value={draft.attendanceStatus} onChange={(event) => setDraft({ ...draft, attendanceStatus: event.target.value as MatchPlayer["attendanceStatus"] })}>
            <option value="confirmed">Sí voy</option>
            <option value="galleta">Galleta abierta</option>
            <option value="banca">Banca</option>
            <option value="maybe">Sin respuesta</option>
            <option value="out">No voy</option>
            <option value="waitlist">Abierto (legacy)</option>
          </select>
        </label>
        <Input label="# WhatsApp" type="number" value={String(draft.whatsappOrder)} onChange={(value) => setDraft({ ...draft, whatsappOrder: Number(value) })} />
        <div className="grid grid-cols-2 gap-3">
          <Input label="Debe" type="number" value={String(draft.amountDue)} onChange={(value) => setDraft({ ...draft, amountDue: Number(value) })} />
          <Input label="Pagado" type="number" value={String(draft.amountPaid)} onChange={(value) => setDraft({ ...draft, amountPaid: Number(value) })} />
        </div>
        <Input label="Goles en este partido" type="number" value={String(draft.goals ?? 0)} onChange={(value) => setDraft({ ...draft, goals: Math.max(0, Number(value)) })} />
        <Input label="Nota" value={draft.note} onChange={(value) => setDraft({ ...draft, note: value })} />
        <div className="flex gap-2">
          {onAssociate ? (
            <Button variant="secondary" onClick={onAssociate}>
              <UserPlus size={16} />
              Asociar jugador
            </Button>
          ) : null}
          <Button onClick={() => onSave(draft)}><Save size={16} />Guardar</Button>
        </div>
      </div>
    </Modal>
  );
}

function matchDateTime(match: Match) {
  return new Date(`${match.date}T${match.time || "00:00"}`);
}

function matchIsUpcoming(match: Match) {
  return matchDateTime(match) >= new Date();
}

function matchCountdownLabel(match: Match) {
  const hours = (matchDateTime(match).getTime() - Date.now()) / (1000 * 60 * 60);
  if (hours < 1) return "Es en menos de 1 hora";
  if (hours < 48) return `${Math.round(hours)} horas para el partido`;
  return `${Math.round(hours / 24)} dias para el partido`;
}

function hasTeamsAssigned(rows: MatchPlayer[]) {
  return rows.some((row) => row.team === "A" || row.team === "B");
}


function teamRankingTotal(rows: MatchPlayer[], players: Player[], standings: Map<string, PlayerStanding>, team: "A" | "B") {
  return rows
    .filter((row) => row.team === team && row.attendanceStatus === "confirmed")
    .reduce((sum, row) => sum + (standingForMatchRow(row, players, standings)?.points ?? 0), 0);
}

function RoyalHeroTeams({ teams, rows, players, standings }: { teams: MatchTeam[]; rows: MatchPlayer[]; players: Player[]; standings: Map<string, PlayerStanding> }) {
  if (teams.length === 0) return null;
  const sorted = [...teams].sort((a, b) => a.seq - b.seq);
  const closed = sorted.length === 3 && sorted.every((team) => team.finalRank);
  const ordered = closed ? [...sorted].sort((a, b) => (a.finalRank ?? 0) - (b.finalRank ?? 0)) : sorted;

  return (
    <div className="mt-5 grid gap-3 sm:grid-cols-3">
      {ordered.map((team) => {
        const colorClasses = MATCH_TEAM_COLOR_CLASSES[team.color];
        const teamRows = rows.filter((row) => row.teamId === team.id && row.attendanceStatus === "confirmed");
        const points = royalTeamRankingTotal(rows, players, standings, team.id);
        const rankLabel = team.finalRank === 1 ? "1° · Campeon" : team.finalRank === 2 ? "2° lugar" : team.finalRank === 3 ? "3° lugar" : null;
        const awardedPoints = team.finalRank === 1 ? WIN_POINTS : team.finalRank ? LOSS_POINTS : null;
        return (
          <div key={team.id} className={`rounded-lg border p-4 ${colorClasses.border} ${colorClasses.bg}`}>
            <p className={`text-sm font-black uppercase tracking-wide ${colorClasses.text}`}>{team.name}</p>
            {rankLabel ? (
              <>
                <p className="mt-2 text-xl font-black leading-none text-white">{rankLabel}</p>
                <p className="mt-1 text-xs font-bold uppercase text-(--muted)">{awardedPoints} pts por jugador</p>
              </>
            ) : (
              <>
                <p className="mt-2 text-2xl font-black leading-none text-white">{teamRows.length}</p>
                <p className="mt-1 text-xs font-bold uppercase text-(--muted)">jugadores · {points} pts</p>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

const WEEKDAY_NAMES_FULL = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const MONTH_NAMES_FULL = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

function matchImageDateLabel(match: Match) {
  const parsed = new Date(`${match.date}T12:00:00`);
  const weekday = WEEKDAY_NAMES_FULL[parsed.getDay()] ?? "";
  const month = MONTH_NAMES_FULL[parsed.getMonth()] ?? "";
  const timeFormatted = match.time.length <= 2 ? `${match.time.padStart(2, "0")}:00` : match.time.slice(0, 5);
  return `${weekday} ${parsed.getDate()} de ${month.toLowerCase()} · ${timeFormatted} h`;
}

function playerFormForImage(row: MatchPlayer, data: SifupData): FormResult[] {
  const player = playerForMatchRow(row, data.players);
  const playerId = player?.id ?? row.playerId;
  const playerName = player?.name ?? row.name;
  const recentMatches = rankingMatches(data.matches, data.results, data.matchTeams);
  return recentMatches.map((match) => {
    const mp = data.matchPlayers.find(
      (item) => item.matchId === match.id && (item.playerId === playerId || item.name === playerName) && item.attendanceStatus === "confirmed",
    );
    if (!mp || mp.team === "none") return "none";
    const result = data.results.find((r) => r.matchId === match.id);
    if (!result) return "none";
    if (result.winner === "draw") return "draw";
    return result.winner === mp.team ? "win" : "loss";
  });
}

function TeamsMatchupCard({ match, rows, data, standings }: { match: Match; rows: MatchPlayer[]; data: SifupData; standings: Map<string, PlayerStanding> }) {
  const players = playersForLineup(rows, data.players, standings, 2);
  const [isExporting, setIsExporting] = useState(false);
  const byPosition = (a: MatchPlayer, b: MatchPlayer) =>
    comparePositions(playerForMatchRow(a, players), playerForMatchRow(b, players), standings) ||
    (standingForMatchRow(b, players, standings)?.points ?? 0) - (standingForMatchRow(a, players, standings)?.points ?? 0);
  const teamA = rows.filter((row) => row.team === "A" && row.attendanceStatus === "confirmed").sort(byPosition);
  const teamB = rows.filter((row) => row.team === "B" && row.attendanceStatus === "confirmed").sort(byPosition);
  const pointsA = teamRankingTotal(rows, players, standings, "A");
  const pointsB = teamRankingTotal(rows, players, standings, "B");

  function imagePlayer(row: MatchPlayer) {
    const player = playerForMatchRow(row, players);
    return {
      name: player?.name ?? row.name,
      position: lineupRole(player),
      points: standingForMatchRow(row, players, standings)?.points ?? 0,
      form: playerFormForImage(row, data),
    } as const;
  }

  async function handleExport() {
    setIsExporting(true);
    try {
      await downloadTeamsChallengeImage(
        {
          matchLabel: matchImageDateLabel(match),
          location: match.location,
          teamAName: "Equipo Rojo",
          teamBName: "Equipo Amarillo",
          teamAPlayers: teamA.map(imagePlayer),
          teamBPlayers: teamB.map(imagePlayer),
          pointsA,
          pointsB,
        },
        `sifup-equipos-${match.date}.jpg`,
      );
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <Card className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-black text-white">Equipos Definidos</h2>
        <Button variant="secondary" onClick={handleExport} disabled={isExporting}>
          <Share size={16} />
          {isExporting ? "Generando..." : "Descargar imagen"}
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_auto_1fr] lg:items-stretch">
        <TeamMatchupPanel accentVar="--red" name="Equipo Rojo" count={teamA.length} points={pointsA} rows={teamA} players={players} standings={standings} data={data} />
        <div className="flex items-center justify-center">
          <span className="rounded-full border border-white/15 bg-white/[0.08] px-4 py-2 text-sm font-black text-white">VS</span>
        </div>
        <TeamMatchupPanel accentVar="--gold" name="Equipo Amarillo" count={teamB.length} points={pointsB} rows={teamB} players={players} standings={standings} data={data} />
      </div>
    </Card>
  );
}

function TeamMatchupPanel({
  accentVar,
  name,
  count,
  points,
  rows,
  players,
  standings,
  data,
}: {
  accentVar: "--red" | "--gold";
  name: string;
  count: number;
  points: number;
  rows: MatchPlayer[];
  players: Player[];
  standings: Map<string, PlayerStanding>;
  data: SifupData;
}) {
  const borderClass = accentVar === "--red" ? "border-(--red)/35" : "border-(--gold)/45";
  const bgClass = accentVar === "--red" ? "bg-(--red)/10" : "bg-(--gold)/10";
  const textClass = accentVar === "--red" ? "text-(--red)" : "text-(--gold)";
  const dotClass = accentVar === "--red" ? "bg-(--red)" : "bg-(--gold)";
  const dividerClass = accentVar === "--red" ? "border-(--red)/25" : "border-(--gold)/25";

  return (
    <div className={`rounded-lg border ${borderClass} ${bgClass} p-4`}>
      <p className={`text-sm font-black uppercase tracking-wide ${textClass}`}>{name}</p>
      <p className="mt-2 text-4xl font-black leading-none text-white">{count}</p>
      <p className="mt-1 text-xs font-bold uppercase text-(--muted)">jugadores · {points} pts</p>
      <div className={`mt-4 space-y-2.5 border-t pt-3 ${dividerClass}`}>
        {rows.map((row) => {
          const player = playerForMatchRow(row, players);
          const form = playerFormForImage(row, data);
          return (
            <div key={row.id} className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} />
                <span className="truncate text-sm font-bold text-white">{row.name}</span>
                <span className="text-xs text-(--muted)">{lineupRole(player)}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="text-xs font-bold text-(--muted)">{standingForMatchRow(row, players, standings)?.points ?? 0} pts</span>
                <FormDots form={form} />
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FormDots({ form }: { form: FormResult[] }) {
  return (
    <span className="flex items-center gap-1" aria-hidden="true">
      {form.map((res, index) => (
        <span
          key={index}
          className={
            res === "win"
              ? "h-2.5 w-2.5 rounded-full bg-(--green)"
              : res === "loss"
                ? "h-2.5 w-2.5 rounded-full bg-(--red)"
                : res === "draw"
                  ? "h-2.5 w-2.5 rounded-full bg-white/35"
                  : "h-2.5 w-2.5 rounded-full border border-white/30"
          }
        />
      ))}
    </span>
  );
}

function MatchHero({
  match,
  rows,
  result,
  matchTeams,
  players,
  standings,
  isAdmin,
  onSave,
  onEdit,
  isPending,
  previous,
  next,
}: {
  match: Match;
  rows: MatchPlayer[];
  result?: MatchResult;
  matchTeams: MatchTeam[];
  players: Player[];
  standings: Map<string, PlayerStanding>;
  isAdmin: boolean;
  onSave: () => void;
  onEdit: () => void;
  isPending: boolean;
  previous?: Match;
  next?: Match;
}) {
  const summary = summarizeMatch(rows);
  const upcoming = matchIsUpcoming(match);
  const isRoyal = match.matchFormat === "rey_de_la_cancha";
  const showResult = Boolean(result && !upcoming);
  const royalClosed = isRoyal && matchTeams.length === 3 && matchTeams.every((team) => team.finalRank);
  const resultPending = !upcoming && (isRoyal ? !royalClosed : !result);
  const teamA = rows.filter((row) => row.team === "A" && row.attendanceStatus === "confirmed");
  const teamB = rows.filter((row) => row.team === "B" && row.attendanceStatus === "confirmed");
  const pointsA = teamRankingTotal(rows, players, standings, "A");
  const pointsB = teamRankingTotal(rows, players, standings, "B");
  const confirmed = summary.confirmedCount;
  const squadTarget = squadTargetFor(match);
  const missing = Math.max(squadTarget - confirmed, 0);

  return (
    <section className="overflow-hidden rounded-xl border border-(--border) bg-(--panel) shadow-(--shadow)">
      <div className="relative overflow-hidden border-b border-(--border) p-4 sm:p-6">
        <div className="absolute inset-0 bg-[url('/brand/sifup-keyvisual-v1.png')] bg-cover bg-center opacity-20" aria-hidden="true" />
        <div className="absolute inset-0 bg-gradient-to-r from-(--bg-deep) via-(--bg-deep)/90 to-(--bg-deep)/55" aria-hidden="true" />
        <div className="relative">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
            <div className="min-w-0">
              <div className="label-row mb-3">
                <span>SIFUP</span>
                <strong>{upcoming ? "Partido por jugar" : resultPending ? "Resultado pendiente" : "Resultado cerrado"}</strong>
              </div>
              <h1 className="max-w-3xl text-2xl font-black uppercase leading-none text-white sm:text-6xl">{upcoming ? matchCountdownLabel(match) : (match.weekLabel || match.date)}</h1>
              <div className="mt-3 flex flex-wrap gap-2 text-sm font-bold sm:mt-4 sm:gap-3">
                <p className="flex items-center gap-2 text-white">
                  <CalendarDays size={16} className="text-(--cyan)" />
                  <span>{match.date} · {match.time}</span>
                </p>
                <a
                  href={googleMapsHref(match.location)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-start gap-2 text-(--muted) hover:text-white hover:underline"
                >
                  <MapPin size={16} className="mt-0.5 text-(--gold)" />
                  <span>{match.location}</span>
                </a>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {previous ? (
                <Link href={`/matches/${previous.id}`} className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-(--border) bg-white/[0.06] px-3 text-sm font-semibold text-white transition hover:bg-white/[0.12]">
                  <ChevronLeft size={16} />
                  Anterior
                </Link>
              ) : null}
              {next ? (
                <Link href={`/matches/${next.id}`} className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-(--border) bg-white/[0.06] px-3 text-sm font-semibold text-white transition hover:bg-white/[0.12]">
                  Proximo
                  <ChevronRight size={16} />
                </Link>
              ) : null}
              {isAdmin ? <Button variant="secondary" onClick={onEdit}><Pencil size={16} />Editar partido</Button> : null}
              {isAdmin ? <Button onClick={onSave} disabled={isPending}><Save size={16} />Guardar plantel</Button> : null}
            </div>
          </div>
          {isAdmin ? <p className="mt-2 text-xs text-(--muted)">Los cambios de asistencia se guardan automáticamente. Guardar plantel vuelve a guardar la lista actual.</p> : null}

          <div className="mt-4 sm:mt-6">
            <div className={`rounded-lg border p-3 sm:p-4 ${missing > 0 ? "border-(--gold)/45 bg-(--gold)/12" : "border-(--green)/45 bg-(--green)/12"}`}>
              <p className="text-[11px] font-black uppercase tracking-wide text-(--muted)">Jugadores confirmados</p>
              <p className={`mt-1 text-3xl font-black leading-none sm:mt-2 sm:text-5xl ${missing > 0 ? "text-(--gold)" : "text-(--green)"}`}>{confirmed}/{squadTarget}</p>
              <p className="mt-1 text-sm font-bold text-(--muted)">{missing > 0 ? `faltan ${missing} jugadores` : "plantel completo"}</p>
            </div>
          </div>

          {isRoyal ? (
            <RoyalHeroTeams teams={matchTeams} rows={rows} players={players} standings={standings} />
          ) : showResult ? (
          <div className="mt-5 grid gap-3 lg:grid-cols-[1fr_auto_1fr] lg:items-center">
            <div className="rounded-lg border border-(--red)/35 bg-(--red)/10 p-4">
              <p className="text-sm font-black uppercase tracking-wide text-(--red)">Equipo Rojo</p>
              <p className={`mt-2 text-2xl font-black leading-none ${showResult && result?.winner === "A" ? "text-(--red)" : "text-white"}`}>{showResult ? (result?.winner === "A" ? "Ganador" : result?.winner === "draw" ? "Empate" : "Perdió") : teamA.length}</p>
              <p className="mt-1 text-xs font-bold uppercase text-(--muted)">{showResult ? "resultado final" : `jugadores · ${pointsA} pts`}</p>
            </div>
            <div className="grid place-items-center">
              <span className="rounded-full border border-white/15 bg-white/[0.08] px-4 py-2 text-sm font-black text-white">VS</span>
            </div>
            <div className="rounded-lg border border-(--gold)/45 bg-(--gold)/10 p-4 lg:text-right">
              <p className="text-sm font-black uppercase tracking-wide text-(--gold)">Equipo Amarillo</p>
              <p className={`mt-2 text-2xl font-black leading-none ${showResult && result?.winner === "B" ? "text-(--gold)" : "text-white"}`}>{showResult ? (result?.winner === "B" ? "Ganador" : result?.winner === "draw" ? "Empate" : "Perdió") : teamB.length}</p>
              <p className="mt-1 text-xs font-bold uppercase text-(--muted)">{showResult ? "resultado final" : `jugadores · ${pointsB} pts`}</p>
            </div>
          </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function MatchPaymentsSection({ rows, match }: { rows: MatchPlayer[]; match: Match }) {
  const [now] = useState(() => Date.now());
  const timeFormatted = match.time.length <= 2 ? `${match.time.padStart(2, "0")}:00` : match.time.slice(0, 5);
  const matchStart = new Date(`${match.date}T${timeFormatted || "00:00"}`).getTime();
  if (!isNaN(matchStart) && now < matchStart) {
    return null;
  }

  const confirmedRows = sortByWhatsappOrder(rows.filter((row) => row.attendanceStatus === "confirmed"));
  const summary = summarizeMatch(rows);

  return (
    <Card className="mt-4 space-y-3">
      <div>
        <p className="text-xs font-black uppercase tracking-wide text-(--muted)">Plantel</p>
        <h2 className="mt-1 text-xl font-black text-white">Pagos del partido</h2>
      </div>
      {confirmedRows.length === 0 ? (
        <p className="text-sm text-(--muted)">Todavía no hay jugadores confirmados para este partido.</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Pagado" value={summary.paidCount} tone="green" />
            <Stat label="Prometido" value={summary.promisedCount} tone="gold" />
            <Stat label="No pagado" value={summary.unpaidCount} tone="red" />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Recaudado" value={formatCurrency(summary.totalCollected)} />
            <Stat label="Esperado" value={formatCurrency(summary.totalExpected)} />
            <Stat label="Pendiente" value={formatCurrency(summary.pendingAmount)} tone={summary.pendingAmount > 0 ? "gold" : "default"} />
          </div>
          <div className="overflow-x-auto rounded-lg border border-(--border)">
            <table className="w-full min-w-[420px] text-sm">
              <thead className="border-b border-(--border) bg-white/[0.04] text-[10px] font-black uppercase tracking-wide text-(--muted)">
                <tr>
                  <th className="px-3 py-2 text-left">Jugador</th>
                  <th className="px-3 py-2 text-center">Estado</th>
                  <th className="px-3 py-2 text-right">Debe</th>
                  <th className="px-3 py-2 text-right">Pagado</th>
                </tr>
              </thead>
              <tbody>
                {confirmedRows.map((row) => (
                  <tr key={row.id} className="border-b border-(--border) last:border-0">
                    <td className="px-3 py-2 font-medium text-white">{row.name}</td>
                    <td className="px-3 py-2 text-center"><PaymentBadge status={row.paymentStatus} /></td>
                    <td className="px-3 py-2 text-right text-(--muted)">{formatCurrency(row.amountDue)}</td>
                    <td className="px-3 py-2 text-right text-white">{formatCurrency(row.amountPaid)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}

function formatElapsed(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function LiveTimer({ startedAt }: { startedAt: string }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const elapsedMs = now - new Date(startedAt).getTime();
  const limitMs = ROYAL_GAME_TIME_LIMIT_MIN * 60_000;
  const color = elapsedMs >= limitMs ? "text-(--red)" : elapsedMs >= limitMs - 2 * 60_000 ? "text-(--gold)" : "text-white";

  return <span className={`font-black tabular-nums ${color}`}>{formatElapsed(elapsedMs)}</span>;
}

function GameWinnerHint({ game, teamsById }: { game: MatchGame; teamsById: Map<string, MatchTeam> }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const elapsedMs = now - new Date(game.startedAt).getTime();
  const suggestedTeamId = suggestGameWinner(game, elapsedMs, game.homeTeamId, game.awayTeamId);
  return (
    <p className="text-center text-xs text-(--muted)">
      Sugerido: gana {teamsById.get(suggestedTeamId)?.name} (dif. 2 goles o 10 min, empate se lo queda quien defiende la cancha)
    </p>
  );
}

function suggestGameWinner(game: { scoreHome: number; scoreAway: number }, elapsedMs: number, homeTeamId: string, awayTeamId: string) {
  const diff = game.scoreHome - game.scoreAway;
  if (Math.abs(diff) >= ROYAL_GOAL_DIFF_TO_WIN) return diff > 0 ? homeTeamId : awayTeamId;
  if (elapsedMs >= ROYAL_GAME_TIME_LIMIT_MIN * 60_000) {
    if (diff !== 0) return diff > 0 ? homeTeamId : awayTeamId;
    return homeTeamId;
  }
  return diff >= 0 ? homeTeamId : awayTeamId;
}

function suggestEndReason(game: { scoreHome: number; scoreAway: number }): GameEndReason {
  return Math.abs(game.scoreHome - game.scoreAway) >= ROYAL_GOAL_DIFF_TO_WIN ? "goal_diff" : "time_limit";
}

function suggestFinalOrder(teams: MatchTeam[], games: MatchGame[]): string[] {
  const winsByTeam = new Map(teams.map((team) => [team.id, 0]));
  games.forEach((game) => {
    if (game.status === "finished" && game.winnerTeamId) {
      winsByTeam.set(game.winnerTeamId, (winsByTeam.get(game.winnerTeamId) ?? 0) + 1);
    }
  });
  return [...teams].sort((a, b) => (winsByTeam.get(b.id) ?? 0) - (winsByTeam.get(a.id) ?? 0)).map((team) => team.id);
}


function RoyalGameHistory({ games, teamsById }: { games: MatchGame[]; teamsById: Map<string, MatchTeam> }) {
  const finished = [...games].filter((game) => game.status === "finished").sort((a, b) => a.seq - b.seq);
  if (finished.length === 0) {
    return <p className="text-sm text-(--muted)">Todavia no hay juegos cerrados esta noche.</p>;
  }
  return (
    <div className="space-y-2">
      {finished.map((game) => {
        const home = teamsById.get(game.homeTeamId);
        const away = teamsById.get(game.awayTeamId);
        const winner = teamsById.get(game.winnerTeamId ?? "");
        const durationMs = game.endedAt ? new Date(game.endedAt).getTime() - new Date(game.startedAt).getTime() : 0;
        return (
          <div key={game.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/10 bg-black/10 px-3 py-2 text-sm">
            <span className="font-bold text-white">
              #{game.seq} {home?.name ?? "?"} {game.scoreHome} - {game.scoreAway} {away?.name ?? "?"}
            </span>
            <span className="text-xs font-bold uppercase text-(--muted)">
              gana {winner?.name ?? "?"} · {game.endReason === "goal_diff" ? "dif. de gol" : "tiempo"} · {formatElapsed(durationMs)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function RoyalNightPanel({
  matchId,
  teams,
  games,
  rows,
  players,
  standings,
  isAdmin,
  commit,
  data,
}: {
  matchId: string;
  teams: MatchTeam[];
  games: MatchGame[];
  rows: MatchPlayer[];
  players: Player[];
  standings: Map<string, PlayerStanding>;
  isAdmin: boolean;
  commit: (data: SifupData) => void;
  data: SifupData;
}) {
  const [error, setError] = useState("");
  const [finalRanks, setFinalRanks] = useState<Record<string, "" | 1 | 2 | 3>>(() => {
    if (teams.length !== 3) return {};
    const suggested = suggestFinalOrder(teams, games);
    return { [suggested[0]]: 1, [suggested[1]]: 2, [suggested[2]]: 3 };
  });
  const teamsById = useMemo(() => new Map(teams.map((team) => [team.id, team])), [teams]);
  const inProgress = games.find((game) => game.status === "in_progress");
  const closed = teams.length === 3 && teams.every((team) => team.finalRank);

  function startGame(homeTeamId: string, awayTeamId: string, waitingTeamId?: string) {
    const now = new Date().toISOString();
    const game: MatchGame = {
      id: newId("game"),
      matchId,
      seq: games.length + 1,
      homeTeamId,
      awayTeamId,
      waitingTeamId,
      scoreHome: 0,
      scoreAway: 0,
      status: "in_progress",
      startedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    commit({ ...data, matchGames: [...data.matchGames, game] });
    startMatchGameAction(matchId, game).catch((err) => setError(err instanceof Error ? err.message : "No se pudo iniciar el juego."));
  }

  function updateScore(gameId: string, scoreHome: number, scoreAway: number) {
    const nextGames = data.matchGames.map((game) => (game.id === gameId ? { ...game, scoreHome, scoreAway } : game));
    commit({ ...data, matchGames: nextGames });
    updateMatchGameScoreAction(matchId, gameId, scoreHome, scoreAway).catch((err) => setError(err instanceof Error ? err.message : "No se pudo actualizar el marcador."));
  }

  function finishGame(game: MatchGame, winnerTeamId: string) {
    const now = new Date().toISOString();
    const endReason = suggestEndReason(game);
    const loserTeamId = winnerTeamId === game.homeTeamId ? game.awayTeamId : game.homeTeamId;
    const nextGames = data.matchGames.map((item) => (item.id === game.id ? { ...item, status: "finished" as const, endedAt: now, endReason, winnerTeamId, updatedAt: now } : item));
    commit({ ...data, matchGames: nextGames });
    finishMatchGameAction(matchId, game.id, { scoreHome: game.scoreHome, scoreAway: game.scoreAway, endReason, winnerTeamId, endedAt: now })
      .then(() => {
        const waitingTeamId = game.waitingTeamId;
        if (waitingTeamId) startGame(winnerTeamId, waitingTeamId, loserTeamId);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo cerrar el juego."));
  }

  function reopenNight() {
    if (!confirm("¿Eliminar el resultado de la noche? Los puntos otorgados a los 3 equipos se quitan del ranking historico.")) return;
    const now = new Date().toISOString();
    const nextTeams = data.matchTeams.map((team) => (team.matchId === matchId ? { ...team, finalRank: undefined, updatedAt: now } : team));
    commit({ ...data, matchTeams: nextTeams });
    setFinalRanks({});
    clearMatchFinalStandingAction(matchId)
      .then(() => setError(""))
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo eliminar el resultado."));
  }

  function closeNight() {
    const ranks = Object.entries(finalRanks).filter(([, rank]) => rank !== "") as [string, 1 | 2 | 3][];
    const values = ranks.map(([, rank]) => rank);
    if (ranks.length !== 3 || new Set(values).size !== 3) {
      setError("Asigna 1°, 2° y 3° lugar sin repetir equipo.");
      return;
    }
    const now = new Date().toISOString();
    const nextTeams = data.matchTeams.map((team) => {
      const rank = ranks.find(([teamId]) => teamId === team.id)?.[1];
      return rank ? { ...team, finalRank: rank, updatedAt: now } : team;
    });
    commit({ ...data, matchTeams: nextTeams });
    setMatchFinalStandingAction(matchId, ranks.map(([teamId, finalRank]) => ({ teamId, finalRank })))
      .then(() => setError(""))
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo cerrar la noche."));
  }

  return (
    <Card className="mt-4 space-y-4">
      <div>
        <p className="text-xs font-black uppercase tracking-wide text-(--muted)">Rey de la Cancha</p>
        <h2 className="mt-1 text-xl font-black text-white">Equipos</h2>
      </div>
      <RoyalTeamRoster teams={teams} rows={rows} players={playersForLineup(rows, players, standings, 3)} standings={standings} isAdmin={false} onRenameTeam={() => {}} onAssignTeam={() => {}} />

      {error ? <p className="rounded-md bg-(--gold)/15 px-3 py-2 text-sm font-bold text-(--gold)">{error}</p> : null}

      {closed ? null : isAdmin && inProgress ? (
        <div className="space-y-3 rounded-md border border-(--green)/40 bg-(--green)/10 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-black uppercase text-white">Juego #{inProgress.seq} en curso</p>
            <LiveTimer startedAt={inProgress.startedAt} />
          </div>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div className="text-center">
              <p className="text-xs font-black uppercase text-(--muted)">{teamsById.get(inProgress.homeTeamId)?.name}</p>
              <div className="mt-1 flex items-center justify-center gap-2">
                <Button variant="secondary" onClick={() => updateScore(inProgress.id, Math.max(0, inProgress.scoreHome - 1), inProgress.scoreAway)}>-</Button>
                <span className="w-8 text-center text-2xl font-black text-white">{inProgress.scoreHome}</span>
                <Button variant="secondary" onClick={() => updateScore(inProgress.id, inProgress.scoreHome + 1, inProgress.scoreAway)}>+</Button>
              </div>
            </div>
            <span className="text-sm font-black text-(--muted)">VS</span>
            <div className="text-center">
              <p className="text-xs font-black uppercase text-(--muted)">{teamsById.get(inProgress.awayTeamId)?.name}</p>
              <div className="mt-1 flex items-center justify-center gap-2">
                <Button variant="secondary" onClick={() => updateScore(inProgress.id, inProgress.scoreHome, Math.max(0, inProgress.scoreAway - 1))}>-</Button>
                <span className="w-8 text-center text-2xl font-black text-white">{inProgress.scoreAway}</span>
                <Button variant="secondary" onClick={() => updateScore(inProgress.id, inProgress.scoreHome, inProgress.scoreAway + 1)}>+</Button>
              </div>
            </div>
          </div>
          <div className="flex justify-center gap-2">
            {([inProgress.homeTeamId, inProgress.awayTeamId] as const).map((teamId) => (
              <Button
                key={teamId}
                onClick={() => finishGame(inProgress, teamId)}
              >
                <Trophy size={16} />
                Gana {teamsById.get(teamId)?.name}
              </Button>
            ))}
          </div>
          <GameWinnerHint game={inProgress} teamsById={teamsById} />
        </div>
      ) : isAdmin && teams.length === 3 ? (
        <div className="space-y-2 rounded-md border border-(--border) bg-white/[0.04] p-4">
          <p className="text-sm font-black uppercase text-white">Iniciar juego</p>
          <div className="flex flex-wrap gap-2">
            {teams.map((waiting) => {
              const [home, away] = teams.filter((team) => team.id !== waiting.id);
              return (
                <Button key={waiting.id} variant="secondary" onClick={() => startGame(home.id, away.id, waiting.id)}>
                  {home.name} vs {away.name} · espera {waiting.name}
                </Button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div>
        <p className="mb-2 text-xs font-black uppercase tracking-wide text-(--muted)">Historial de juegos</p>
        <RoyalGameHistory games={games} teamsById={teamsById} />
      </div>

      {closed ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-(--green)/40 bg-(--green)/10 p-4">
          <div>
            <p className="text-sm font-black uppercase text-white">Noche cerrada</p>
            <p className="mt-1 text-xs text-(--muted)">Los puntos ya se sumaron al ranking historico.</p>
          </div>
          {isAdmin ? (
            <Button variant="secondary" onClick={reopenNight}>
              <X size={16} />
              Eliminar resultado
            </Button>
          ) : null}
        </div>
      ) : isAdmin && !inProgress && teams.length === 3 ? (
        <div className="space-y-2 rounded-md border border-(--border) bg-white/[0.04] p-4">
          <p className="text-sm font-black uppercase text-white">Cerrar la noche</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {teams.map((team) => (
              <label key={team.id} className="space-y-1 text-xs font-bold text-(--muted)">
                <span>{team.name}</span>
                <select
                  value={finalRanks[team.id] ?? ""}
                  onChange={(event) => setFinalRanks((current) => ({ ...current, [team.id]: event.target.value ? (Number(event.target.value) as 1 | 2 | 3) : "" }))}
                  className="h-9 w-full rounded-md border border-(--border) bg-(--panel-strong) px-2 text-sm text-white outline-none"
                >
                  <option value="">Sin definir</option>
                  <option value={1}>1° · Campeon</option>
                  <option value={2}>2° lugar</option>
                  <option value={3}>3° lugar</option>
                </select>
              </label>
            ))}
          </div>
          <Button onClick={closeNight}><Trophy size={16} />Cerrar noche y otorgar puntos</Button>
        </div>
      ) : null}
    </Card>
  );
}

export function CloseRosterDialog({ proposal, pending, error, onConfirm, onCancel, returnFocusRef }: {
  proposal: RosterCloseProposal;
  pending: boolean;
  error: string;
  onConfirm: (choice: RosterCloseChoice) => void;
  onCancel: () => void;
  returnFocusRef: React.RefObject<HTMLDivElement | null>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousFocus = document.activeElement;
    const fallbackFocus = returnFocusRef.current;
    dialog.showModal();
    headingRef.current?.focus();
    return () => {
      dialog.close();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected && !previousFocus.matches(":disabled")) previousFocus.focus();
      else fallbackFocus?.focus();
    };
  }, [returnFocusRef]);
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={`${titleId}-description`}
      aria-busy={pending}
      onCancel={(event) => { event.preventDefault(); if (!pending) onCancel(); }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border border-(--border) bg-(--bg-deep) p-5 text-white shadow-xl backdrop:bg-black/70"
    >
      <h2 id={titleId} ref={headingRef} tabIndex={-1} className="text-xl font-black">¿Incluir jugadores de En espera?</h2>
      <p id={`${titleId}-description`} className="mt-3 text-sm text-(--muted)">
        Hay {proposal.confirmedCount} de {proposal.squadTarget} jugadores confirmados y {proposal.vacancies} cupos libres.
        Se incluirían {proposal.selected.length} personas, en este orden:
      </p>
      <ol className="my-3 list-inside list-decimal space-y-1 break-words text-sm">
        {proposal.selected.map((row) => <li key={row.id}>{row.name}</li>)}
      </ol>
      <p className="text-sm">Al incluir, quedarían {proposal.remainingVacancies} cupos libres y {proposal.waitingCount - proposal.selected.length} personas en espera.</p>
      <p className="mt-2 text-sm text-(--muted)">Cerrar sin incluir deja {proposal.vacancies} cupos libres y {proposal.waitingCount} personas en espera.</p>
      {error ? <p role="alert" className="mt-3 text-sm text-(--gold)">{error}</p> : null}
      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button onClick={() => onConfirm("include")} disabled={pending}>Incluir y cerrar lista</Button>
        <Button variant="secondary" onClick={() => onConfirm("exclude")} disabled={pending}>Cerrar sin incluir</Button>
        <Button variant="secondary" onClick={onCancel} disabled={pending}>Cancelar</Button>
      </div>
      {pending ? <p role="status" className="mt-3 text-sm text-(--muted)">Cerrando lista…</p> : null}
    </dialog>
  );
}

export function MatchDetailPage({ id, initialData }: { id: string } & InitialDataProps) {
  const canPlayers = usePermission("players");
  const isAdmin = usePermission("matches");
  const { data, commit } = useSifupData(initialData);
  const [isPending, startTransition] = useTransition();
  const match = data.matches.find((item) => item.id === id);
  const result = data.results.find((item) => item.matchId === id);
  const [rows, setRows] = useState(() => data.matchPlayers.filter((row) => row.matchId === id));
  const [winner, setWinner] = useState<MatchResult["winner"]>(result?.winner ?? "draw");
  const [resultNotes, setResultNotes] = useState(result?.notes ?? "");
  const [editingMatch, setEditingMatch] = useState<Pick<Match, "date" | "time" | "location" | "matchFormat" | "squadTarget"> | null>(null);
  const [error, setError] = useState("");
  const [positionDraft, setPositionDraft] = useState<Player | null>(null);
  const [positionError, setPositionError] = useState("");
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [showAddPlayer, setShowAddPlayer] = useState(false);
  const [associatingRowId, setAssociatingRowId] = useState<string | null>(null);
  const [showResultModal, setShowResultModal] = useState(false);
  const [closeProposal, setCloseProposal] = useState<RosterCloseProposal | null>(null);
  const [closeSummary, setCloseSummary] = useState("");
  const [closeNeedsReload, setCloseNeedsReload] = useState(false);
  const closeNeedsReloadRef = useRef(false);
  const closingRosterRef = useRef(false);
  const closeReturnFocusRef = useRef<HTMLDivElement>(null);
  const closeRouter = useRouter();
  const standings = useMemo(() => buildStandingsMap(data, match), [data, match]);

  const [prevRowsKey, setPrevRowsKey] = useState({ initialData, id });
  if (prevRowsKey.initialData !== initialData || prevRowsKey.id !== id) {
    setPrevRowsKey({ initialData, id });
    setRows(initialData.matchPlayers.filter((row) => row.matchId === id));
  }

  if (!match) return <PageTitle title="Partido no encontrado" description="No existe en la base de datos." />;
  const currentMatch = match;
  const isRoyal = currentMatch.matchFormat === "rey_de_la_cancha";
  const squadTarget = squadTargetFor(currentMatch);
  const { previous, next } = adjacentMatches(data.matches, currentMatch.id);
  const matchTeams = data.matchTeams.filter((team) => team.matchId === currentMatch.id).sort((a, b) => a.seq - b.seq);
  const matchGames = data.matchGames.filter((game) => game.matchId === currentMatch.id);

  const withPriority = (items: MatchPlayer[]) => prioritizedRows(items, data.players, currentMatch.monthKey, data.monthlyPayments);
  const activeRoster = ["open", "confirmed", "roster_locked"].includes(currentMatch.status);
  const editable = isAdmin && activeRoster && currentMatch.status !== "roster_locked" && !closeNeedsReload;

  function persistRows(nextRows: MatchPlayer[], base = data) {
    if (skipsOfficial(rows, withPriority(nextRows))) {
      setError("Hay oficiales en espera. Confírmalos antes de incorporar galletas.");
      return;
    }
    setRows(nextRows);
    commit(replaceMatchPlayers(base, currentMatch.id, nextRows));
    startTransition(async () => {
      try {
        await saveMatchDetailAction(currentMatch.id, nextRows);
        setError("");
      } catch (err) {
        setRows(rows);
        commit(base);
        setError(err instanceof Error ? err.message : "No se pudo actualizar el partido.");
      }
    });
  }

  function updateRow(index: number, patch: Partial<MatchPlayer>) {
    const nextRows = rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch, updatedAt: new Date().toISOString() } : row));
    persistRows(nextRows);
  }

  function removeRow(rowId: string) {
    const nextRows = rows.filter((row) => row.id !== rowId);
    persistRows(nextRows);
  }

  function applyAttendanceToRow(row: MatchPlayer, status: AttendanceStatus, monthly: boolean, nextOrder: number, now: string): MatchPlayer {
    const isOut = status === "out";
    return {
      ...row,
      attendanceStatus: status,
      team: status === "confirmed" ? row.team : "none",
      teamId: status === "confirmed" ? row.teamId : undefined,
      paymentStatus: isOut || monthly ? "paid" : row.paymentStatus,
      amountDue: isOut || monthly ? 0 : (row.amountDue || PER_MATCH_AMOUNT),
      whatsappOrder: isOut || status === "maybe" ? 0 : (row.whatsappOrder || nextOrder),
      updatedAt: now,
    };
  }

  function setAttendanceStatus(rowId: string, status: AttendanceStatus) {
    const current = rows.find((row) => row.id === rowId);
    if (!current) return;
    const now = new Date().toISOString();
    const monthly = isMonthlyMatchRow(current, data.players, currentMatch.monthKey, data.monthlyPayments);
    const nextOrder = Math.max(0, ...rows.map((r) => r.whatsappOrder || 0)) + 1;
    persistRows(rows.map((row) => (row.id === rowId ? applyAttendanceToRow(row, status, monthly, nextOrder, now) : row)));
  }

  function buildMatchPlayerRow(player: Player): MatchPlayer {
    const now = new Date().toISOString();
    const monthly = isPlayerMonthlyForMonth(player.id, currentMatch.monthKey, data.players, data.monthlyPayments);
    return {
      id: newId("mp"),
      matchId: currentMatch.id,
      playerId: player.id,
      name: player.name,
      phone: player.phone,
      attendanceStatus: !monthly && rosterWaitlistRows(withPriority(rows)).some(row => row.rosterPriority) ? "waitlist" : "confirmed",
      paymentStatus: monthly ? "paid" : "unpaid",
      amountDue: monthly ? 0 : PER_MATCH_AMOUNT,
      amountPaid: 0,
      note: monthly ? "mensualidad" : "",
      team: "none",
      whatsappOrder: Math.max(0, ...rows.map((row) => row.whatsappOrder || 0)) + 1,
      createdAt: now,
      updatedAt: now,
    };
  }

  function quickSetAttendanceStatus(player: Player, status: AttendanceStatus) {
    const existing = rows.find((r) => matchRowBelongsToPlayer(r, player, data.players));
    const now = new Date().toISOString();
    const monthly = isPlayerMonthlyForMonth(player.id, currentMatch.monthKey, data.players, data.monthlyPayments);
    const nextOrder = Math.max(0, ...rows.map((r) => r.whatsappOrder || 0)) + 1;
    const nextRows = existing
      ? rows.map((row) => (row.id === existing.id ? applyAttendanceToRow(row, status, monthly, nextOrder, now) : row))
      : [...rows, applyAttendanceToRow(buildMatchPlayerRow(player), status, monthly, nextOrder, now)];
    persistRows(nextRows);
  }

  function addExistingPlayer(player: Player) {
    persistRows([...rows, buildMatchPlayerRow(player)]);
    setShowAddPlayer(false);
  }

  function createAndAddPlayer(name: string, phone: string) {
    if (!name.trim()) return;
    const now = new Date().toISOString();
    const player: Player = { id: newPlayerId(name.trim(), data.players.map((item) => item.id)), name: name.trim(), nickname: name.trim().split(" ")[0], phone: phone.trim(), paymentPlan: "perMatch", skillLevel: 3, active: true, shortName: name.trim().slice(0, 3).toUpperCase(), isGoalkeeper: name.toLowerCase().includes("arquero"), createdAt: now, updatedAt: now };
    savePlayerAction(player)
      .then(() => {
        persistRows([...rows, buildMatchPlayerRow(player)], upsertPlayer(data, player));
        setShowAddPlayer(false);
        setError("");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo crear el jugador."));
  }

  function associatePlayer(player: Player) {
    const row = rows.find((item) => item.id === associatingRowId);
    if (!row) return;
    const updatedPlayer = addPlayerAlias(player, row.name);
    const nextRows = rows.map((item) => item.id === row.id ? { ...item, playerId: player.id, name: player.name, updatedAt: new Date().toISOString() } : item);
    Promise.all([savePlayerAction(updatedPlayer), saveMatchDetailAction(currentMatch.id, nextRows)])
      .then(() => {
        commit(replaceMatchPlayers(upsertPlayer(data, updatedPlayer), currentMatch.id, nextRows));
        setRows(nextRows);
        setAssociatingRowId(null);
        setError("");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo asociar el jugador."));
  }

  function openDetails(rowId?: string, player?: Player) {
    if (rowId) {
      const idx = rows.findIndex((r) => r.id === rowId);
      if (idx !== -1) {
        setEditingIndex(idx);
        return;
      }
    }
    if (player) {
      const existing = rows.find((r) => matchRowBelongsToPlayer(r, player, data.players));
      if (existing) {
        setEditingIndex(rows.indexOf(existing));
        return;
      }
      const newRow: MatchPlayer = { ...buildMatchPlayerRow(player), attendanceStatus: "maybe" };
      const nextRows = [...rows, newRow];
      setRows(nextRows);
      persistRows(nextRows);
      setEditingIndex(nextRows.length - 1);
    }
  }

  function handleRosterCloseResult(response: RosterCloseResult) {
    if (response.status === "changed") {
      setCloseProposal(response.proposal);
      setError("La lista cambió. No se guardó el cierre. Revisa la propuesta actualizada y vuelve a confirmar.");
      return;
    }
    setCloseProposal(null);
    if (response.status === "reload") {
      setError(response.message);
      closeRouter.refresh();
      return;
    }
    const applyUpdate = (row: MatchPlayer) => {
      const update = response.playerUpdates.find((item) => item.id === row.id);
      return update ? { ...row, ...update } : row;
    };
    setRows((previousRows) => previousRows.map(applyUpdate));
    commit((previousData) => ({
      ...previousData,
      matches: previousData.matches.map((item) => item.id === currentMatch.id ? { ...item, status: "roster_locked", updatedAt: response.updatedAt } : item),
      matchPlayers: previousData.matchPlayers.map(applyUpdate),
    }));
    const promoted = response.playerUpdates.length;
    setCloseSummary(`Lista cerrada con ${response.proposal.confirmedCount + promoted}/${response.proposal.squadTarget} jugadores. ${promoted ? `Se incluyeron ${response.proposal.selected.map((row) => row.name).join(", ")}. ` : ""}Quedan ${response.proposal.vacancies - promoted} cupos libres.`);
    setError("");
    closeRouter.refresh();
  }

  async function persistRosterClose(proposal: RosterCloseProposal, choice: RosterCloseChoice) {
    let response: RosterCloseResult;
    try {
      response = await closeMatchRosterAction(currentMatch.id, proposal.snapshot, choice);
    } catch {
      closeNeedsReloadRef.current = true;
      setCloseNeedsReload(true);
      setCloseProposal(null);
      setCloseSummary("");
      setError("");
      return;
    }
    handleRosterCloseResult(response);
  }

  function submitRosterClose(proposal: RosterCloseProposal, choice: RosterCloseChoice) {
    if (closeNeedsReloadRef.current || closingRosterRef.current || isPending) return;
    closingRosterRef.current = true;
    setError("");
    setCloseSummary("");
    startTransition(async () => {
      try {
        await persistRosterClose(proposal, choice);
      } finally {
        closingRosterRef.current = false;
      }
    });
  }

  function lockRoster() {
    if (closeNeedsReloadRef.current || closingRosterRef.current || isPending) return;
    const confirmed = sortRowsMonthlyFirst(rows.filter((r) => r.attendanceStatus === "confirmed"), data.players, currentMatch.monthKey, data.monthlyPayments);
    if (currentMatch.status !== "roster_locked" && confirmed.length <= squadTarget) {
      const proposal = rosterCloseProposal(currentMatch, withPriority(rows));
      setCloseSummary("");
      setError("");
      if (proposal.selected.length > 0) setCloseProposal(proposal);
      else submitRosterClose(proposal, "exclude");
      return;
    }
    const overflow = confirmed.slice(squadTarget);
    const overflowIds = new Set(overflow.map((r) => r.id));

    const nextRows = overflowIds.size > 0
      ? rows.map((r) => {
          if (overflowIds.has(r.id)) {
            return {
              ...r,
              attendanceStatus: "banca" as AttendanceStatus,
              team: "none" as Team,
              updatedAt: new Date().toISOString(),
            };
          }
          return r;
        })
      : rows;

    closingRosterRef.current = true;
    setCloseSummary("");
    startTransition(async () => {
      try {
        if (overflowIds.size > 0) {
          await saveMatchDetailAction(currentMatch.id, nextRows);
          setRows(nextRows);
          commit(replaceMatchPlayers(data, currentMatch.id, nextRows));
        }
        if (currentMatch.status !== "roster_locked") {
          await persistRosterClose(rosterCloseProposal(currentMatch, withPriority(nextRows)), "exclude");
          return;
        }
        await updateMatchAction({ matchId: currentMatch.id, status: "roster_locked" });
        const updatedMatch: Match = {
          ...currentMatch,
          status: "roster_locked",
          updatedAt: new Date().toISOString(),
        };
        let nextData = upsertMatch(data, updatedMatch);
        if (overflowIds.size > 0) {
          nextData = replaceMatchPlayers(nextData, currentMatch.id, nextRows);
          setRows(nextRows);
        }
        commit(nextData);
        setError("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo cerrar la lista.");
      } finally {
        closingRosterRef.current = false;
      }
    });
  }

  function reopenRoster() {
    if (!confirm("¿Reabrir la lista? Los jugadores confirmados podran volver a modificar su asistencia.")) return;
    setCloseSummary("");
    startTransition(async () => {
      try {
        await updateMatchAction({ matchId: currentMatch.id, status: "confirmed" });
        const updatedMatch: Match = {
          ...currentMatch,
          status: "confirmed",
          updatedAt: new Date().toISOString(),
        };
        commit(upsertMatch(data, updatedMatch));
        setError("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo reabrir la lista.");
      }
    });
  }

  function save() {
    startTransition(async () => {
      try {
        await saveMatchDetailAction(currentMatch.id, rows);
        commit(replaceMatchPlayers(data, currentMatch.id, rows));
        setError("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar el partido.");
      }
    });
  }

  function saveResult() {
    const nextResult: MatchResult = {
      id: result?.id ?? newId("result"),
      matchId: currentMatch.id,
      scoreA: winner === "A" ? 1 : 0,
      scoreB: winner === "B" ? 1 : 0,
      winner,
      notes: resultNotes,
    };
    startTransition(async () => {
      try {
        await saveMatchDetailAction(currentMatch.id, rows, nextResult);
        const nextData = replaceMatchPlayers(data, currentMatch.id, rows);
        commit(upsertResult(nextData, nextResult));
        setShowResultModal(false);
        setError("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar el resultado.");
      }
    });
  }

  function saveMatchInfo() {
    if (!editingMatch) return;
    const nextMatch: Match = {
      ...currentMatch,
      ...editingMatch,
      weekLabel: weekLabel(editingMatch.date),
      monthKey: monthKey(editingMatch.date),
      updatedAt: new Date().toISOString(),
    };
    const switchingToRoyal = editingMatch.matchFormat === "rey_de_la_cancha" && matchTeams.length === 0;
    const now = nextMatch.updatedAt;
    const newTeams: MatchTeam[] = switchingToRoyal
      ? [0, 1, 2].map((index) => ({
          id: newId("team"),
          matchId: currentMatch.id,
          name: `Equipo ${index + 1}`,
          color: MATCH_TEAM_DEFAULT_COLORS[index],
          seq: index + 1,
          createdAt: now,
          updatedAt: now,
        }))
      : [];
    const proposed = switchingToRoyal
      ? applyBalancedRoyalTeams(rows, data.players, standings, newTeams.map((team) => team.id) as [string, string, string])
      : rows;
    startTransition(async () => {
      try {
        const nextRows = await saveMatchAction(nextMatch, proposed, switchingToRoyal ? newTeams : undefined, switchingToRoyal) ?? proposed;
        commit({
          ...replaceMatchPlayers(upsertMatch(data, nextMatch), currentMatch.id, nextRows),
          matchTeams: switchingToRoyal ? [...data.matchTeams, ...newTeams] : data.matchTeams,
        });
        if (switchingToRoyal) setRows(nextRows);
        setEditingMatch(null);
        setError("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo actualizar el partido.");
      }
    });
  }

  return (
    <>
      <MatchHero
        match={currentMatch}
        rows={rows}
        result={result}
        matchTeams={matchTeams}
        players={data.players}
        standings={standings}
        isAdmin={isAdmin}
        onSave={save}
        onEdit={() => setEditingMatch({ date: currentMatch.date, time: currentMatch.time, location: currentMatch.location, matchFormat: currentMatch.matchFormat, squadTarget: squadTargetFor(currentMatch) })}
        isPending={isPending}
        previous={previous}
        next={next}
      />
      {currentMatch.notes && ["open", "suspended"].includes(currentMatch.status) ? <p className="mb-4 break-words rounded-xl border border-amber-200/30 bg-amber-200/10 px-4 py-3 text-sm text-amber-100">{currentMatch.notes}</p> : null}
      {!isAdmin ? <AdminOnlyNotice label="Vista publica: equipos y resultado son solo lectura." /> : null}
      {error ? <p className="mb-4 rounded-md bg-(--gold)/15 px-3 py-2 text-sm font-bold text-(--gold)">{error}</p> : null}

      {(isRoyal ? canPlayers : isAdmin || canPlayers) ? (
        <details className="mb-4 rounded-lg border border-(--border) p-3">
          <summary className="cursor-pointer font-bold text-white">{isRoyal ? "Posiciones y hándicap" : "Posiciones, hándicap y duelos"}</summary>
          {canPlayers ? (
            <div className="my-3 flex flex-wrap gap-2">
              {rows.filter(row => row.attendanceStatus === "confirmed")
                .sort((a, b) => comparePositions(playerForMatchRow(a, data.players), playerForMatchRow(b, data.players), standings))
                .map(row => {
                  const player = playerForMatchRow(row, data.players);
                  if (!player) return <span key={row.id} className="p-2 text-xs text-(--muted)">{row.name} · Asociar jugador para editar</span>;
                  return (
                    <button key={row.id} type="button" onClick={() => { setPositionDraft(player); setPositionError(""); }}
                      className="rounded-md border border-(--border) px-3 py-2 text-left text-sm hover:border-(--green)">
                      <Pencil size={12} className="mr-1 inline" />{row.name}
                      <span className="block text-xs text-(--gold)">{roleLabel(player)} · <HandicapStars value={handicapFor(player, standings.get(player.id))} /></span>
                    </button>
                  );
                })}
            </div>
          ) : null}
          {!isRoyal && <NewMatchTeamSuggestion rows={rows} players={data.players} standings={standings} />}
        </details>
      ) : null}
      {positionDraft ? (
        <Modal title={positionDraft.name} onClose={() => setPositionDraft(null)}>
          <PositionFields player={positionDraft} onChange={setPositionDraft} />
          {positionError ? <p role="alert" className="text-(--gold)">{positionError}</p> : null}
          <Button className="mt-3" disabled={isPending || !positionDraft.positionProfile} onClick={() => startTransition(async () => {
            try {
              await savePositionAction(positionDraft.id, positionDraft.positionProfile);
              commit(current => upsertPlayer(current, positionDraft));
              setPositionDraft(null);
            } catch {
              setPositionError("No se pudo guardar la posición. Intenta de nuevo.");
            }
          })}>Guardar en la ficha</Button>
        </Modal>
      ) : null}
      {!isRoyal && hasTeamsAssigned(rows) ? (
        <TeamsMatchupCard match={currentMatch} rows={rows} data={data} standings={standings} />
      ) : null}

      {isRoyal ? (
        <RoyalNightPanel
          matchId={currentMatch.id}
          teams={matchTeams}
          games={matchGames}
          rows={rows}
          players={data.players}
          standings={standings}
          isAdmin={isAdmin}
          commit={commit}
          data={data}
        />
      ) : null}

      {editingMatch ? (
        <Modal title="Editar partido" onClose={() => setEditingMatch(null)}>
          <div className="space-y-4">
            <p className="text-sm text-(--muted)">Edita los datos del partido aquí. Estos cambios se guardan con el botón de este formulario.</p>
            {editingMatch.date !== currentMatch.date || editingMatch.time !== currentMatch.time || editingMatch.location !== currentMatch.location || editingMatch.matchFormat !== currentMatch.matchFormat || editingMatch.squadTarget !== squadTarget ? <p role="status" className="text-sm font-bold text-(--gold)">Cambios del partido sin guardar</p> : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Fecha" type="date" value={editingMatch.date} onChange={(date) => setEditingMatch({ ...editingMatch, date })} />
              <Input label="Hora" type="time" value={editingMatch.time} onChange={(time) => setEditingMatch({ ...editingMatch, time })} />
            </div>
            <Input label="Ubicacion" value={editingMatch.location} onChange={(location) => setEditingMatch({ ...editingMatch, location })} />
            <div className="space-y-1">
              <p className="text-sm font-medium text-(--muted)">Cupo objetivo del plantel</p>
              {editingMatch.matchFormat === "rey_de_la_cancha" ? <p className="text-sm text-white">18 jugadores (Rey de la Cancha)</p> : (
              <div className="inline-flex rounded-md border border-(--border) bg-white/[0.04] p-1 text-sm font-bold">
                {[12, 14].map((target) => (
                  <button key={target} type="button" aria-pressed={editingMatch.squadTarget === target} onClick={() => setEditingMatch({ ...editingMatch, squadTarget: target as 12 | 14 })} className={`rounded px-3 py-1.5 transition ${editingMatch.squadTarget === target ? "bg-(--green) text-black" : "text-(--muted) hover:text-white"}`}>
                    {target} jugadores
                  </button>
                ))}
              </div>
              )}
              <p className="text-xs text-(--muted)">El cupo es el objetivo del plantel; la banca queda acumulada. Puede ser distinto del número de jugadores en cancha indicado por el formato.</p>
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-(--muted)">Formato</p>
              <div className="inline-flex flex-wrap rounded-md border border-(--border) bg-white/[0.04] p-1 text-sm font-bold">
                {([
                  ["7x7", "7x7", 14],
                  ["clasico", "6x6 Clásico", 12],
                  ["rey_de_la_cancha", "Rey de la Cancha (3 eq)", 18],
                ] as const).map(([format, label, defaultTarget]) => (
                  <button
                    key={format}
                    type="button"
                    aria-pressed={editingMatch.matchFormat === format}
                    onClick={() => setEditingMatch({ ...editingMatch, matchFormat: format, squadTarget: editingMatch.matchFormat === format ? editingMatch.squadTarget : defaultTarget })}
                    className={`rounded px-3 py-1.5 transition ${editingMatch.matchFormat === format ? "bg-(--green) text-black" : "text-(--muted) hover:text-white"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-(--muted)">El formato describe los equipos. Al cambiarlo se propone un cupo predeterminado, que puedes ajustar para 6x6 o 7x7.</p>
              {editingMatch.matchFormat === "rey_de_la_cancha" && currentMatch.matchFormat !== "rey_de_la_cancha" ? (
                <p className="text-xs text-(--gold)">Se van a crear 3 equipos nuevos y se va a repartir a los jugadores confirmados por posición y hándicap. Podras renombrar los equipos y mover jugadores despues de guardar.</p>
              ) : null}
              {editingMatch.matchFormat !== "rey_de_la_cancha" && currentMatch.matchFormat === "rey_de_la_cancha" ? (
                <p className="text-xs text-(--gold)">Los equipos y juegos de Rey de la Cancha ya registrados quedan guardados pero dejan de mostrarse; el partido vuelve a usar equipos Rojo/Amarillo.</p>
              ) : null}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditingMatch(null)}>Cancelar</Button>
              <Button onClick={saveMatchInfo} disabled={isPending}><Save size={16} />Guardar cambios</Button>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* Resultado */}
      {!isRoyal && !matchIsUpcoming(currentMatch) ? (
        <div className="mt-4">
          {result ? (
            <Card className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-(--gold)">
                    <Trophy size={16} aria-hidden="true" />
                    <p className="text-xs font-black uppercase tracking-wide">Partido terminado</p>
                  </div>
                  <p className={`mt-1 text-xl font-black ${result.winner === "A" ? "text-(--red)" : result.winner === "B" ? "text-(--gold)" : "text-white"}`}>
                    {result.winner === "draw" ? "Empate" : `Ganó el equipo ${TEAM_NAME[result.winner]}`}
                  </p>
                </div>
                {isAdmin ? (
                  <Button variant="secondary" onClick={() => setShowResultModal(true)}>
                    <Pencil size={16} />
                    Editar
                  </Button>
                ) : null}
              </div>
              {result.winner !== "draw" ? (
                (() => {
                  const winners = rows.filter((row) => row.team === result.winner && row.attendanceStatus === "confirmed");
                  return winners.length > 0 ? (
                    <div className={`rounded-lg border p-3 ${result.winner === "A" ? "border-(--red)/45 bg-(--red)/12" : "border-(--gold)/45 bg-(--gold)/12"}`}>
                      <p className={`mb-2 text-xs font-black uppercase tracking-wide ${result.winner === "A" ? "text-(--red)" : "text-(--gold)"}`}>Jugadores ganadores</p>
                      <div className="flex flex-wrap gap-2">
                        {winners.map((w) => (
                          <span key={w.id} className={`inline-flex items-center rounded-md px-3 py-1.5 text-sm font-black text-(--bg-deep) ${result.winner === "A" ? "bg-(--red)" : "bg-(--gold)"}`}>
                            {w.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null;
                })()
              ) : null}
            </Card>
          ) : (
            <Card className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-black uppercase tracking-wide text-(--muted)">{matchStatusLabel(currentMatch.status)}</p>
                <p className="mt-1 text-xl font-black text-(--gold)">Resultado pendiente</p>
              </div>
              {isAdmin ? (
                <Button onClick={() => setShowResultModal(true)}>
                  <Trophy size={16} />
                  Registrar resultado
                </Button>
              ) : null}
            </Card>
          )}
        </div>
      ) : null}

      <Card className="mt-4 space-y-3">
        <div ref={closeReturnFocusRef} tabIndex={-1} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-wide text-(--muted)">Plantel</p>
            <h2 className="mt-1 text-xl font-black text-white">{activeRoster ? "Convocatoria" : "Plantel y asistencia"}</h2>
            {isAdmin && currentMatch.status === "roster_locked" ? (
              <p className="mt-1 text-xs text-(--muted)">Lista cerrada, edicion de asistencia bloqueada. Usa &quot;Reabrir lista&quot; para volver a modificarla.</p>
            ) : null}
          </div>
          {isAdmin && currentMatch.status !== "played" ? (
            currentMatch.status === "roster_locked" ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-(--green)/30 bg-(--green)/15 px-3 py-1.5 text-xs font-bold text-(--green)">
                  <Check size={14} />
                  Lista cerrada ({rows.filter((row) => row.attendanceStatus === "confirmed").length}/{squadTarget} jugadores)
                </span>
                <Link
                  href={`/matches/${currentMatch.id}/teams`}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-(--border) bg-white/[0.06] px-3 text-sm font-semibold text-white transition hover:bg-white/[0.12]"
                >
                  <Users size={16} />
                  Armar equipos
                </Link>
                <Button variant="secondary" onClick={lockRoster} disabled={isPending || closeNeedsReload} title="Volver a verificar cupo y cerrar lista">
                  Re-cerrar lista
                </Button>
                <Button variant="secondary" onClick={reopenRoster} disabled={isPending} title="Reabrir lista para volver a editar asistencia">
                  <RotateCcw size={16} />
                  Reabrir lista
                </Button>
              </div>
            ) : (
              <Button onClick={lockRoster} disabled={isPending || closeNeedsReload}>
                <Shield size={16} />
                Cerrar lista
              </Button>
            )
          ) : null}
        </div>
        {closeNeedsReload ? (
          <div role="alert" className="space-y-3 rounded-md bg-(--gold)/15 px-3 py-3 text-sm font-bold text-(--gold)">
            <p>No pudimos confirmar el resultado del cierre. Recarga la pagina para comprobar si la lista quedo cerrada antes de volver a intentar.</p>
            <Button variant="secondary" onClick={() => window.location.reload()}>Recargar partido</Button>
          </div>
        ) : null}
        {activeRoster && <CallUp match={currentMatch} rows={withPriority(rows)} pending={isPending}
          showTypes={Boolean(data.clubFinance.id)} change={editable ? setAttendanceStatus : undefined}
          add={editable ? () => setShowAddPlayer(true) : undefined} />}
        <details open={!activeRoster}>
          <summary className="cursor-pointer py-3 text-sm font-semibold text-(--muted)">Buscar jugadores y ver asistencia detallada</summary>
          <UnifiedMatchRoster
            rows={rows}
            players={data.players}
            allMatchPlayers={data.matchPlayers}
            standings={standings}
            match={currentMatch}
            monthlyPayments={data.monthlyPayments}
            canViewFinances={Boolean(data.clubFinance.id)}
            isAdmin={isAdmin}
            {...(isAdmin ? {
              onOpenDetails: openDetails,
              onRemove: removeRow,
              onAddPlayer: () => setShowAddPlayer(true),
              onAssociate: canPlayers ? setAssociatingRowId : undefined,
              onQuickSetAttendanceStatus: quickSetAttendanceStatus,
              onSetAttendanceStatus: setAttendanceStatus,
            } : {})}
          />
        </details>
      </Card>

      {data.clubFinance.id ? <MatchPaymentsSection rows={rows} match={currentMatch} /> : null}

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <CopyBlock title="Resumen de equipos" text={isRoyal ? royalTeamsMessage(currentMatch, matchTeams, rows, data.players) : teamsMessage(currentMatch, rows, data.players, data.monthlyPayments)} />
        <CopyBlock title="Resumen del partido" text={matchSummaryMessage(currentMatch, rows, data.players, data.monthlyPayments)} />
      </div>

      {editingIndex !== null ? (
        <PlayerDetailModal
          row={rows[editingIndex]}
          onClose={() => setEditingIndex(null)}
          onSave={(patch) => {
            updateRow(editingIndex, patch);
            setEditingIndex(null);
          }}
          onAssociate={canPlayers ? () => {
            const rowId = rows[editingIndex].id;
            setEditingIndex(null);
            setAssociatingRowId(rowId);
          } : undefined}
        />
      ) : null}

      {showAddPlayer ? (
        <AddPlayerModal
          standings={standings}
          candidates={data.players.filter((player) => player.active && !rows.some((row) => row.playerId === player.id))}
          onClose={() => setShowAddPlayer(false)}
          onAddExisting={addExistingPlayer}
          onCreateAndAdd={canPlayers ? createAndAddPlayer : undefined}
        />
      ) : null}
      {associatingRowId ? (
        <AssociatePlayerModal
          row={rows.find((item) => item.id === associatingRowId)}
          candidates={data.players}
          matchPlayers={data.matchPlayers}
          onClose={() => setAssociatingRowId(null)}
          onAssociate={associatePlayer}
        />
      ) : null}

      {closeSummary && currentMatch.status === "roster_locked" ? <p role="status" className="mt-4 rounded-md bg-(--green)/15 px-3 py-2 text-sm text-(--green)">{closeSummary}</p> : null}
      {closeProposal ? (
        <CloseRosterDialog
          proposal={closeProposal}
          pending={isPending}
          error={error}
          returnFocusRef={closeReturnFocusRef}
          onConfirm={(choice) => submitRosterClose(closeProposal, choice)}
          onCancel={() => { if (!closingRosterRef.current) { setCloseProposal(null); setError(""); } }}
        />
      ) : null}
      {showResultModal ? (
        <ResultModal
          winner={winner}
          onWinnerChange={setWinner}
          notes={resultNotes}
          onNotesChange={setResultNotes}
          onSave={saveResult}
          onClose={() => setShowResultModal(false)}
          isPending={isPending}
        />
      ) : null}
    </>
  );
}

function ResultModal({
  winner,
  onWinnerChange,
  notes,
  onNotesChange,
  onSave,
  onClose,
  isPending,
}: {
  winner: MatchResult["winner"];
  onWinnerChange: (w: MatchResult["winner"]) => void;
  notes: string;
  onNotesChange: (n: string) => void;
  onSave: () => void;
  onClose: () => void;
  isPending: boolean;
}) {
  return (
    <Modal title="Resultado final" onClose={onClose}>
      <div className="space-y-4 pb-2">
        <p className="text-sm text-(--muted)">Elige el equipo ganador o empate. No se registran goles.</p>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onWinnerChange("A")}
            className={`flex flex-col items-center gap-1 rounded-xl border p-4 transition active:scale-95 ${winner === "A" ? "border-(--red) bg-(--red)/25" : "border-(--red)/40 bg-(--red)/10 hover:bg-(--red)/20"}`}
          >
            <span className="text-xs font-black uppercase tracking-wide text-(--red)">Rojo</span>
            <span className={`mt-1 text-sm font-black ${winner === "A" ? "text-(--red)" : "text-white"}`}>Gana</span>
          </button>
          <button
            type="button"
            onClick={() => onWinnerChange("draw")}
            className={`flex flex-col items-center gap-1 rounded-xl border p-4 transition active:scale-95 ${winner === "draw" ? "border-white bg-white/15" : "border-white/20 bg-white/[0.05] hover:bg-white/[0.10]"}`}
          >
            <span className="text-xs font-black uppercase tracking-wide text-(--muted)">VS</span>
            <span className={`mt-1 text-sm font-black ${winner === "draw" ? "text-white" : "text-(--muted)"}`}>Empate</span>
          </button>
          <button
            type="button"
            onClick={() => onWinnerChange("B")}
            className={`flex flex-col items-center gap-1 rounded-xl border p-4 transition active:scale-95 ${winner === "B" ? "border-(--gold) bg-(--gold)/25" : "border-(--gold)/40 bg-(--gold)/10 hover:bg-(--gold)/20"}`}
          >
            <span className="text-xs font-black uppercase tracking-wide text-(--gold)">Amarillo</span>
            <span className={`mt-1 text-sm font-black ${winner === "B" ? "text-(--gold)" : "text-white"}`}>Gana</span>
          </button>
        </div>
        <textarea
          className="min-h-16 w-full rounded-md border border-(--border) bg-(--panel-strong) p-3 text-sm text-white placeholder:text-(--muted)"
          value={notes}
          onChange={(event) => onNotesChange(event.target.value)}
          placeholder="Notas del resultado (opcional)"
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button onClick={onSave} disabled={isPending}><Save size={16} />Guardar resultado</Button>
        </div>
      </div>
    </Modal>
  );
}
