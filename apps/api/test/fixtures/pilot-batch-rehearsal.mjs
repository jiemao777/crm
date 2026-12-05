import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { auditPilotItems } from "./pilot-preflight.mjs";

if (
	!isOwnedTestDatabase() ||
	process.env.MAIL_SENDING_ENABLED !== "false" ||
	process.env.MAIL_SEND_QUEUE_ENABLED !== "false"
)
	throw new Error("Runner-owned mail fixture required");
const [operation, file] = process.argv.slice(2);
const plan = JSON.parse(await readFile(file, "utf8"));
const { items, planHash } = plan;
const hash = (text) => createHash("sha256").update(text).digest("hex");
const first = items[0];
if (
	!first ||
	hash(JSON.stringify(items)) !== planHash ||
	items.some((item) =>
		["batchId", "actorId", "recipientId", "sourceAccountId"].some(
			(key) => item[key] !== first[key],
		),
	)
)
	throw new Error("Invalid synthetic plan");
const require = createRequire(
	new URL("../../../../packages/db/package.json", import.meta.url),
);
const { Client } = createRequire(require.resolve("@prisma/adapter-pg"))("pg");
const db = new Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
async function preflight() {
	await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
	try {
		const result = await auditPilotItems(
			db,
			items,
			first.actorId,
			first.recipientId,
			first.sourceAccountId,
			first.batchId,
			planHash,
		);
		return {
			checked: result.rows.length,
			invalid: result.invalid.length,
			alreadyRecorded: result.alreadyRecorded,
		};
	} finally {
		await db.query("ROLLBACK");
	}
}
async function recorded() {
	const { rows } = await db.query(
		'SELECT COUNT(*)::int AS count FROM "accessAudit" WHERE action=$1 AND "actorId"=$2 AND "after"->>\'batchId\'=$3',
		["mail.distribute.pilot", first.actorId, first.batchId],
	);
	return rows[0].count;
}
const cli = fileURLToPath(
	new URL("../../scripts/pilot-distribution-rehearsal.ts", import.meta.url),
);
async function batch(limit, interrupt) {
	const lock = new Client({ connectionString: process.env.DATABASE_URL });
	await lock.connect();
	let child;
	try {
		const { rows } = await lock.query(
			"SELECT pg_try_advisory_lock(hashtext($1)) AS held",
			[first.batchId],
		);
		if (!rows[0].held) throw new Error("Batch lock is already held");
		child = spawn(process.execPath, [cli, "run", file, String(limit)], {
			stdio: ["ignore", "pipe", "pipe"],
		});
		const stop = () => child.kill();
		lock.once("end", stop);
		lock.once("error", stop);
		let output = "",
			diagnostics = "";
		child.stdout.on("data", (chunk) => {
			output += chunk;
		});
		child.stderr.on("data", (chunk) => {
			diagnostics += chunk;
		});
		const completed = new Promise((resolve, reject) => {
			child.once("error", reject);
			child.once("close", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
		});
		try {
			if (interrupt) {
				const deadline = Date.now() + 30_000;
				while ((await recorded()) < 5) {
					if (child.exitCode !== null || Date.now() >= deadline)
						throw new Error("Batch did not reach interruption point");
					await delay(30);
				}
				await lock.end();
				const exit = await completed;
				if (exit === 0)
					throw new Error("Lock loss did not interrupt the batch");
				return exit;
			}
			if ((await completed) !== 0) throw new Error(diagnostics.slice(-1000));
			return JSON.parse(output).results;
		} finally {
			lock.off("end", stop);
			lock.off("error", stop);
			if (child.exitCode === null && child.signalCode === null) child.kill();
			await completed;
		}
	} finally {
		await lock.end();
	}
}
try {
	let result;
	if (operation === "check") {
		result = await preflight();
	} else if (operation === "resume") {
		const { rows } = await db.query(
			'SELECT current_database() AS name, (SELECT slug FROM organization WHERE id=$1) AS slug, (SELECT email FROM "mailboxAccount" WHERE id=$2) AS email',
			["workspace", first.sourceAccountId],
		);
		if (
			rows[0].name !== process.env.OWNED_TEST_DATABASE ||
			rows[0].slug !== plan.slug ||
			rows[0].email !== plan.mailboxEmail ||
			hash(plan.preview) !== plan.previewHash ||
			items.length !== 254
		)
			throw new Error("Invalid rehearsal identity");
		const interruptedExit = await batch(200, true);
		const interruptedAt = await recorded();
		if (interruptedAt < 5 || interruptedAt >= 200)
			throw new Error("Invalid interrupted count");
		const resumed = await batch(200, false);
		const final = await batch(items.length, false);
		const count = (rows, status) =>
			rows.filter((row) => row.status === status).length;
		if (
			count(resumed, "already_recorded") !== interruptedAt ||
			count(resumed, "created") !== 200 - interruptedAt ||
			count(final, "already_recorded") !== 200 ||
			count(final, "created") !== items.length - 200
		)
			throw new Error("Batch resume mismatch");
		result = {
			counts: {
				already_recorded: interruptedAt,
				created: items.length - interruptedAt,
			},
			total: items.length,
			isolated: true,
			interruptedAt,
			interruptedExit,
		};
	} else throw new Error("Unknown rehearsal operation");
	process.stdout.write(JSON.stringify(result));
} finally {
	await db.end();
}
