import { positions, type Position } from "./types";

const COLORS = {
  white: "#ffffff",
  muted: "rgba(255,255,255,0.62)",
  border: "rgba(255,255,255,0.16)",
  red: "#ef4444",
  redSoft: "rgba(239,68,68,0.14)",
  gold: "#facc15",
  goldSoft: "rgba(250,204,21,0.14)",
  green: "#10b981",
  formHollow: "rgba(255,255,255,0.28)",
};

export type FormResult = "win" | "draw" | "loss" | "none";

type TeamImagePlayer = { name: string; position: Position | "Sin definir"; points: number; form: FormResult[] };

export type TeamsImageInput = {
  matchLabel: string;
  location: string;
  teamAName: string;
  teamBName: string;
  teamAPlayers: TeamImagePlayer[];
  teamBPlayers: TeamImagePlayer[];
  pointsA: number;
  pointsB: number;
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let truncated = text;
  while (truncated.length > 1 && ctx.measureText(`${truncated}…`).width > maxWidth) {
    truncated = truncated.slice(0, -1);
  }
  return `${truncated}…`;
}

export function buildTeamsCanvas(input: TeamsImageInput, logo?: HTMLImageElement): HTMLCanvasElement {
  const width = 1200;
  const margin = 40;
  const gap = 20;
  const column = (width - 2 * margin - gap) / 2;
  const listTop = 290;
  const rowHeight = 68;
  const titleHeight = 62;
  const sides = [
    { name: input.teamAName, players: input.teamAPlayers, points: input.pointsA, color: "#ff5553", ink: "#250706" },
    { name: input.teamBName, players: input.teamBPlayers, points: input.pointsB, color: COLORS.gold, ink: "#241c00" },
  ];
  const bands = [...positions, "Sin definir"].map(position => {
    const groups = sides.map(side => side.players.filter(player => player.position === position));
    return { position, groups, count: Math.max(...groups.map(group => group.length)) };
  }).filter(band => band.count);
  const height = listTop + bands.reduce((sum, band) => sum + titleHeight + band.count * rowHeight, 0) + 105;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo generar la imagen.");

  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, "#103b31");
  bg.addColorStop(0.45, "#071c17");
  bg.addColorStop(1, "#04100e");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = "middle";
  const label = (text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign, max = width) => {
    ctx.font = `700 ${size}px "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.fillText(truncateText(ctx, text, max), x, y);
  };

  if (logo) ctx.drawImage(logo, margin, 22, 200, 118);
  else label("SIFUP", margin, 80, 52, "#54e5ac", "left");
  label(input.matchLabel, 275, 60, 45, COLORS.white, "left", width - 315);
  label(input.location, 275, 113, 26, COLORS.muted, "left", width - 315);

  sides.forEach((side, i) => {
    const x = margin + i * (column + gap);
    roundRect(ctx, x, 165, column, 122, 20);
    ctx.fillStyle = side.color;
    ctx.fill();
    label(side.name.toUpperCase(), x + column / 2, 207, 39, side.ink, "center", column - 80);
    label(`${side.players.length} jugadores  ·  ${side.points} pts`, x + column / 2, 254, 25, side.ink, "center");
  });
  ctx.beginPath();
  ctx.arc(width / 2, 226, 39, 0, 2 * Math.PI);
  ctx.fillStyle = "#071c17";
  ctx.fill();
  label("VS", width / 2, 226, 26, COLORS.white, "center");

  const formDot = (x: number, y: number, result: FormResult) => {
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    if (result === "none") {
      ctx.lineWidth = 2;
      ctx.strokeStyle = COLORS.formHollow;
      ctx.stroke();
    } else {
      ctx.fillStyle = result === "win" ? COLORS.green : result === "loss" ? COLORS.red : "#a1b3ad";
      ctx.fill();
    }
  };

  let y = listTop;
  for (const { position, groups, count } of bands) {
    const title = position.toUpperCase();
    label(title, width / 2, y + 33, 24, "#b6e5d6", "center");
    const line = (width - ctx.measureText(title).width) / 2 - margin - 24;
    ctx.fillStyle = COLORS.border;
    ctx.fillRect(margin, y + 32, line, 2);
    ctx.fillRect(width - margin - line, y + 32, line, 2);
    y += titleHeight;
    groups.forEach((group, i) => {
      const x = margin + i * (column + gap);
      const right = x + column;
      if (!group.length) label("—", x + column / 2, y + 32, 28, COLORS.muted, "center");
      group.forEach((player, j) => {
        const top = y + j * rowHeight;
        const middle = top + 32;
        roundRect(ctx, x, top, column, rowHeight - 5, 10);
        ctx.fillStyle = i === 0 ? COLORS.redSoft : COLORS.goldSoft;
        ctx.fill();
        ctx.fillStyle = sides[i].color;
        ctx.fillRect(x, top + 12, 5, 39);
        label(player.name, x + 22, middle, 32, COLORS.white, "left", column - 265);
        label(`${player.points} pts`, right - 144, middle, 23, "#d2ded9", "right");
        player.form.forEach((result, k) => formDot(right - 27 - (player.form.length - 1 - k) * 23, middle, result));
      });
    });
    y += count * rowHeight;
  }
  label("ÚLTIMOS 5", margin, y + 51, 21, COLORS.muted, "left");
  const legend: [FormResult, string][] = [["win", "Ganó"], ["draw", "Empató"], ["loss", "Perdió"], ["none", "No jugó"]];
  legend.forEach(([result, text], i) => {
    const x = 215 + i * 160;
    formDot(x, y + 51, result);
    label(text, x + 19, y + 51, 22, COLORS.muted, "left");
  });
  label("sifup.vercel.app", width - margin, y + 51, 23, "#81c5af", "right");
  return canvas;
}

async function shareOrDownloadBlob(blob: Blob, fileName: string, title: string, text?: string) {
  const file = new File([blob], fileName, { type: blob.type });
  const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean };
  if (nav.canShare && nav.canShare({ files: [file] }) && navigator.share) {
    try {
      await navigator.share({ files: [file], title, ...(text ? { text } : {}) });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }

  downloadBlob(blob, fileName);
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function downloadTeamsChallengeImage(input: TeamsImageInput, fileName: string) {
  const logo = new Image();
  logo.src = "/brand/sifup-logo-preferred.png";
  const canvas = buildTeamsCanvas(input, await logo.decode().then(() => logo, () => undefined));
  const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob) throw new Error("No se pudo generar la imagen.");
  await shareOrDownloadBlob(blob, fileName, "SIFUP - Equipos");
}

export type StandingsImageRow = {
  player: string;
  shortName: string;
  isGoalkeeper: boolean;
  points: number;
  played: number;
  form: FormResult[];
};

export async function buildStandingsImage(rows: StandingsImageRow[]) {
  const rowHeight = 48;
  const headerHeight = 110;
  const footerHeight = 86;
  const canvasWidth = 600;
  const canvasHeight = headerHeight + rows.length * rowHeight + footerHeight;

  const canvas = document.createElement("canvas");
  const scale = Math.min(2, 12000 / canvasHeight);
  canvas.width = Math.ceil(canvasWidth * scale);
  canvas.height = Math.ceil(canvasHeight * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.scale(scale, scale);
  const grad = ctx.createLinearGradient(0, 0, 0, canvasHeight);
  grad.addColorStop(0, "#05110e");
  grad.addColorStop(1, "#0d2720");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  ctx.fillStyle = "#12d69a";
  ctx.font = "900 28px sans-serif";
  if (typeof Image !== "undefined") {
    const logo = new Image();
    logo.src = "/brand/sifup-logo-preferred.png";
    await logo.decode().then(() => ctx.drawImage(logo, 25, 5, 90, 54), () => ctx.fillText("SIFUP", 30, 48));
  } else ctx.fillText("SIFUP", 30, 48);

  ctx.fillStyle = COLORS.white;
  ctx.font = "bold 16px sans-serif";
  ctx.fillText("Ranking · Últimos 5 partidos", 30, 75);

  ctx.fillStyle = "#70a090";
  ctx.font = "600 12px sans-serif";
  ctx.fillText("Partido más reciente a la izquierda", 30, 95);

  const dateStr = new Date().toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" });
  ctx.textAlign = "right";
  ctx.fillText(dateStr, canvasWidth - 30, 95);
  ctx.textAlign = "left";

  let y = headerHeight;
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  ctx.fillRect(0, y, canvasWidth, 32);

  ctx.fillStyle = "#70a090";
  ctx.font = "bold 11px sans-serif";
  ctx.fillText("#", 30, y + 20);
  ctx.fillText("Jugador", 65, y + 20);
  ctx.textAlign = "center";
  ctx.fillText("PTS", 370, y + 20);
  ctx.fillText("PJ", 430, y + 20);
  ctx.fillText("RACHA", 510, y + 20);
  ctx.textAlign = "left";
  y += 32;

  const medals = ["#ffda61", "#dae3ef", "#f1a875"];
  rows.forEach((row, index) => {
    if (index < 3) {
      ctx.fillStyle = medals[index] + "16";
      ctx.fillRect(0, y, canvasWidth, rowHeight);
    } else if (index % 2 === 1) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.02)";
      ctx.fillRect(0, y, canvasWidth, rowHeight);
    }

    ctx.fillStyle = medals[index] ?? "#bbcec8";
    ctx.font = "900 14px sans-serif";
    ctx.fillText(String(index + 1), 30, y + 28);

    ctx.fillStyle = medals[index] ?? "#334155";
    ctx.beginPath();
    ctx.arc(80, y + 24, 16, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = index < 3 ? "#05110e" : COLORS.white;
    ctx.font = "900 11px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(row.shortName ? row.shortName.slice(0, 2).toUpperCase() : row.player.slice(0, 2).toUpperCase(), 80, y + 28);
    ctx.textAlign = "left";

    ctx.fillStyle = COLORS.white;
    ctx.font = "bold 16px sans-serif";
    ctx.fillText(row.player + (row.isGoalkeeper ? " 🧤" : ""), 110, y + 29, 225);


    ctx.textAlign = "center";
    ctx.fillStyle = medals[index] ?? COLORS.gold;
    ctx.font = "900 16px sans-serif";
    ctx.fillText(String(row.points), 370, y + 28);

    ctx.fillStyle = COLORS.white;
    ctx.font = "bold 13px sans-serif";
    ctx.fillText(String(row.played), 430, y + 28);

    let cx = 510 - 40;
    row.form.forEach((res) => {
      if (res === "none") {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.6)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, y + 24, 8, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = res === "win" ? "#12d69a" : res === "loss" ? COLORS.red : "rgba(255, 255, 255, 0.2)";
        ctx.beginPath();
        ctx.arc(cx, y + 24, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = res === "win" ? "#05110e" : COLORS.white;
        ctx.font = "bold 12px sans-serif";
        ctx.fillText(res === "win" ? "✓" : res === "loss" ? "×" : "−", cx, y + 28);
      }
      cx += 20;
    });
    ctx.textAlign = "left";

    ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(30, y + rowHeight);
    ctx.lineTo(canvasWidth - 30, y + rowHeight);
    ctx.stroke();

    y += rowHeight;
  });

  ctx.font = "500 12px sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "#bbcec8";
  ctx.fillText("Ganó · 4     Empató · 2     Perdió · 1     No jugó · 0     |     sifup.vercel.app", canvasWidth / 2, y + 32);

  const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  return blob;
}

export function shareRanking(blob: Blob, name: string) {
  return shareOrDownloadBlob(blob, name, "Ranking SIFUP");
}

export async function downloadStandingsImage(rows: StandingsImageRow[]) {
  const blob = await buildStandingsImage(rows);
  if (blob) await shareRanking(blob, `sifup-ranking-${new Date().toISOString().slice(0, 10)}.png`);
}
