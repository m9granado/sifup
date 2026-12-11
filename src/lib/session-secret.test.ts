import assert from "node:assert/strict";
import test from "node:test";
import { resolveSessionSecret } from "./session-secret";

test("production requires a nonblank configured session secret", () => {
  assert.throws(() => resolveSessionSecret(undefined, "production"), /SESSION_SECRET/);
  assert.throws(() => resolveSessionSecret("   ", "production"), /SESSION_SECRET/);
  assert.throws(() => resolveSessionSecret("dev-only-change-me", "production"), /SESSION_SECRET/);
  assert.equal(resolveSessionSecret("test-secret", "production"), "test-secret");
});

test("local development can use the development-only fallback", () => {
  assert.equal(resolveSessionSecret(undefined, "development"), "dev-only-change-me");
  assert.equal(resolveSessionSecret("local-secret", "development"), "local-secret");
});
