import { createRequire } from "node:module";
import { setTimeout } from "node:timers/promises";
import { parseArgs } from "node:util";

const { values } = parseArgs({
	options: {
		"timeout-ms": { type: "string", default: "600000" },
		"interval-ms": { type: "string", default: "2000" },
	},
});
const timeout = Number(values["timeout-ms"]);
const interval = Number(values["interval-ms"]);
if (
	!Number.isSafeInteger(timeout) ||
	timeout < 1 ||
	!Number.isSafeInteger(interval) ||
	interval < 1
) {
	throw new Error("Positive timeout and interval values are required.");
}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const dbRequire = createRequire(
	new URL("../../packages/db/package.json", import.meta.url),
);
const { Client } = createRequire(dbRequire.resolve("@prisma/adapter-pg"))("pg");
const deadline = Date.now() + timeout;
const permanent = new Set(["28P01", "28000", "3D000", "3F000"]);
let attempts = 0;
let ready = false;
let code = "NOT_READY";
while (Date.now() < deadline) {
	attempts++;
	const remaining = Math.max(1, Math.min(5000, deadline - Date.now()));
	const client = new Client({
		connectionString: process.env.DATABASE_URL,
		connectionTimeoutMillis: remaining,
		query_timeout: remaining,
		statement_timeout: remaining,
	});
	try {
		await client.connect();
		await client.query("SELECT 1");
		ready = true;
	} catch (error) {
		code =
			typeof error?.code === "string" && /^[A-Z0-9_]+$/.test(error.code)
				? error.code
				: "NOT_READY";
	} finally {
		await client.end().catch(() => {});
	}
	if (ready || permanent.has(code)) break;
	await setTimeout(Math.max(0, Math.min(interval, deadline - Date.now())));
}
if (ready) {
	console.log(`Database ready after ${attempts} attempt(s).`);
} else {
	console.error(`Database readiness failed (${code}); attempts=${attempts}.`);
	process.exitCode = 1;
}
