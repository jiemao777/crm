import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseEnv } from "node:util";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const buildDirectory = ".next-task-i-placeholder-fixture";
const stateDirectory = path.resolve(process.env.OWNED_STATE_DIR ?? path.join(root, ".scratch", "owned-verification"));
const appPort = Number(process.env.OWNED_APP_PORT ?? 3300);
const apiPort = Number(process.env.OWNED_API_PORT ?? 3301);
const bun = process.env.BUN_PATH ?? "bun";
const loopback = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

function fail(message) {
	throw new Error(message);
}
function rootValues() {
	const file = path.join(root, ".env");
	return fs.existsSync(file) ? parseEnv(fs.readFileSync(file, "utf8")) : {};
}
function sourceDatabase() {
	const value = process.env.DATABASE_URL ?? rootValues().DATABASE_URL;
	if (!value) fail("DATABASE_URL is required as the schema source.");
	const source = new URL(value);
	if (!loopback.has(source.hostname)) fail("The schema source must be a local database.");
	return source;
}
function targetServer() {
	const source = sourceDatabase();
	const port = process.env.OWNED_PG_PORT;
	if (!port) fail("OWNED_PG_PORT must name a separate local Postgres server for owned databases.");
	const target = new URL(source);
	target.hostname = process.env.OWNED_PG_HOST ?? source.hostname;
	target.port = port;
	if (!loopback.has(target.hostname)) fail("Owned databases must live on a local server.");
	if (target.hostname === source.hostname && target.port === source.port)
		fail("OWNED_PG_PORT must differ from the working database server.");
	return target;
}
function databaseUrl(database) {
	const target = targetServer();
	target.pathname = `/${database}`;
	return target;
}
function pg(name, args) {
	const source = sourceDatabase();
	const executable = process.env.OWNED_PG_BIN ? path.join(process.env.OWNED_PG_BIN, name) : name;
	const result = spawnSync(executable, args, {
		env: { ...process.env, PGPASSWORD: decodeURIComponent(source.password) },
		windowsHide: true,
		encoding: "utf8",
		maxBuffer: 32 * 1024 * 1024,
	});
	if (result.error || result.status !== 0)
		fail(`${name} failed: ${(result.stderr || result.error?.message || "").slice(0, 400)}`);
	return result.stdout;
}
function stateFile(name) {
	if (!/^[a-z0-9]{1,20}$/.test(name ?? "")) fail("Use a short lower-case name such as c14.");
	return path.join(stateDirectory, `${name}.json`);
}
function readState(name) {
	const file = stateFile(name);
	if (!fs.existsSync(file)) fail(`No owned database named ${name}.`);
	const state = JSON.parse(fs.readFileSync(file, "utf8"));
	if (!new RegExp(`^crm_owned_${name}_[a-f0-9]{32}$`).test(state.database)) fail("Owned database lineage required.");
	return state;
}
function listening(port) {
	return new Promise((resolve) => {
		const socket = net.connect({ host: "127.0.0.1", port });
		socket.setTimeout(1000);
		socket.once("connect", () => { socket.destroy(); resolve(true); });
		socket.once("error", () => { socket.destroy(); resolve(false); });
		socket.once("timeout", () => { socket.destroy(); resolve(false); });
	});
}
async function withClient(state, operation) {
	const require = createRequire(path.join(root, "packages/db/package.json"));
	const { Client } = createRequire(require.resolve("@prisma/adapter-pg"))("pg");
	const client = new Client({ connectionString: databaseUrl(state.database).toString() });
	await client.connect();
	try {
		return await operation(client);
	} finally {
		await client.end();
	}
}
function runtimeEnvironment(state) {
	return {
		...process.env,
		...rootValues(),
		DATABASE_URL: databaseUrl(state.database).toString(),
		API_URL: `http://127.0.0.1:${apiPort}`,
		BETTER_AUTH_URL: `http://127.0.0.1:${apiPort}`,
		NEXT_PUBLIC_API_URL: `http://127.0.0.1:${apiPort}`,
		APP_URL: `http://127.0.0.1:${appPort}`,
		AGENT_URL: "http://127.0.0.1:9",
		AGENT_BRIDGE_SECRET: "",
		AGENT_BACKGROUND_TASKS_ENABLED: "false",
		MAIL_SENDING_ENABLED: "false",
		MAIL_SEND_QUEUE_ENABLED: "false",
		MAIL_AUTO_SYNC_ENABLED: "false",
		GOOGLE_CLIENT_ID: "",
		GOOGLE_CLIENT_SECRET: "",
		BLOB_READ_WRITE_TOKEN: "",
		REDIS_URL: "",
		CUSTOMER_NOTIFICATION_SMTP_HOST: "",
		MAIL_IMPORT_STORAGE_DIR: path.join(stateDirectory, "mail-imports"),
		CUSTOMER_EXPORT_STORAGE_DIR: "",
		CUSTOMER_DOCUMENT_STORAGE_DIR: "",
		CUSTOMER_EXPORT_QUEUE_ENABLED: "false",
		NEXT_TELEMETRY_DISABLED: "1",
		OWNED_API_PORT: String(apiPort),
	};
}

const commands = {
	async build() {
		const log = path.join(stateDirectory, "app-build.log");
		fs.mkdirSync(stateDirectory, { recursive: true });
		const output = fs.openSync(log, "w");
		const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "build"], {
			cwd: path.join(root, "apps/app"),
			env: {
				...process.env,
				API_URL: `http://127.0.0.1:${apiPort}`,
				NEXT_PUBLIC_API_URL: `http://127.0.0.1:${apiPort}`,
				APP_BUILD_DIR: buildDirectory,
				NODE_OPTIONS: "--max-old-space-size=4096",
				NEXT_TELEMETRY_DISABLED: "1",
			},
			windowsHide: true,
			stdio: ["ignore", output, output],
		});
		const code = await new Promise((resolve, reject) => { child.once("error", reject); child.once("close", resolve); });
		fs.closeSync(output);
		if (code !== 0) fail(`Build failed; see ${log}`);
		const buildId = fs.readFileSync(path.join(root, "apps/app", buildDirectory, "BUILD_ID"), "utf8").trim();
		fs.writeFileSync(path.join(stateDirectory, "build.json"), JSON.stringify({ buildId, apiPort, builtAt: new Date().toISOString() }, null, 2));
		return { built: buildDirectory, buildId, apiPort };
	},
	async create(name, ...options) {
		const file = stateFile(name);
		if (fs.existsSync(file)) fail(`Owned database ${name} already exists; clean it up first.`);
		const seedFlag = options.indexOf("--seed");
		const seedPath = seedFlag >= 0 ? path.resolve(options[seedFlag + 1] ?? fail("--seed needs a module path.")) : null;
		if (seedPath && !fs.existsSync(seedPath)) fail(`Seed module not found: ${seedPath}`);
		const source = sourceDatabase();
		const target = targetServer();
		const token = randomUUID().replaceAll("-", "");
		const database = `crm_owned_${name}_${token}`;
		const state = { name, database, token, userId: `owned-owner-${token}`, email: `owned-owner-${token}@example.test`, password: randomUUID() + randomUUID(), slug: `owned-${name}`, createdAt: new Date().toISOString() };
		fs.mkdirSync(stateDirectory, { recursive: true });
		fs.writeFileSync(file, JSON.stringify(state, null, 2));
		const schema = path.join(stateDirectory, `${database}.sql`);
		const connection = ["-h", target.hostname, "-p", target.port, "-U", decodeURIComponent(target.username)];
		try {
			pg("pg_dump", ["-h", source.hostname, "-p", source.port, "-U", decodeURIComponent(source.username), "-d", source.pathname.slice(1), "--schema-only", "--no-owner", "--no-acl", "-f", schema]);
			pg("psql", [...connection, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", `CREATE DATABASE "${database}"`]);
			pg("psql", [...connection, "-d", database, "-v", "ON_ERROR_STOP=1", "-q", "-f", schema]);
		} finally {
			fs.rmSync(schema, { force: true });
		}
		const apiRequire = createRequire(path.join(root, "apps/api/package.json"));
		const { hashPassword } = await import(pathToFileURL(apiRequire.resolve("better-auth/crypto")).href);
		const extra = await withClient(state, async (client) => {
			await client.query("BEGIN");
			try {
				await client.query('INSERT INTO organization(id,name,slug,"createdAt",metadata,website) VALUES($1,$2,$3,now(),$4,$5)', ["workspace", `Owned ${name}`, state.slug, JSON.stringify({ onboardedAt: new Date().toISOString() }), "example.test"]);
				await client.query('INSERT INTO "appSetting"(id,"researchProviderKind","updatedAt") VALUES($1,$2,now())', ["app", "tavily"]);
				await client.query('INSERT INTO "user"(id,name,email,"emailVerified","updatedAt") VALUES($1,$2,$3,true,now())', [state.userId, "Owned owner", state.email]);
				await client.query('INSERT INTO member(id,"userId","organizationId",role,"createdAt") VALUES($1,$1,$2,\'owner\',now())', [state.userId, "workspace"]);
				await client.query('INSERT INTO account(id,"accountId","userId","providerId",password,"updatedAt") VALUES($1,$1,$1,\'credential\',$2,now())', [state.userId, await hashPassword(state.password)]);
				const seeded = seedPath
					? await (await import(pathToFileURL(seedPath).href)).default({ query: (sql, values) => client.query(sql, values), state, hashPassword })
					: {};
				await client.query("COMMIT");
				return seeded ?? {};
			} catch (error) {
				await client.query("ROLLBACK");
				throw error;
			}
		});
		const next = { ...state, ...extra, name, database, token };
		fs.writeFileSync(file, JSON.stringify(next, null, 2));
		return { created: database, slug: state.slug, seeded: Boolean(seedPath) };
	},
	async url(name) {
		return databaseUrl(readState(name).database).toString();
	},
	async start(name) {
		const state = readState(name);
		const build = path.join(stateDirectory, "build.json");
		if (!fs.existsSync(build)) fail("Run build first.");
		const built = JSON.parse(fs.readFileSync(build, "utf8"));
		const current = fs.readFileSync(path.join(root, "apps/app", buildDirectory, "BUILD_ID"), "utf8").trim();
		if (built.buildId !== current || built.apiPort !== apiPort) fail("The owned build does not match OWNED_API_PORT; rebuild.");
		if (fs.existsSync(path.join(stateDirectory, "pids.json"))) fail("Owned services are already recorded as running; stop them first.");
		for (const port of [appPort, apiPort]) if (await listening(port)) fail(`Port ${port} is occupied.`);
		const environment = runtimeEnvironment(state);
		const launch = (service, executable, args, cwd, extra) => {
			const log = fs.openSync(path.join(stateDirectory, `${name}-${service}.log`), "a");
			const child = spawn(executable, args, { cwd, env: { ...environment, ...extra }, windowsHide: true, detached: true, stdio: ["ignore", log, log] });
			child.unref();
			fs.closeSync(log);
			return child.pid;
		};
		const api = launch("api", bun, [path.join(root, "tools/local-runtime/owned-api.ts")], path.join(root, "apps/api"), { NODE_ENV: "test" });
		const app = launch("app", process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(appPort)], path.join(root, "apps/app"), { NODE_ENV: "production", APP_BUILD_DIR: buildDirectory, NODE_OPTIONS: "--max-old-space-size=4096" });
		fs.writeFileSync(path.join(stateDirectory, "pids.json"), JSON.stringify({ name, api, app, startedAt: new Date().toISOString() }, null, 2));
		const started = Date.now();
		while (Date.now() - started < 120000) {
			if ((await listening(apiPort)) && (await listening(appPort)))
				return { started: name, url: `http://127.0.0.1:${appPort}/${state.slug}`, api, app };
			await new Promise((resolve) => setTimeout(resolve, 1000));
		}
		fail(`Owned services did not start; see ${stateDirectory}.`);
	},
	async status() {
		return { app: await listening(appPort), api: await listening(apiPort), running: fs.existsSync(path.join(stateDirectory, "pids.json")) };
	},
	async stop() {
		const file = path.join(stateDirectory, "pids.json");
		if (!fs.existsSync(file)) return { stopped: false, reason: "nothing recorded" };
		const owned = JSON.parse(fs.readFileSync(file, "utf8"));
		for (const pid of [owned.api, owned.app]) {
			try {
				if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
				else process.kill(-pid, "SIGTERM");
			} catch {}
		}
		await new Promise((resolve) => setTimeout(resolve, 1500));
		const result = { app: await listening(appPort), api: await listening(apiPort) };
		if (result.app || result.api) fail("Owned services are still listening.");
		fs.unlinkSync(file);
		return { stopped: true };
	},
	async fill(name, session, ref, field) {
		const state = readState(name);
		if (!/^[a-z0-9-]+$/.test(session ?? "") || !/^@e\d+$/.test(ref ?? "") || !["email", "password"].includes(field)) fail("Usage: fill <name> <bsk-session> <@ref> <email|password>");
		const result = spawnSync(process.env.BSK_PATH ?? "bsk", ["fill", ref, "--value", state[field], "--session", session, "--json"], { windowsHide: true, encoding: "utf8" });
		if (result.status !== 0) fail("Browser fill failed.");
		return { filled: field };
	},
	async cleanup(name) {
		const state = readState(name);
		if (fs.existsSync(path.join(stateDirectory, "pids.json")) && JSON.parse(fs.readFileSync(path.join(stateDirectory, "pids.json"), "utf8")).name === name) fail("Stop the owned services first.");
		const target = targetServer();
		const connection = ["-h", target.hostname, "-p", target.port, "-U", decodeURIComponent(target.username)];
		pg("psql", [...connection, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", `DROP DATABASE IF EXISTS "${state.database}" WITH (FORCE)`]);
		const remaining = pg("psql", [...connection, "-d", "postgres", "-At", "-c", `SELECT count(*) FROM pg_database WHERE datname='${state.database}'`]).trim();
		if (remaining !== "0") fail("Owned database cleanup could not be verified.");
		fs.unlinkSync(stateFile(name));
		return { dropped: state.database, cleanupVerified: true };
	},
};

const [command, ...rest] = process.argv.slice(2);
if (!commands[command]) {
	process.stderr.write("Usage: owned-verification.mjs <build|create|url|start|status|stop|fill|cleanup> [name] [...]\n");
	process.exit(2);
}
try {
	const result = await commands[command](...rest);
	process.stdout.write(`${typeof result === "string" ? result : JSON.stringify(result)}\n`);
} catch (error) {
	process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
	process.exit(1);
}

