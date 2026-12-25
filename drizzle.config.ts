import { defineConfig } from "drizzle-kit";

export default defineConfig({
	dialect: "postgresql",
	schema: "./src/server/schema.ts",
	out: "./drizzle",
	casing: "snake_case",
	dbCredentials: { url: process.env.DATABASE_URL ?? "postgres://neighborly:neighborly@localhost:5432/neighborly" },
});
