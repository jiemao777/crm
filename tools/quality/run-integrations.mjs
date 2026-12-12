import { randomUUID } from "node:crypto";
import path from "node:path";
import { SQL, spawn } from "bun";
import { root, testFiles } from "./test-files.mjs";

const base = new URL(process.env.DATABASE_URL ?? "");
const template = base.pathname.slice(1);
if (
	!["postgres:", "postgresql:"].includes(base.protocol) ||
	base.search !== "" ||
	base.hostname !== "127.0.0.1" ||
	base.port !== "55441" ||
	!/^crm_main_products_test_[a-f0-9]{32}$/.test(template) ||
	template !== process.env.OWNED_TEST_DATABASE ||
	[
		"MAIL_SENDING_ENABLED",
		"MAIL_SEND_QUEUE_ENABLED",
		"MAIL_AUTO_SYNC_ENABLED",
		"AGENT_BACKGROUND_TASKS_ENABLED",
	].some((key) => process.env[key] !== "false")
)
	throw new Error(
		"A runner-owned isolated database and disabled mail and background jobs are required",
	);

const specs = testFiles(true);
const wanted = new Set(
	process.argv
		.slice(2)
		.map((file) => path.posix.normalize(file.replaceAll("\\", "/"))),
);
const selected = specs.filter(
	({ workspace, file }) =>
		!wanted.size ||
		wanted.has(path.posix.join(workspace, file.replaceAll("\\", "/"))),
);
if (!selected.length || (wanted.size && wanted.size !== selected.length))
	throw new Error("Unknown integration spec");
const sql = new SQL({
	url: new URL("/postgres", base).href,
	database: "postgres",
	max: 1,
	prepare: false,
});
const failed = [];
try {
	for (const { workspace, file } of selected.sort((a, b) =>
		a.file.localeCompare(b.file),
	)) {
		const name = `crm_main_products_test_${randomUUID().replaceAll("-", "")}`;
		const connection = new URL(base);
		connection.pathname = `/${name}`;
		await sql`CREATE DATABASE ${sql(name)} TEMPLATE ${sql(template)}`;
		try {
			const useNode = workspace === "tools/local-runtime";
			const child = spawn(
				[...(useNode ? ["node", "--test"] : [process.execPath, "test"]), file],
				{
					cwd: path.join(root, workspace),
					env: {
						...process.env,
						DATABASE_URL: connection.href,
						PGDATABASE: name,
						OWNED_TEST_DATABASE: name,
					},
					stdin: "ignore",
					stdout: "inherit",
					stderr: "inherit",
				},
			);
			const timer = setTimeout(() => {
				console.error(
					`Integration test timed out after 10 minutes: ${workspace}/${file}`,
				);
				child.kill("SIGKILL");
			}, 10 * 60_000);
			try {
				if ((await child.exited) !== 0) failed.push(path.join(workspace, file));
			} finally {
				clearTimeout(timer);
			}
		} finally {
			await sql`DROP DATABASE ${sql(name)} WITH (FORCE)`;
		}
	}
} finally {
	await sql.close();
}
console.log(`${selected.length} integration files, ${failed.length} failed`);
for (const file of failed) console.error(file);
process.exitCode = failed.length ? 1 : 0;
