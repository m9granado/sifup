# SIFUP

SIFUP is a football group dashboard for managing match operations, players, payments, and results. Most views are public/read-only; admin login is only required for edits, importing WhatsApp lists, mutating payments, and seeing player phone/WhatsApp contact links. It runs as a Next.js App Router + TypeScript + Tailwind app and persists shared data in Supabase/Postgres through `DATABASE_URL`.

## Setup

```bash
npm install
npm run db:schema
npm run db:admin
npm run dev
```

Open `http://localhost:3000`.

## Scripts

```bash
npm run dev
npm run dev:safe
npm run dev:doctor
npm run dev:stop:dry
npm run dev:stop
npm run build
npm run start
npm run db:schema
npm run db:seed
npm run db:setup
```

Use `npm run dev:safe` on Windows when working locally. It starts Next.js through a small process-tree wrapper, so closing the command also stops child workers that can otherwise keep running in the background. If local builds become slow, run `npm run dev:doctor` to list Node processes and memory usage, then `npm run dev:stop:dry` to preview SIFUP dev processes that would be closed. `npm run dev:stop` only targets this repo's Next dev processes by default; pass `-IncludePlaywrightMcp` to `scripts/stop-node-dev.ps1` manually only when those browser MCP sessions are known to be disposable.

## Environment

Copy `.env.example` to `.env.local` and set:

For an empty database only, set `SIFUP_ADMIN_EMAIL` and `SIFUP_ADMIN_PASSWORD` locally for `npm run db:admin`, then remove both. The web app uses only active accounts in `app_users`. Never run `db:seed` or `db:setup` on a live database. They replace club data and unlink players from accounts.
- `SESSION_SECRET`: secret used to sign the session cookie. Web sessions expire 30 days after sign-in. The server checks account status on each request.
- `DATABASE_URL`: Supabase/Postgres connection string used by the server data repository.

Without `SESSION_SECRET`, local development falls back to a dev-only default, but production should always set it explicitly. Without `DATABASE_URL`, public pages fall back to the bundled seed data so builds still work, but admin mutations require a real database.

Public views are read-only. Payments, contacts and editing require the corresponding permissions.

## MCP

SIFUP exposes a private MCP endpoint at:

```text
https://sifup.vercel.app/mcp
```

Every MCP request must include:

```text
Authorization: Bearer <OAuth access_token>
```

Tools:

- `import_whatsapp_match`: imports a WhatsApp list into a match, replacing players/teams/payments. Pass `matchId` to update a specific match, or omit it to match by date and time.
- `add_player_to_match`: adds a single player to a match without touching the rest of the list, teams, or payments.
- `register_monthly_payment`: marks a player's monthly fee as paid/unpaid.
- `get_pending_payments`: lists who owes money (monthly fees and per-match balances) with totals.
- `get_next_match_summary`: returns the next match summary and copy-ready WhatsApp texts.
- `get_match_teams`: returns the current Rojo/Amarillo distribution and a copy-ready WhatsApp message.
- `assign_player_team`: moves one player between Rojo, Amarillo and sin equipo without changing payments or attendance.
- `replace_match_teams`: replaces both complete team lists in one operation, preserving payments, attendance and WhatsApp order.

### Court payments and suspended dates

The implementation exposes `get_court_finances`, `link_court_payment`, and `transfer_court_payment`. It keeps cash payment dates unchanged and links a court expense to the match using its credit. A transfer preserves the original match as `suspended`, creates an empty destination if necessary, and never moves player payments, rosters or results. Existing destination rosters are preserved.

- `get_court_finances({ monthKey: "2026-10" })` lists court expenses and IDs, cash paid, recorded cost of played matches, linked consumption, unlinked played matches, outgoing transfers and scheduled credits. Missing payment links are explicit: zero linked consumption is **not** proof that no court expense occurred.
- `link_court_payment({ expenseId, matchId })` previews linking an existing expense to a match, including one already played.
- `transfer_court_payment({ expenseId, matchId, targetDate: "2026-11-03" })` previews suspension and transfer. `dryRun: false` is required to write. An identical retry does not duplicate a match or allocation.
- Each allocation covers a full court at its recorded cost. Different-cost destinations, ambiguous dates, over-allocation and already-played sources are rejected. Chained transfers are not supported; they require a separate history-aware workflow.
- App server actions share the same services; writes require both `payments` and `matches` permissions. New financial controls and replacement of the legacy prepaid-balance panel are **not yet implemented**, pending UX review.

**Release prerequisite:** back up the database and apply `npm run db:court-payments` to the explicitly approved database **before** running this version against it. `npm run db:schema` also applies this migration for new setups. No migration or live data transfer is performed by builds/tests. The migration adds the allocation table, suspended status and guards against changing linked expense dates/amounts, moving linked match dates/costs, or adding results to suspended dates.

Offline checks (synthetic values only):

```bash
npm test
# Install PGlite only in an approved scratch location, not as an app dependency:
npm install --prefix "$TMPDIR/sifup-court-db-check" --no-save --package-lock=false --ignore-scripts @electric-sql/pglite
PGLITE_MODULE="$TMPDIR/sifup-court-db-check/node_modules/@electric-sql/pglite" npx tsx scripts/check-court-payments-db.mjs
```

The database check runs PostgreSQL in memory, executes the real repository through a tagged-SQL adapter, checks transaction rollback and preserved payments, then calls the real MCP HTTP transport for authorization, tool discovery, reporting, preview, apply and retry. It does not test network connections to Supabase, production deployment, multi-session concurrency or rendered UI.

### OAuth

Reconnect legacy clients using OAuth. Shared bearer tokens are no longer accepted.

- `GET /.well-known/oauth-protected-resource` and `GET /.well-known/oauth-authorization-server`: discovery metadata.
- `POST /register`: dynamic client registration (RFC 7591). No storage — the issued `client_id` is a signed token encoding the client's `redirect_uris`.
- `GET/POST /authorize` requires an active administrator email and password and PKCE S256.
- `POST /token` issues signed access tokens (one hour) and refresh tokens (one year). Both are tied to the administrator. Every MCP request and token exchange rechecks the account.

## Deployment

For Vercel:

- Set `SESSION_SECRET`, and `DATABASE_URL` in Project Settings.
- Use the default Next.js build flow; `npm run build` is the local equivalent.
- `npm run start` is only for local production testing after a build.
- Apply `npm run db:schema` before deployment. Use `npm run db:admin` only for an empty database.

## Migration Notes

The current schema is intentionally small and maps directly to the MVP types:

- `players`: name, nickname, private phone, active flag, skill level, and `payment_plan`.
- `matches`: date, time, location, week label, month key, status, court cost, and prepaid flag.
- `match_players`: attendance, team, per-match payment status, due/paid amounts, notes, and optional linked player.
- `match_results`: score and winner.
- `monthly_payments`: monthly $20.000 tracking by player/month.
- `club_finances`: court cost, prepaid court count, total prepaid amount, and transfer account.

Future Supabase work can add RLS, audit logs, normalized account settings, and migration tooling. For the MVP, database access stays server-only through `src/lib/repository.ts`, which can be replaced later without changing most UI components.

## Vega MCP Note

I attempted to review Vega MCP docs at `vega.mgranado.com/mcp`, but the endpoint requires an authentication token in this environment, so the documentation here is based on local code inspection.
