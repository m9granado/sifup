import { authorizeMcp } from "@/lib/auth";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { reorderMatchRoster } from "@/lib/roster-order";
import { addPlayerToMatch, assignPlayerTeam, closeMatchRoster, deduplicateMatchPlayers, findPlayer, generateBalancedTeams, getMatchTeams, getNextMatchSummary, getPendingPayments, getPlayerStandings, importWhatsAppMatch, mergePlayers, registerMatchPayment, registerMonthlyPayment, removePlayerFromMatch, renamePlayer, replaceMatchTeams, setMatchResult, setMonthlyRoster, updateMatch, updateMatchPlayer } from "@/lib/sifup-service";
import { PER_MATCH_AMOUNT, PUBLIC_BASE_URL } from "@/lib/sifup-constants";
import { getCourtFinances, linkCourtPayment, getMatchRecords, scheduleMatches, registerCourtExpense } from "@/lib/court-payment-service";
import { correctPaymentReceivedAt, getPaymentRecord } from "@/lib/sifup-service";
import { parsePaymentReceipt } from "@/lib/payment-receipt";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha invalida: usa YYYY-MM-DD.");
const monthKeySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mes invalido: usa YYYY-MM.");
const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora invalida: usa HH:MM.");
const READ = { readOnlyHint: true, openWorldHint: false } as const;
const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true, openWorldHint: false } as const;

const receivedAtSchema = z.string().superRefine((value, ctx) => {
  try { parsePaymentReceipt(value); } catch (error) {
    ctx.addIssue({ code: "custom", message: error instanceof Error ? error.message : "Fecha invalida." });
  }
}).describe("Recepcion real: YYYY-MM-DD sin hora, o ISO 8601 con Z/offset explicito; ej. 2026-10-28T00:02-03:00. Timestamps se leen en UTC; paidDate conserva la fecha informada. No es el mes de cuota ni la fecha del partido.");

type ToolResult = {
  content: { type: "text"; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

async function runTool(handler: () => Promise<unknown>): Promise<ToolResult> {
  try {
    const result = await handler();
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      structuredContent: result as Record<string, unknown>,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error desconocido en la herramienta.";
    return {
      content: [{ type: "text", text: `Error: ${message}` }],
      isError: true,
    };
  }
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function unauthorized() {
  return Response.json({ error: "Unauthorized" }, { status: 401, headers: { "WWW-Authenticate": `Bearer resource_metadata="${PUBLIC_BASE_URL}/.well-known/oauth-protected-resource"` } });
}

function createServer() {
  const server = new McpServer({
    name: "sifup",
    title: "SIFUP",
    version: "0.1.0",
    websiteUrl: PUBLIC_BASE_URL,
    description: "MCP para gestionar partidos, listas WhatsApp y resumenes operativos de SIFUP.",
  });

  server.registerTool(
    "import_whatsapp_match",
    {
      title: "Importar lista WhatsApp",
      annotations: DESTRUCTIVE,
      description: "Parsea una lista de WhatsApp y actualiza los jugadores del partido. Por defecto usa modo 'merge' no destructivo (conserva equipos, pagos previos, notas manuales y la lista de 'No pueden'). Usa mode='replace' para sobreescribir desde cero.",
      inputSchema: {
        message: z.string().min(1).describe("Mensaje completo de WhatsApp."),
        matchId: z.string().optional().describe("ID del partido a actualizar. Si se omite, se busca por fecha y hora."),
        amountDue: z.number().int().positive().optional().describe(`Monto por jugador no mensual. Default: ${PER_MATCH_AMOUNT}.`),
        mode: z.enum(["merge", "replace"]).optional().describe("Modo de importación: 'merge' (default, no destructivo) o 'replace' (reemplaza por completo)."),
      },
    },
    (input) => runTool(() => importWhatsAppMatch(input)),
  );

  server.registerTool("get_match_records", {
    title: "Leer fechas y datos protegidos de partidos",
    description: "Lee partidos por fechas exactas, con notas, hora, jugadores, pagos, resultados y vinculos. No escribe.",
    annotations: { readOnlyHint: true },
    inputSchema: { dates: z.array(isoDate).min(1).max(12) },
  }, input => runTool(() => getMatchRecords(input)));

  server.registerTool("schedule_matches", {
    title: "Programar fechas vacias o suspender sin borrar historia",
    description: "Previsualiza un conjunto atomico de fechas. Crea partidos vacios pendientes (open), sin prepago ni jugadores, o actualiza agenda/suspension sin mover pagos, plantillas o resultados. Rechaza actividad y vinculos financieros. Notas explicitas para provisionalidad/indisponibilidad. No confirma reservas del recinto. dryRun=false aplica; por defecto solo simula.",
    inputSchema: { entries: z.array(z.object({
      date: isoDate, time: timeSchema,
      location: z.string().trim().min(1).max(200), status: z.enum(["open", "suspended"]),
      notes: z.string().trim().min(1).max(2000), courtCost: z.number().int().positive(),
      matchFormat: z.enum(["clasico", "7x7"]).optional().describe("Alta de 14 cupos: 7x7 por defecto o clasico explicito. No cambia formato ni cupo de fechas existentes."),
    })).min(1).max(12), dryRun: z.boolean().optional() },
  }, input => runTool(() => scheduleMatches(input)));

  server.registerTool("register_court_expense", {
    title: "Registrar desembolso original de cancha una sola vez",
    description: "Registra un pago real ya realizado al proveedor con fecha, pagador y procedencia explicita (declaracion no equivale a comprobante bancario). Idempotente por expenseId; rechaza coincidencia de fecha/monto con otro ID y cambios de un gasto existente. No crea asignaciones, ingresos ni reembolsos. Simula salvo dryRun=false.",
    inputSchema: { expenseId: z.string().trim().min(1).max(120), expenseDate: isoDate,
      amount: z.number().int().positive(), label: z.string().trim().min(1).max(200), payer: z.string().trim().min(1).max(200),
      provider: z.string().trim().min(1).max(200), evidence: z.string().trim().min(1).max(2000), dryRun: z.boolean().optional() },
  }, input => runTool(() => registerCourtExpense(input)));

  server.registerTool("get_court_finances", {
    title: "Comparar pagos de cancha con partidos",
    description: "Desembolso real del mes, partidos jugados/suspendidos, credito asignado y consumido. Incluye gastos disponibles para vincular por ID; nunca infiere pagos a partir de una reserva.",
    annotations: { readOnlyHint: true },
    inputSchema: { monthKey: monthKeySchema.describe("Mes YYYY-MM.") },
  }, (input) => runTool(() => getCourtFinances(input)));

  server.registerTool("link_court_payment", {
    title: "Vincular pago de cancha a un partido",
    description: "Asigna parte de un gasto de cancha existente al partido, por su costo completo. No crea un gasto ni cobra jugadores. Simula por defecto; dryRun=false confirma la escritura.",
    inputSchema: {
      expenseId: z.string().min(1), matchId: z.string().min(1), dryRun: z.boolean().optional(),
    },
  }, (input) => runTool(() => linkCourtPayment(input)));

  server.registerTool("transfer_court_payment", {
    title: "Suspender fecha y trasladar cancha pagada",
    description: "Conserva origen suspendido y gasto original; aplica el credito a una fecha posterior al mismo valor. Crea destino vacio si no existe. No mueve jugadores, mensualidades, galletas ni resultados. Reintentos iguales no duplican credito. Simula por defecto; dryRun=false confirma.",
    inputSchema: {
      expenseId: z.string().min(1), matchId: z.string().min(1),
      targetDate: isoDate, dryRun: z.boolean().optional(),
    },
  }, (input) => runTool(() => linkCourtPayment(input)));

  server.registerTool(
    "reorder_match_roster",
    {
      title: "Reordenar exclusivamente las filas confirmadas de una convocatoria abierta",
      description: "Asigna whatsappOrder 1..N a TODAS y SOLO las filas confirmadas del matchId exacto, en el orden de orderedMatchPlayerIds (IDs de participacion, no de ficha). Solo actualiza whatsapp_order in-place, sin borrar/recrear filas ni tocar timestamps, asistencia, pagos, notas, equipos, fichas o estado del partido. Rechaza IDs duplicados, faltantes, ajenos/no confirmados y convocatorias cerradas/jugadas/suspendidas. Idempotente. Galletas/out/banca se conservan tal cual en sus secciones. No crea plazas Libre; los cupos vacios son presentacion sin filas. Releer get_match_records para comprobar orden y todos los campos protegidos.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: {
        matchId: z.string().min(1).describe("ID exacto obligatorio del partido, sin fallback."),
        orderedMatchPlayerIds: z.array(z.string().min(1)).min(1).describe("TODOS los IDs de filas confirmed de ese partido, una vez cada uno, en el orden autorizado."),
      },
    },
    (input) => runTool(() => reorderMatchRoster(input)),
  );

  server.registerTool(
    "find_player",
    {
      title: "Buscar jugador",
      annotations: READ,
      description: "Busca jugadores existentes del club por nombre o apodo y devuelve candidatos ordenados por coincidencia (exacta, apodo, prefijo, token). Usalo para validar a que jugador corresponde un nombre de WhatsApp antes de importar la lista o agregar a alguien, y asi evitar duplicados. Cada candidato incluye effectivePaymentPlan: el estado mensual/galleta real para el mes resuelto (roster del mes manda sobre el plan global del jugador, incluso si la cuota esta impaga).",
      inputSchema: {
        query: z.string().min(1).describe("Nombre o apodo a buscar."),
        limit: z.number().int().positive().max(20).optional().describe("Cantidad maxima de candidatos. Default: 5."),
        matchId: z.string().optional().describe("ID de partido para resolver el mes efectivo. Si no existe, falla (no cae a otro partido)."),
        date: isoDate.optional().describe("Fecha YYYY-MM-DD para resolver el mes efectivo si no se entrega matchId."),
        monthKey: monthKeySchema.optional().describe("Mes YYYY-MM explicito si no se entrega matchId ni date. Default: mes actual."),
      },
    },
    (input) => runTool(() => findPlayer(input)),
  );

  server.registerTool(
    "add_player_to_match",
    {
      title: "Agregar o actualizar jugador en el partido",
      description: "Suma un jugador al partido (o actualiza su fila existente sin duplicar si ya estaba en la lista). Conserva el resto de la lista, los equipos y los pagos. Por defecto: confirmed para mensuales, galleta para no mensuales.",
      inputSchema: {
        name: z.string().min(1).describe("Nombre del jugador a agregar o actualizar."),
        matchId: z.string().optional().describe("ID del partido. Si se omite, se usa el proximo partido."),
        date: isoDate.optional().describe("Fecha YYYY-MM-DD del partido si no se entrega matchId."),
        phone: z.string().optional().describe("Telefono del jugador (opcional)."),
        attendanceStatus: z.enum(["confirmed", "galleta", "banca", "out", "waitlist", "maybe"]).optional().describe("Estado de asistencia: confirmed (confirmado), galleta (galleta abierta), banca (banca), out (no puede). Por defecto: confirmed para mensuales, galleta para no mensuales."),
        team: z.enum(["A", "B", "none"]).optional().describe("Equipo: A (Rojo), B (Amarillo) o none. Default: none."),
        amountDue: z.number().int().min(0).optional().describe(`Monto a cobrar si no es mensual. Default: ${PER_MATCH_AMOUNT}.`),
        provisionalGuest: z.boolean().optional().describe("Si es true, registra como invitado provisional independiente con resolución de nombre exacto (evita asociar por similitud/fuzzy a jugadores existentes con nombres similares). Crea o reutiliza un jugador perMatch propio con nombre exacto. Por defecto queda en estado galleta (waitlist permitido; no permite confirmed al crear)."),
      },
    },
    (input) => runTool(() => addPlayerToMatch(input)),
  );

  server.registerTool(
    "register_monthly_payment",
    {
      title: "Registrar pago mensual",
      description: "Marca la mensualidad (oficial) de un jugador como pagada y registra la fecha. Usar cuando alguien avisa que pago. Por defecto usa el mes actual y monto de la cuota.",
      inputSchema: {
        name: z.string().optional().describe("Nombre del jugador que pago (o usa playerId)."),
        playerId: z.string().optional().describe("ID del jugador si se conoce."),
        monthKey: monthKeySchema.optional().describe("Mes YYYY-MM. Default: mes actual."),
        paid: z.boolean().optional().describe("true para marcar pagado (default), false para revertir a pendiente."),
        receivedAt: receivedAtSchema.optional(),
      },
    },
    (input) => runTool(() => registerMonthlyPayment(input)),
  );

  server.registerTool(
    "set_monthly_roster",
    {
      title: "Marcar fijo o galleta del mes",
      description: "Agrega o quita a un jugador del roster de fijos (mensuales) de un mes especifico, sin depender del plan por defecto del jugador. Usar para armar o corregir la renovacion mensual (quien va fijo vs galleta ese mes). Por defecto usa el mes actual.",
      inputSchema: {
        name: z.string().optional().describe("Nombre o apodo del jugador (o usa playerId)."),
        playerId: z.string().optional().describe("ID del jugador si se conoce."),
        monthKey: monthKeySchema.optional().describe("Mes YYYY-MM. Default: mes actual."),
        monthly: z.boolean().describe("true para marcarlo fijo (mensual) ese mes, false para quitarlo del roster (pasa a galleta)."),
        cancelGalletas: z.boolean().optional().describe("Solo al marcar fijo: si true, cancela las galletas impagas de ese mes (las cubre la mensualidad). Default false: solo avisa el monto en la respuesta. Al pasar a galleta, los partidos del mes a $0 se recalculan siempre a la tarifa de galleta."),
      },
    },
    (input) => runTool(() => setMonthlyRoster(input)),
  );

  server.registerTool(
    "register_match_payment",
    {
      title: "Registrar pago por partido (galleta)",
      description: "Marca un pago por partido (galleta) como recibido, total o parcial. Si no se entrega matchId, busca entre los partidos del jugador el que tenga saldo pendiente mas reciente. Si no se entrega amount, salda el total pendiente de ese partido.",
      inputSchema: {
        name: z.string().optional().describe("Nombre o apodo del jugador que pago (o usa playerId)."),
        playerId: z.string().optional().describe("ID del jugador si se conoce."),
        matchId: z.string().optional().describe("ID del partido especifico. Si se omite, se busca el partido con saldo pendiente mas reciente."),
        amount: z.number().int().positive().optional().describe("Monto recibido. Default: el saldo pendiente completo de ese partido."),
        receivedAt: receivedAtSchema.optional(),
      },
    },
    (input) => runTool(() => registerMatchPayment(input)),
  );

  const paymentSelector = {
    playerId: z.string().min(1),
    monthKey: monthKeySchema.optional(),
    matchId: z.string().min(1).optional(),
  };
  server.registerTool("get_payment_record", {
    title: "Leer importe, estado y recepcion de un pago",
    description: "Lectura exacta por playerId y exactamente uno de monthKey (mensualidad) o matchId (galleta). No crea pagos; devuelve paidDate, paidAt UTC y precision date/instant/unknown.",
    annotations: { readOnlyHint: true },
    inputSchema: paymentSelector,
  }, (input) => runTool(() => getPaymentRecord(input)));
  server.registerTool("correct_payment_received_at", {
    title: "Corregir solo fecha de recepcion",
    description: "Corrige recepcion de un pago existente con importe recibido > 0. Usa playerId y exactamente uno de monthKey o matchId. NO registra abonos, cambia importes/estado ni salda promesas. Repetir no duplica dinero.",
    inputSchema: { ...paymentSelector, receivedAt: receivedAtSchema },
  }, (input) => runTool(() => correctPaymentReceivedAt(input)));

  server.registerTool(
    "merge_players",
    {
      title: "Fusionar jugadores duplicados",
      annotations: DESTRUCTIVE,
      description: "Une dos registros de jugadores (ej. un registro temporal galleta y uno oficial). Mueve todas las participaciones en partidos y pagos del jugador origen al jugador destino, y luego elimina el jugador origen.",
      inputSchema: {
        sourcePlayerId: z.string().min(1).describe("ID del jugador origen (duplicado/temporal a eliminar)."),
        targetPlayerId: z.string().min(1).describe("ID del jugador destino (oficial a conservar)."),
      },
    },
    (input) => runTool(() => mergePlayers(input)),
  );

  server.registerTool(
    "get_pending_payments",
    {
      title: "Pagos pendientes",
      annotations: READ,
      description: "Lista quien debe: mensualidades del mes y saldos por partido, con totales. Sirve para avisar y hacer seguimiento de cobranza.",
      inputSchema: {
        monthKey: monthKeySchema.optional().describe("Mes YYYY-MM a revisar. Default: mes actual."),
      },
    },
    (input) => runTool(() => getPendingPayments(input)),
  );

  server.registerTool(
    "get_next_match_summary",
    {
      title: "Resumen proximo partido",
      annotations: READ,
      description: "Devuelve el resumen operativo y mensajes copiables para el proximo partido o un partido especifico.",
      inputSchema: {
        matchId: z.string().optional().describe("ID del partido a consultar."),
        date: isoDate.optional().describe("Fecha YYYY-MM-DD a consultar si no se entrega matchId."),
      },
    },
    (input) => runTool(() => getNextMatchSummary(input)),
  );

  server.registerTool(
    "get_match_teams",
    {
      title: "Ver equipos del partido",
      annotations: READ,
      description: "Muestra la composicion actual de los equipos Rojo (A) y Amarillo (B) del partido, mas los jugadores sin equipo asignado. Incluye el mensaje WhatsApp copiable.",
      inputSchema: {
        matchId: z.string().optional().describe("ID del partido. Si se omite, se usa el proximo partido."),
        date: isoDate.optional().describe("Fecha YYYY-MM-DD si no se entrega matchId."),
      },
    },
    (input) => runTool(() => getMatchTeams(input)),
  );

  server.registerTool(
    "assign_player_team",
    {
      title: "Mover jugador de equipo",
      description: "Cambia el equipo asignado a un jugador en el partido (Rojo=A, Amarillo=B, o sin equipo). Usa esto para ajustar manualmente la composicion de los equipos.",
      inputSchema: {
        name: z.string().optional().describe("Nombre o apodo del jugador (o usa playerId)."),
        playerId: z.string().optional().describe("ID del jugador si se conoce."),
        team: z.enum(["A", "B", "none"]).describe("Equipo destino: A (Rojo), B (Amarillo) o none (sin equipo)."),
        matchId: z.string().optional().describe("ID del partido. Si se omite, se usa el proximo partido."),
        date: isoDate.optional().describe("Fecha YYYY-MM-DD si no se entrega matchId."),
      },
    },
    (input) => runTool(() => assignPlayerTeam(input)),
  );

  server.registerTool(
    "replace_match_teams",
    {
      title: "Reemplazar equipos del partido",
      annotations: DESTRUCTIVE,
      description: "Reemplaza de una vez la distribución completa de Rojo y Amarillo. Primero deja a todos sin equipo y luego asigna las listas recibidas. Conserva jugadores, asistencia, pagos y orden de WhatsApp. Úsalo para corregir la formación en cancha; para mover a una sola persona también existe assign_player_team.",
      inputSchema: {
        red: z.array(z.string().min(1)).describe("Lista completa de nombres o IDs de jugadores para Rojo."),
        yellow: z.array(z.string().min(1)).describe("Lista completa de nombres o IDs de jugadores para Amarillo."),
        matchId: z.string().optional().describe("ID del partido. Si se omite, se usa el próximo partido."),
        date: isoDate.optional().describe("Fecha YYYY-MM-DD si no se entrega matchId."),
      },
    },
    (input) => runTool(() => replaceMatchTeams(input)),
  );

  server.registerTool(
    "set_match_result",
    {
      title: "Registrar resultado del partido",
      description: "Guarda el marcador final del partido. El equipo ganador se determina automaticamente segun los goles (scoreA > scoreB → gana Rojo, scoreA < scoreB → gana Amarillo, iguales → empate). Genera el mensaje de resultado para WhatsApp.",
      inputSchema: {
        scoreA: z.number().int().min(0).describe("Goles del equipo Rojo (A)."),
        scoreB: z.number().int().min(0).describe("Goles del equipo Amarillo (B)."),
        matchId: z.string().optional().describe("ID del partido. Si se omite, se usa el proximo partido."),
        date: isoDate.optional().describe("Fecha YYYY-MM-DD si no se entrega matchId."),
        notes: z.string().optional().describe("Notas adicionales sobre el resultado (opcional)."),
      },
    },
    (input) => runTool(() => setMatchResult(input)),
  );

  server.registerTool(
    "get_player_standings",
    {
      title: "Ranking de jugadores",
      annotations: READ,
      description: "Devuelve el ranking actual de todos los jugadores con sus estadisticas (puntos, victorias, empates, derrotas, porcentaje) y un mensaje listo para copiar en WhatsApp.",
      inputSchema: {
        limit: z.number().int().positive().max(50).optional().describe("Cantidad maxima de jugadores a mostrar. Default: 20."),
        minPlayed: z.number().int().min(0).optional().describe("Minimo de partidos jugados para aparecer en el ranking. Default: 1."),
      },
    },
    (input) => runTool(() => getPlayerStandings(input)),
  );

  server.registerTool(
    "generate_balanced_teams",
    {
      title: "Generar equipos equilibrados",
      annotations: DESTRUCTIVE,
      description: "Genera y guarda equipos balanceados automaticamente. Prioriza arqueros y empareja por posición y hándicap, con el ranking como desempate. Separa a los rivales de cada pareja y prioriza al equipo con menor hándicap acumulado. Excluye banca y out. Sobreescribe los equipos actuales.",
      inputSchema: {
        matchId: z.string().optional().describe("ID del partido. Si se omite, se usa el proximo partido."),
        date: isoDate.optional().describe("Fecha YYYY-MM-DD si no se entrega matchId."),
      },
    },
    (input) => runTool(() => generateBalancedTeams(input)),
  );

  server.registerTool(
    "rename_player",
    {
      title: "Renombrar explicitamente una ficha existente por ID",
      description: "Cambia SOLO el nombre visible del playerId exacto y de sus participaciones vinculadas, mediante la actualizacion oficial del jugador. No crea ni fusiona fichas, ni cambia nickname, ID, historia, puntos, roster mensual, equipos, asistencia, pagos, notas o cierre. Rechaza nombres ambiguos con otra ficha o si perderia/heredaria historial puntuado por coincidencia de nombre. Nombre igual es no-op (changed=false, sin cambiar timestamps). Al cambiar nombre se actualizan timestamps de ficha/filas. Devuelve playerId, name, previousName y changed; releer find_player/get_match_records. Requiere autorizacion explicita para ese nombre e ID, no usar update_match_player.name que es selector.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: {
        playerId: z.string().min(1).describe("ID exacto de la ficha existente; nunca seleccionar por nombre ni crear."),
        name: z.string().min(1).describe("Nuevo nombre visible exacto autorizado, sin espacios exteriores; no cambia alias/nickname."),
      },
    },
    (input) => runTool(() => renamePlayer(input)),
  );

  server.registerTool(
    "close_match_roster",
    {
      title: "Cerrar lista explicitamente sin cambiar jugadores ni equipos",
      description: "Cierra SOLO el partido exacto indicado: status=roster_locked. Devuelve match con estado nativo, rosterClosed, changed, confirmedCount y squadTarget. Si ya esta cerrado no escribe ni cambia updatedAt (changed=false). Conserva equipos, asistencia, banca/out, pagos, notas, costos, horas y ranking. Rechaza partidos jugados/suspendidos y exceso de cupo sin mover jugadores. No exige cupo completo ni genera equipos. Para releer el estado y datos protegidos usa get_match_records.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: { matchId: z.string().min(1).describe("ID exacto obligatorio del partido, sin normalizar. No busca el siguiente partido ni cierra automaticamente por cupo.") },
    },
    (input) => runTool(() => closeMatchRoster(input)),
  );

  server.registerTool(
    "update_match",
    {
      title: "Actualizar datos y formato del partido",
      description: "Permite cambiar el formato del partido (clasico, rey_de_la_cancha, 7x7), cupo (squadTarget: 12, 14), notas, hora, lugar y costos. Usar para configurar formato 7x7 (14 cupos) o corregir detalles del partido.",
      inputSchema: {
        matchId: z.string().optional().describe("ID del partido. Si se omite, se usa el proximo partido."),
        date: isoDate.optional().describe("Fecha YYYY-MM-DD si no se entrega matchId."),
        matchFormat: z.enum(["clasico", "rey_de_la_cancha", "7x7"]).optional().describe("Formato de juego: 'clasico' (12 cupos), '7x7' (14 cupos) o 'rey_de_la_cancha'."),
        squadTarget: z.number().int().positive().optional().describe("Cantidad objetivo de jugadores convocados (ej. 12 para clásico, 14 para 7x7)."),
        status: z.enum(["open", "confirmed", "roster_locked", "played", "suspended"]).optional().describe("Estado del partido. Usar 'roster_locked' para cerrar la convocatoria (cupo completo): cambia el mensaje de WhatsApp a lista cerrada. 'confirmed' la reabre."),
        notes: z.string().optional().describe("Notas operativas del partido."),
        time: timeSchema.optional().describe("Hora del partido (ej. 21:00)."),
        location: z.string().optional().describe("Lugar o cancha."),
        courtCost: z.number().int().positive().optional().describe("Costo de la cancha."),
        courtPrepaid: z.boolean().optional().describe("Si la cancha ya fue pagada anticipadamente."),
      },
    },
    (input) => runTool(() => updateMatch(input)),
  );

  server.registerTool(
    "update_match_player",
    {
      title: "Editar fila de jugador en partido",
      description: "Cambia el estado de un jugador en un partido (confirmado, galleta abierta, banca, no puede), su equipo (A/B/none), montos o notas.",
      inputSchema: {
        matchId: z.string().optional().describe("ID del partido. Si se omite, se usa el proximo partido."),
        date: isoDate.optional().describe("Fecha YYYY-MM-DD si no se entrega matchId."),
        name: z.string().optional().describe("Nombre o apodo del jugador a editar."),
        playerId: z.string().optional().describe("ID del jugador si se conoce."),
        matchPlayerId: z.string().optional().describe("ID de la fila en matchPlayer directamente."),
        attendanceStatus: z.enum(["confirmed", "galleta", "banca", "out", "waitlist", "maybe"]).optional().describe("Estado de asistencia: confirmed (confirmado), galleta (galleta abierta), banca (banca), out (no puede)."),
        team: z.enum(["A", "B", "none"]).optional().describe("Equipo: A (Rojo), B (Amarillo) o none."),
        amountDue: z.number().int().min(0).optional().describe("Monto a cobrar."),
        amountPaid: z.number().int().min(0).optional().describe("Monto pagado."),
        paymentStatus: z.enum(["paid", "unpaid", "promised"]).optional().describe("Estado de pago: paid, unpaid o promised."),
        note: z.string().optional().describe("Nota del jugador en este partido."),
      },
    },
    (input) => runTool(() => updateMatchPlayer(input)),
  );

  server.registerTool(
    "remove_player_from_match",
    {
      title: "Quitar jugador del partido",
      annotations: DESTRUCTIVE,
      description: "Elimina completamente a un jugador de la convocatoria del partido.",
      inputSchema: {
        matchId: z.string().optional().describe("ID del partido. Si se omite, se usa el proximo partido."),
        date: isoDate.optional().describe("Fecha YYYY-MM-DD si no se entrega matchId."),
        name: z.string().optional().describe("Nombre o apodo del jugador a quitar."),
        playerId: z.string().optional().describe("ID del jugador."),
        matchPlayerId: z.string().optional().describe("ID de la fila matchPlayer."),
      },
    },
    (input) => runTool(() => removePlayerFromMatch(input)),
  );

  server.registerTool(
    "deduplicate_match_players",
    {
      title: "Corregir duplicados en partido",
      annotations: DESTRUCTIVE,
      description: "Detecta y fusiona filas duplicadas del mismo jugador en la convocatoria de un partido, consolidando pagos y equipos.",
      inputSchema: {
        matchId: z.string().optional().describe("ID del partido. Si se omite, se usa el proximo partido."),
        date: isoDate.optional().describe("Fecha YYYY-MM-DD si no se entrega matchId."),
      },
    },
    (input) => runTool(() => deduplicateMatchPlayers(input)),
  );

  return server;
}

export async function POST(request: Request) {
  if (!(await authorizeMcp(request))) return unauthorized();

  const server = createServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    return await transport.handleRequest(request);
  } finally {
    await transport.close();
    await server.close();
  }
}

export async function GET() {
  return Response.json({ error: "Method not allowed" }, { status: 405 });
}

export async function DELETE() {
  return Response.json({ error: "Method not allowed" }, { status: 405 });
}

