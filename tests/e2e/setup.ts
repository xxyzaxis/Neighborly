import { execSync, spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

import { Pool } from "pg";

import { Base, DatabaseUrl, PaidBase, WebhookSecret } from "./settings";

async function Start(Folder: string, Url: string, Values: NodeJS.ProcessEnv) {
	const Port = new URL(Url).port;
	const LogFile = path.resolve(`storage/e2e/server-${Port}.log`);
	if (await fetch(Url).then(() => true, () => false)) throw new Error(`Port ${Port} is already in use. Stop the program that uses it and run the tests again.`);
	const Server = spawn(process.execPath, [path.join(Folder, "node_modules/next/dist/bin/next"), "start", "--port", Port, "--keepAliveTimeout", "65000"], { cwd: Folder, env: Values, stdio: ["ignore", "pipe", "pipe"] });
	const Log = createWriteStream(LogFile);
	Server.stdout.pipe(Log);
	Server.stderr.pipe(Log);
	const Closed = new Promise<void>((Resolve) => Server.once("exit", () => Resolve()));
	const Stop = () => {
		Server.kill("SIGTERM");
		return Closed;
	};
	const Deadline = Date.now() + 60_000;
	while (!(await fetch(`${Url}/api/health`).then((Answer) => Answer.ok, () => false))) {
		if (Server.exitCode !== null || Date.now() > Deadline) {
			await Stop();
			throw new Error(`The server on port ${Port} did not start.\n${readFileSync(LogFile, "utf8").slice(-3000)}`);
		}
		await new Promise((Resolve) => setTimeout(Resolve, 250));
	}
	return Stop;
}

export default async function Prepare() {
	const Folder = path.resolve(process.env.E2E_APP_DIR ?? ".");
	if (!existsSync(path.join(Folder, ".next/BUILD_ID"))) throw new Error(`There is no production build in ${Folder}. Run "npm run build" first, or set E2E_APP_DIR to a folder that has one.`);
	const Storage = path.resolve("storage/e2e");
	rmSync(Storage, { recursive: true, force: true });
	mkdirSync(Storage, { recursive: true });

	const Connection = new Pool({ connectionString: DatabaseUrl.replace(/[^/]+$/, "postgres"), max: 1 });
	await Connection.query("drop database if exists neighborly_e2e with (force)");
	await Connection.query("create database neighborly_e2e");
	await Connection.end();

	const Empty = Object.fromEntries(["CRON_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "APPLE_CLIENT_ID", "APPLE_CLIENT_SECRET", "SMTP_URL", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "ANTHROPIC_API_KEY", "APPLE_TEAM_ID", "ANDROID_CERT_FINGERPRINTS"].map((Name) => [Name, ""]));
	const Values: NodeJS.ProcessEnv = { ...process.env, ...Empty, DATABASE_URL: DatabaseUrl, APP_URL: Base, AUTH_SECRET: "only-used-by-the-e2e-run-0123456789", STORAGE_DIR: Storage, MAP_STYLE_URL: `${Base}/map-is-off`, MAP_STYLE_DARK_URL: `${Base}/map-is-off`, DEMO_MODE: "true", DEMO_MAIL: "true", INLINE_JOBS: "false", NEXT_TELEMETRY_DISABLED: "1" };
	execSync("npm run -s db:migrate && npm run -s db:seed", { cwd: Folder, env: Values, stdio: ["ignore", "ignore", "inherit"] });

	const Production: NodeJS.ProcessEnv = { ...Values, NODE_ENV: "production" };
	const Stops = [await Start(Folder, Base, Production)];
	try {
		Stops.push(await Start(Folder, PaidBase, { ...Production, STRIPE_SECRET_KEY: "sk_test_never_sent_anywhere", STRIPE_WEBHOOK_SECRET: WebhookSecret }));
	} catch (Caught) {
		await Stops[0]!();
		throw Caught;
	}
	return async () => {
		await Promise.all(Stops.map((Stop) => Stop()));
	};
}
