process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://neighborly:neighborly@localhost:5432/neighborly_test";
process.env.AUTH_SECRET ??= "test-secret-that-is-long-enough-to-pass";
process.env.STORAGE_DIR = "./storage/test";
process.env.APP_URL ??= "http://localhost:3000";
