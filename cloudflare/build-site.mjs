import { execFileSync, spawn } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";

const Here = import.meta.dirname;
const Out = path.join(Here, "out/site");
const Port = process.env.SITE_PORT ?? "8798";
rmSync(Out, { recursive: true, force: true });
const Server = spawn("node", [path.join(Here, "dev.mjs"), "--no-site"], { env: { ...process.env, PORT: Port, STATE: path.join(Here, "out/state-site") }, stdio: ["ignore", "pipe", "inherit"] });
try {
	await new Promise((Resolve, Reject) => {
		Server.stdout.on("data", (Text) => String(Text).includes("Ready") && Resolve());
		Server.on("exit", () => Reject(new Error("The local version did not start.")));
	});
	execFileSync("node", ["scripts/site.mjs"], { cwd: path.resolve(Here, ".."), env: { ...process.env, BASE_URL: `http://localhost:${Port}`, SITE_OUT: Out }, stdio: "inherit" });
} finally {
	Server.removeAllListeners("exit");
	Server.kill();
	rmSync(path.join(Here, "out/state-site"), { recursive: true, force: true });
}
