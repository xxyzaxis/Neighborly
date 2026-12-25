import "./env";

const Outcome = await fetch(`${process.env.APP_URL ?? "http://localhost:3000"}/api/jobs`, { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
if (!Outcome.ok) throw new Error(`The jobs endpoint answered ${Outcome.status}. Check APP_URL and CRON_SECRET.`);
console.log(await Outcome.json());
