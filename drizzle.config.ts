import { defineConfig } from "drizzle-kit";

// Only used to generate SQL migrations from src/db/schema.ts.
// Migrations are applied with Wrangler: `npm run db:migrate:local` / `db:migrate:remote`.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./migrations",
});
