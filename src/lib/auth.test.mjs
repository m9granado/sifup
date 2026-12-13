import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { hashPassword } from "./password.ts";
import { can } from "./permissions.ts";

const requireLocal = createRequire(import.meta.url);
function fixture() {
  const user = { id: "u1", email: "a@example.org", role: "admin", active: true,
    password_hash: hashPassword("private"), permissions: ["matches"] };
  const writes = [];
  const sql = async (parts, key) => {
    const query = parts.join("?").trim();
    if (!query.startsWith("select")) return writes.push(query.split(" ")[0]);
    if (query.includes("for update")) return [user];
    assert.match(query, /active = true/);
    return user.active && key === (query.includes("where email") ? user.email : user.id) ? [user] : [];
  };
  sql.begin = callback => callback(sql);
  const modules = {
    "server-only": {}, "next/cache": { revalidatePath() {} },
    "next/headers": { cookies: async () => ({ set: () => writes.push("session") }) },
    "next/navigation": { redirect: path => { throw new Error(path); } },
    "@/lib/db": { getSql: () => sql, hasDatabaseUrl: () => true },
    "@/lib/session-secret": requireLocal("./session-secret.ts"),
    "@/lib/password": requireLocal("./password.ts"),
    "@/lib/permissions": { can },
  };
  function load(file) {
    const code = ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    const out = {};
    vm.runInThisContext("(function(exports,require,process){" + code + "\n})")(out,
      name => modules[name] ?? (name.startsWith("@/") ? {} : requireLocal(name)),
      { env: { SESSION_SECRET: "test-only", SIFUP_ADMIN_PASSWORD: "legacy" } });
    return out;
  }
  const oauth = modules["@/lib/oauth"] = load("./oauth.ts");
  const auth = modules["@/lib/auth"] = load("./auth.ts");
  const authorize = load("../app/authorize/route.ts");
  const token = load("../app/token/route.ts");
  const actions = load("../app/actions.ts");
  return { user, auth, oauth, authorize, token, actions, writes };
}

function form(fields) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

test("web login requires both fields and an active account, including for members", async () => {
  const { user, actions, writes } = fixture();
  const login = fields => actions.loginAction({}, form(fields));
  const credentials = { email: " A@Example.org ", password: "private" };
  assert.ok((await login({ password: "legacy" })).error);
  assert.ok((await login({ email: user.email })).error);
  assert.ok((await login({ email: user.email, password: "legacy" })).error);
  user.active = false;
  assert.ok((await login(credentials)).error);
  assert.deepEqual(writes, []);
  user.active = true;
  user.role = "member";
  assert.equal(can(user, "matches"), true);
  assert.equal(can(user, "players"), false);
  assert.equal(can(null, "users"), false);
  await assert.rejects(login(credentials), /dashboard/);
  assert.deepEqual(writes, ["session"]);
});

test("MCP requires admin credentials and rechecks role and status on access and renewal", async () => {
  const { auth, user, oauth, authorize, token } = fixture();
  const redirect_uri = "https://client.invalid/callback";
  const client_id = oauth.packClientId({ redirectUris: [redirect_uri] });
  const code_verifier = "v".repeat(48);
  const params = { client_id, redirect_uri, response_type: "code", code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(code_verifier).digest("base64url") };
  const post = (route, fields) => route.POST(new Request("https://local.invalid", { method: "POST", body: form(fields) }));
  const login = () => post(authorize, { ...params, email: user.email, password: "private" });
  assert.equal((await post(authorize, { ...params, password: "legacy" })).status, 401);
  user.role = "member";
  assert.equal((await login()).status, 401);
  user.role = "admin";
  const response = await login();
  assert.equal(response.status, 303);
  const code = new URL(response.headers.get("location")).searchParams.get("code");
  const exchange = () => post(token, { code, client_id, redirect_uri, code_verifier, grant_type: "authorization_code" });
  const { access_token, refresh_token } = await (await exchange()).json();
  const access = value => auth.authorizeMcp(new Request("https://local.invalid", { headers: { authorization: "Bearer " + value } }));
  const refresh = () => post(token, { grant_type: "refresh_token", refresh_token, client_id });
  assert.equal(await access(access_token), true);
  assert.equal(await access(refresh_token), false);
  assert.equal(await access("legacy"), false);
  assert.equal(await access(oauth.packToken({ userId: user.id, exp: 1 }, "access")), false);
  assert.equal((await refresh()).status, 200);
  user.role = "member";
  assert.equal(await access(access_token), false);
  assert.equal((await refresh()).status, 400);
  user.role = "admin";
  user.active = false;
  assert.equal(await access(access_token), false);
  assert.equal((await refresh()).status, 400);
  assert.equal((await exchange()).status, 400);
});

test("editing a member preserves grants until the role changes", async () => {
  const { auth, actions, user, writes } = fixture();
  auth.requirePermission = async permission => assert.equal(permission, "users");
  user.role = "member";
  const save = role => actions.savePlayerLoginAction("p1", { email: "new@example.org", active: true, role });
  await save("member");
  assert.deepEqual(writes, ["update"]);
  await save("admin");
  assert.deepEqual(writes, ["update", "update", "delete"]);
});
