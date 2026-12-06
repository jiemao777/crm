import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { resolveBunExecutable, root, testFiles } from "./test-files.mjs";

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

const pg = {
	...process.env,
	PGHOST: base.hostname,
	PGPORT: base.port,
	PGUSER: decodeURIComponent(base.username),
	PGPASSWORD: decodeURIComponent(base.password),
	PGDATABASE: "postgres",
};
function executeSql(sql) {
	execFileSync("psql", ["-X", "-q", "-v", "ON_ERROR_STOP=1", "-c", sql], {
		env: pg,
		stdio: "inherit",
	});
}
const specs = testFiles(true);
const wanted = new Set(process.argv.slice(2));
const selected = specs.filter(
	({ workspace, file }) =>
		!wanted.size ||
		wanted.has(path.posix.join(workspace, file.replaceAll("\\", "/"))),
);
if (!selected.length || (wanted.size && wanted.size !== selected.length))
	throw new Error("Unknown integration spec");
const bun = resolveBunExecutable();
const failed = [];
for (const { workspace, file } of selected.sort((a, b) =>
	a.file.localeCompare(b.file),
)) {
	const name = `crm_main_products_test_${randomUUID().replaceAll("-", "")}`;
	const connection = new URL(base);
	connection.pathname = `/${name}`;
	executeSql(`CREATE DATABASE "${name}" TEMPLATE "${template}"`);
	try {
		const useNode = workspace === "tools/local-runtime";
		const result = spawnSync(
			useNode ? process.execPath : bun,
			[useNode ? "--test" : "test", file],
			{
				cwd: path.join(root, workspace),
				env: {
					...process.env,
					DATABASE_URL: connection.href,
					OWNED_TEST_DATABASE: name,
				},
				stdio: "inherit",
			},
		);
		if (result.error) throw result.error;
		if (result.status !== 0) failed.push(path.join(workspace, file));
	} finally {
		executeSql(`DROP DATABASE "${name}" WITH (FORCE)`);
	}
}
console.log(`${selected.length} integration files, ${failed.length} failed`);
for (const file of failed) console.error(file);
process.exitCode = failed.length ? 1 : 0;
