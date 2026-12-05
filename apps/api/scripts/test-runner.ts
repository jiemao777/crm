import { existsSync, readFileSync } from "node:fs";
import net from "node:net";
import { join } from "node:path";
import { Glob } from "bun";
import { requireOwnedMailDatabase } from "../test/support/owned-mail-database";

type Mode = "all" | "unit" | "integration";

const mode = (process.argv[2] ?? "all") as Mode;
const scope = process.argv[3] ?? "all";
const requestedSpec = process.argv[4]?.replaceAll("\\", "/");
if (
	!["all", "unit", "integration"].includes(mode) ||
	!["all", "customer-mail"].includes(scope)
) {
	console.error(
		`usage: bun scripts/test-runner.ts [all|unit|integration] [all|customer-mail] [spec]`,
	);
	process.exit(2);
}

const root = join(import.meta.dir, "..");
const specs = [...new Glob("test/**/*.spec.ts").scanSync({ cwd: root })]
	.map((file) => file.replaceAll("\\", "/"))
	.filter((file) => scope === "all" || customerMailSpec(file))
	.sort();

function isIntegration(file: string): boolean {
	return (
		/\.(integration|e2e)\.spec\.ts$/.test(file) ||
		file === "test/customer-recycle-http.spec.ts"
	);
}

function customerMailSpec(file: string): boolean {
	const name = file.slice("test/".length);
	return (
		/^(customer-|mail-|mailbox-|zoho-|gmail-|owned-mail-database\.|quotation-mail-document\.)/.test(
			name,
		) &&
		!/^customer-(main-products|export-products-artifact|communication-analytics|communication-report)\./.test(
			name,
		)
	);
}

const integration = specs.filter(isIntegration);
const unit = specs.filter((file) => !isIntegration(file));
if (
	requestedSpec &&
	!(
		mode === "unit" ? unit : mode === "integration" ? integration : specs
	).includes(requestedSpec)
) {
	console.error(
		"The requested spec is not in the selected scope and test mode.",
	);
	process.exit(2);
}

function databaseUrl(): string | undefined {
	if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
	const envFile = join(import.meta.dir, "..", "..", "..", ".env");
	if (!existsSync(envFile)) return undefined;
	const line = readFileSync(envFile, "utf8")
		.split("\n")
		.find((entry) => entry.startsWith("DATABASE_URL="));
	return line
		?.slice("DATABASE_URL=".length)
		.trim()
		.replace(/^["']|["']$/g, "");
}

function probeDatabase(): Promise<boolean> {
	const url = databaseUrl();
	if (!url) return Promise.resolve(false);
	let host = "localhost";
	let port = 5432;
	try {
		const parsed = new URL(url);
		host = parsed.hostname;
		port = Number(parsed.port) || 5432;
	} catch {
		return Promise.resolve(false);
	}
	return new Promise((resolve) => {
		const socket = net.connect({ host, port });
		const done = (ok: boolean) => {
			socket.destroy();
			resolve(ok);
		};
		socket.once("connect", () => done(true));
		socket.once("error", () => done(false));
		socket.setTimeout(750, () => done(false));
	});
}

function run(files: string[]): number {
	let exitCode = 0;
	for (const batch of batches(files)) {
		const result = Bun.spawnSync(["bun", "test", ...batch], {
			cwd: root,
			stdout: "inherit",
			stderr: "inherit",
		});
		const code = result.exitCode ?? 1;
		if (code !== 0) exitCode = code;
	}
	return exitCode;
}

function batches(files: string[]): string[][] {
	const limit = 6000;
	const result: string[][] = [];
	let current: string[] = [];
	let length = 0;
	for (const file of files) {
		if (current.length > 0 && length + file.length + 1 > limit) {
			result.push(current);
			current = [];
			length = 0;
		}
		current.push(file);
		length += file.length + 1;
	}
	if (current.length > 0) result.push(current);
	return result;
}

if (mode !== "unit") {
	try {
		requireOwnedMailDatabase({ ...process.env, DATABASE_URL: databaseUrl() });
		if (process.env.MAIL_SENDING_ENABLED !== "false")
			throw new Error("Integration parent mail sending must be disabled");
	} catch {
		console.error(
			"Integration tests require a runner-owned isolated database and matching OWNED_TEST_DATABASE, with parent mail sending, synchronization and Agent background work disabled. Preview and preserved databases will not be used.",
		);
		process.exit(1);
	}
}

const dbUp = mode === "unit" ? false : await probeDatabase();
const skipIntegration =
	!dbUp && !process.env.CI && integration.length > 0 && mode !== "unit";

if (skipIntegration) {
	console.log(
		`Skipping ${integration.length} integration specs: the runner-owned Postgres database is unreachable. ` +
			"Restore the isolated test service and rerun with the same owned database configuration.",
	);
}

if (mode === "integration" && !dbUp) {
	console.error(
		"Integration specs need the runner-owned isolated Postgres database to be reachable.",
	);
	process.exit(1);
}

const files = requestedSpec
	? [requestedSpec]
	: mode === "unit"
		? unit
		: mode === "integration"
			? integration
			: dbUp || process.env.CI
				? specs
				: unit;

process.exit(run(files));
