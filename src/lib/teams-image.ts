const COLORS = {
  bgTop: "#030706",
  bgBottom: "#0a1512",
  white: "#ffffff",
  muted: "rgba(255,255,255,0.62)",
  mutedFaint: "rgba(255,255,255,0.4)",
  border: "rgba(255,255,255,0.16)",
  red: "#ef4444",
  redSoft: "rgba(239,68,68,0.14)",
  redLine: "rgba(239,68,68,0.35)",
  gold: "#facc15",
  goldSoft: "rgba(250,204,21,0.14)",
  goldLine: "rgba(250,204,21,0.35)",
  green: "#10b981",
  formDraw: "rgba(255,255,255,0.35)",
  formHollow: "rgba(255,255,255,0.28)",
};

export type FormResult = "win" | "draw" | "loss" | "none";

type TeamImagePlayer = { name: string; isGoalkeeper: boolean; points: number; form: FormResult[] };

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

function drawTeamPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  accent: string,
  accentSoft: string,
  accentLine: string,
  name: string,
  players: TeamImagePlayer[],
  points: number,
  rowHeight: number,
) {
  const pad = 36;

  roundRect(ctx, x, y, w, h, 28);
  ctx.fillStyle = accentSoft;
  ctx.fill();
  ctx.strokeStyle = `${accent}55`;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = accent;
  ctx.font = "800 30px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(truncateText(ctx, name.toUpperCase(), w - pad * 2), x + w / 2, y + 58);

  ctx.fillStyle = COLORS.white;
  ctx.font = "900 92px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(String(players.length), x + w / 2, y + 158);

  ctx.fillStyle = COLORS.muted;
  ctx.font = "700 24px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(`jugadores · ${points} pts`, x + w / 2, y + 196);

  ctx.strokeStyle = accentLine;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + pad, y + 226);
  ctx.lineTo(x + w - pad, y + 226);
  ctx.stroke();

  const dotRadius = 5;
  const dotSpacing = 16;
  const dotsRightEdge = x + w - pad;
  const dotsBlockWidth = 4 * dotSpacing + dotRadius * 2;
  const pointsRightEdge = dotsRightEdge - dotsBlockWidth - 16;
  const nameLeft = x + pad + 24;
  const nameMaxWidth = pointsRightEdge - 50 - nameLeft;

  const listTop = y + 226 + 40;
  players.forEach((player, index) => {
    const rowY = listTop + index * rowHeight;

    ctx.textAlign = "left";
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(x + pad + 6, rowY - 9, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.white;
    ctx.font = "700 28px 'Segoe UI', Arial, sans-serif";
    const label = player.isGoalkeeper ? `${player.name}  🧤` : player.name;
    ctx.fillText(truncateText(ctx, label, nameMaxWidth), nameLeft, rowY);

    ctx.textAlign = "right";
    ctx.fillStyle = COLORS.muted;
    ctx.font = "800 24px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(`${player.points} pts`, pointsRightEdge, rowY);

    player.form.forEach((res, i) => {
      const centerX = dotsRightEdge - dotRadius - (player.form.length - 1 - i) * dotSpacing;
      const centerY = rowY - 9;
      if (res === "none") {
        ctx.strokeStyle = COLORS.formHollow;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(centerX, centerY, dotRadius, 0, Math.PI * 2);
        ctx.stroke();
        return;
      }
      ctx.fillStyle = res === "win" ? COLORS.green : res === "loss" ? COLORS.red : COLORS.formDraw;
      ctx.beginPath();
      ctx.arc(centerX, centerY, dotRadius, 0, Math.PI * 2);
      ctx.fill();
    });
  });
}

function buildCanvas(input: TeamsImageInput): HTMLCanvasElement {
  const width = 1600;
  const panelTop = 190;
  const panelWidth = 700;
  const panelGap = 160;
  const rowHeight = 46;
  const maxPlayers = Math.max(input.teamAPlayers.length, input.teamBPlayers.length, 1);
  const panelHeaderHeight = 226 + 40;
  const panelHeight = panelHeaderHeight + maxPlayers * rowHeight + 36;
  const height = panelTop + panelHeight + 90;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, COLORS.bgTop);
  bg.addColorStop(1, COLORS.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.textAlign = "center";
  ctx.fillStyle = COLORS.muted;
  ctx.font = "800 26px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("SIFUP · FUTBOL", width / 2, 62);

  ctx.fillStyle = COLORS.white;
  ctx.font = "900 46px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(truncateText(ctx, input.matchLabel, width - 160), width / 2, 116);

  ctx.fillStyle = COLORS.mutedFaint;
  ctx.font = "600 24px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(truncateText(ctx, input.location, width - 160), width / 2, 152);

  const leftX = width / 2 - panelGap / 2 - panelWidth;
  const rightX = width / 2 + panelGap / 2;

  drawTeamPanel(ctx, leftX, panelTop, panelWidth, panelHeight, COLORS.red, COLORS.redSoft, COLORS.redLine, input.teamAName, input.teamAPlayers, input.pointsA, rowHeight);
  drawTeamPanel(ctx, rightX, panelTop, panelWidth, panelHeight, COLORS.gold, COLORS.goldSoft, COLORS.goldLine, input.teamBName, input.teamBPlayers, input.pointsB, rowHeight);

  const vsY = panelTop + panelHeight / 2;
  ctx.strokeStyle = COLORS.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(width / 2, panelTop + 10);
  ctx.lineTo(width / 2, panelTop + panelHeight - 10);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(width / 2, vsY, 50, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.bgBottom;
  ctx.fill();
  ctx.strokeStyle = COLORS.border;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.white;
  ctx.font = "900 34px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("VS", width / 2, vsY + 2);
  ctx.textBaseline = "alphabetic";

  ctx.textAlign = "center";
  ctx.fillStyle = COLORS.mutedFaint;
  ctx.font = "600 22px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("sifup.vercel.app", width / 2, height - 32);

  return canvas;
}

async function shareOrDownloadBlob(blob: Blob, fileName: string, title: string, text?: string) {
  const file = new File([blob], fileName, { type: blob.type });
  const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean };
  if (nav.canShare && nav.canShare({ files: [file] }) && navigator.share) {
    try {
      await navigator.share({ files: [file], title, ...(text ? { text } : {}) });
      return;
    } catch {
      // User cancelled the native share sheet or it failed silently; fall back to a direct download.
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function downloadTeamsChallengeImage(input: TeamsImageInput, fileName: string) {
  const canvas = buildCanvas(input);
  const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob) throw new Error("No se pudo generar la imagen.");
  await shareOrDownloadBlob(blob, fileName, "SIFUP - Equipos");
}

export type StandingsImageRow = {
  player: string;
  nickname: string;
  plan: "monthly" | "perMatch" | undefined;
  shortName: string;
  isGoalkeeper: boolean;
  points: number;
  played: number;
  form: FormResult[];
};

export async function downloadStandingsImage(rows: StandingsImageRow[]) {
  const rowHeight = 48;
  const headerHeight = 110;
  const footerHeight = 50;
  const canvasWidth = 600;
  const canvasHeight = headerHeight + rows.length * rowHeight + footerHeight;

  const canvas = document.createElement("canvas");
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const grad = ctx.createLinearGradient(0, 0, 0, canvasHeight);
  grad.addColorStop(0, "#05110e");
  grad.addColorStop(1, "#0d2720");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  ctx.fillStyle = "#12d69a";
  ctx.font = "black 28px sans-serif";
  ctx.fillText("SIFUP", 30, 48);

  ctx.fillStyle = COLORS.white;
  ctx.font = "bold 16px sans-serif";
  ctx.fillText("Tabla Viva de los Martes", 30, 75);

  ctx.fillStyle = "#70a090";
  ctx.font = "600 12px sans-serif";
  ctx.fillText("RANKING OFICIAL", 30, 95);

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
  ctx.fillText("JUGADOR", 65, y + 20);
  ctx.textAlign = "center";
  ctx.fillText("PTS", 370, y + 20);
  ctx.fillText("PJ", 430, y + 20);
  ctx.fillText("RACHA", 510, y + 20);
  ctx.textAlign = "left";
  y += 32;

  rows.forEach((row, index) => {
    if (index % 2 === 1) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.02)";
      ctx.fillRect(0, y, canvasWidth, rowHeight);
    }

    ctx.fillStyle = index < 3 ? "#eab308" : "#70a090";
    ctx.font = "black 14px sans-serif";
    ctx.fillText(String(index + 1), 30, y + 28);

    const isGalleta = row.plan === "perMatch";
    ctx.fillStyle = row.plan === undefined ? "#334155" : isGalleta ? "#64748b" : index < 3 ? "#eab308" : "#12d69a";
    ctx.beginPath();
    ctx.arc(80, y + 24, 16, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = row.plan === undefined || isGalleta ? COLORS.white : "#05110e";
    ctx.font = "black 11px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(row.shortName ? row.shortName.toUpperCase() : row.player.slice(0, 2).toUpperCase(), 80, y + 28);
    ctx.textAlign = "left";

    ctx.fillStyle = COLORS.white;
    ctx.font = "bold 14px sans-serif";
    ctx.fillText(row.player + (row.isGoalkeeper ? " 🧤" : ""), 110, y + 20);

    ctx.fillStyle = "#70a090";
    ctx.font = "500 11px sans-serif";
    ctx.fillText(row.nickname || (row.plan === "monthly" ? "Oficial" : row.plan === "perMatch" ? "Galleta" : "Jugador"), 110, y + 36);

    ctx.textAlign = "center";
    ctx.fillStyle = "#eab308";
    ctx.font = "black 16px sans-serif";
    ctx.fillText(String(row.points), 370, y + 28);

    ctx.fillStyle = COLORS.white;
    ctx.font = "bold 13px sans-serif";
    ctx.fillText(String(row.played), 430, y + 28);

    let cx = 510 - 28;
    row.form.forEach((res) => {
      if (res === "none") {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, y + 24, 5, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = res === "win" ? "#12d69a" : res === "loss" ? COLORS.red : "rgba(255, 255, 255, 0.2)";
        ctx.beginPath();
        ctx.arc(cx, y + 24, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      cx += 14;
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

  ctx.fillStyle = "rgba(255, 255, 255, 0.2)";
  ctx.font = "500 11px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Generado en sifup.vercel.app", canvasWidth / 2, y + 30);

  const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return;
  await shareOrDownloadBlob(
    blob,
    `sifup-ranking-${new Date().toISOString().slice(0, 10)}.png`,
    "Ranking SIFUP",
    `Tabla de los martes generada el ${dateStr}`,
  );
}
