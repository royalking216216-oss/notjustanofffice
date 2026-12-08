import { Pool } from "pg"

const globalForDb = globalThis as typeof globalThis & { pgPool?: Pool }

export const pool = globalForDb.pgPool ?? new Pool({ connectionString: process.env.DATABASE_URL, max: 5 })

if (process.env.NODE_ENV !== "production") globalForDb.pgPool = pool
