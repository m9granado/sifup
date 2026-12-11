/** The predictable fallback is only suitable for local development and tests. */
export function resolveSessionSecret(secret: string | undefined, environment: string | undefined): string {
  if (environment === "production" && secret === "dev-only-change-me") {
    throw new Error("SESSION_SECRET must not use the development fallback in production");
  }
  if (secret?.trim()) return secret;
  if (environment === "production") {
    throw new Error("SESSION_SECRET must be configured in production");
  }
  return "dev-only-change-me";
}
