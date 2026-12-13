import { isActiveAdmin } from "@/lib/auth";
import { issueTokens, unpackAuthorizationCode, unpackRefreshToken, verifyPkce } from "@/lib/oauth";

export const dynamic = "force-dynamic";

function errorResponse(error: string, description: string, status = 400) {
  return Response.json({ error, error_description: description }, { status });
}

async function readBody(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return (await request.json()) as Record<string, unknown>;
  }
  const form = await request.formData();
  return Object.fromEntries(Array.from(form.entries()).map(([key, value]) => [key, String(value)]));
}

async function tokenResponse(grant: { clientId: string; userId: string }) {
  if (!await isActiveAdmin(grant.userId)) return errorResponse("invalid_grant", "Acceso no autorizado.");
  return Response.json(issueTokens(grant), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const body = await readBody(request);
  const grantType = body.grant_type;

  if (grantType === "authorization_code") {
    const code = typeof body.code === "string" ? body.code : null;
    const redirectUri = typeof body.redirect_uri === "string" ? body.redirect_uri : null;
    const clientId = typeof body.client_id === "string" ? body.client_id : null;
    const codeVerifier = typeof body.code_verifier === "string" ? body.code_verifier : null;

    if (!code || !redirectUri || !clientId || !codeVerifier) {
      return errorResponse("invalid_request", "Faltan parametros requeridos.");
    }

    const payload = unpackAuthorizationCode(code);
    if (!payload) return errorResponse("invalid_grant", "Codigo invalido o expirado.");
    if (payload.clientId !== clientId) return errorResponse("invalid_grant", "client_id no coincide.");
    if (payload.redirectUri !== redirectUri) return errorResponse("invalid_grant", "redirect_uri no coincide.");
    if (!verifyPkce(codeVerifier, payload.codeChallenge)) {
      return errorResponse("invalid_grant", "code_verifier invalido.");
    }

    return tokenResponse(payload);
  }

  if (grantType === "refresh_token") {
    const refreshToken = typeof body.refresh_token === "string" ? body.refresh_token : null;
    if (!refreshToken) return errorResponse("invalid_request", "refresh_token es requerido.");

    const payload = unpackRefreshToken(refreshToken);
    if (!payload) return errorResponse("invalid_grant", "refresh_token invalido o expirado.");

    if (body.client_id && body.client_id !== payload.clientId) return errorResponse("invalid_grant", "client_id no coincide.");
    return tokenResponse(payload);
  }

  return errorResponse("unsupported_grant_type", "grant_type no soportado.");
}
