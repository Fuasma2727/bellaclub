import env from "@next/env";

env.loadEnvConfig(process.cwd());
const secret = process.env.CRON_SECRET?.trim();
if (!secret) throw new Error("CRON_SECRET is missing");

const response = await fetch("http://127.0.0.1:3000/api/wompi/reconcile", {
  method: "POST",
  headers: { Authorization: `Bearer ${secret}` },
  signal: AbortSignal.timeout(90_000),
});

console.log(new Date().toISOString(), response.status, await response.text());
if (!response.ok) process.exitCode = 1;
