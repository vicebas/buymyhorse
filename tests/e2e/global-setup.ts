import bcrypt from "bcrypt";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";

export default async function globalSetup() {
  const email = process.env.E2E_BUYER_EMAIL;
  const password = process.env.E2E_BUYER_PASSWORD;

  if (!email || !password) {
    throw new Error("E2E_BUYER_EMAIL and E2E_BUYER_PASSWORD are required.");
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required for E2E setup.");
  }

  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  try {
    await pool.query(
      `INSERT INTO "User" ("id", "email", "name", "password", "role", "emailVerified", "updatedAt")
       VALUES ($1, $2, $3, $4, 'BUYER', NOW(), NOW())
       ON CONFLICT ("email") DO UPDATE SET
         "name" = EXCLUDED."name",
         "password" = EXCLUDED."password",
         "role" = EXCLUDED."role",
         "emailVerified" = EXCLUDED."emailVerified",
         "updatedAt" = NOW()`,
      [randomUUID(), email, "E2E Buyer", await bcrypt.hash(password, 10)],
    );
  } finally {
    await pool.end();
  }
}
