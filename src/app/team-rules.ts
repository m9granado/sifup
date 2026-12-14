"use server";

import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { readBalanceRules } from "@/lib/repository";
import { canonicalRule, type TeamRule } from "@/lib/private-balance";
import { positions } from "@/lib/types";

export async function adminTeamRules() {
  if ((await getCurrentUser())?.role !== "admin") return null;
  return Array.from(await readBalanceRules(false));
}

export async function changeTeamRule(input: TeamRule, remove = false) {
  if ((await getCurrentUser())?.role !== "admin") throw new Error("Acceso restringido.");
  const rule = canonicalRule(z.object({
    kind: z.union([z.literal("apart"), z.literal("impact"), z.enum(positions).exclude(["Todas"])]),
    a: z.string().min(1).max(256),
    b: z.string().min(1).max(256),
    value: z.number().int().min(-2).max(2),
  }).strict().parse(input));
  const { kind, a, b, value } = rule;
  if (typeof remove !== "boolean" || (kind === "impact") !== (a === b) || (kind === "apart" && value !== 1)) {
    throw new Error("Regla inválida.");
  }
  const sql = getSql();
  if (remove || (kind === "impact" && !value)) {
    await sql`delete from private_team_rules where kind = ${kind} and a = ${a} and b = ${b}`;
  } else {
    await sql`insert into private_team_rules (kind,a,b,value) values (${kind},${a},${b},${value})
      on conflict (kind,a,b) do update set value = excluded.value`;
  }
  return Array.from(await readBalanceRules(false));
}
