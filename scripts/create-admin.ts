import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { hashPassword } from "../src/lib/password";

async function createFirstAdmin() {
  const email = process.env.SIFUP_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SIFUP_ADMIN_PASSWORD;
  if (!email || !password || !process.env.DATABASE_URL || password === "change-me") {
    throw new Error("Configure DATABASE_URL, SIFUP_ADMIN_EMAIL and a private SIFUP_ADMIN_PASSWORD.");
  }
  const sql = postgres(process.env.DATABASE_URL, { ssl: "require", prepare: false });
  try {
    const rows = await sql`insert into app_users (id, email, password_hash, role)
      select ${randomUUID()}, ${email}, ${hashPassword(password)}, 'admin'
      where not exists (select 1 from app_users) on conflict do nothing returning id`;
    console.log(rows.length ? "Administrator created." : "Accounts already exist. No changes.");
  } finally {
    await sql.end();
  }
}

void createFirstAdmin();
