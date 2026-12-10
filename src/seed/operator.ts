// Creates (or resets the password of) the platform operator account.
// Usage: bun src/seed/operator.ts you@example.com "a-long-password"
import { join, dirname } from "node:path";
import { mkdirSync } from "node:fs";
import { openDb } from "../db/index";
import { createUser } from "../auth/session";
import { hashPassword } from "../auth/password";

const [email, password] = process.argv.slice(2);
if (!email || !password || password.length < 10) {
  console.error('Usage: bun src/seed/operator.ts <email> "<password, at least 10 characters>"');
  process.exit(1);
}
const dbPath = process.env.DB_PATH ?? join(import.meta.dir, "..", "..", "data", "store.db");
mkdirSync(dirname(dbPath), { recursive: true });
const db = openDb(dbPath);
const existing = db.query("SELECT id, role FROM users WHERE email = ?").get(email.toLowerCase()) as any;
if (existing && existing.role !== "operator") {
  console.error("That email belongs to a store owner. Use a different email for the operator.");
  process.exit(1);
}
if (existing) {
  db.query("UPDATE users SET password_hash = ? WHERE id = ?").run(await hashPassword(password), existing.id);
  console.log(`Password updated for operator ${email}`);
} else {
  await createUser(db, { storeId: null, email, password, role: "operator" });
  console.log(`Operator ${email} created. Log in at https://${process.env.OPERATOR_HOST ?? "admin.localhost:3000"}/login`);
}
