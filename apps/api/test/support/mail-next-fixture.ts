import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { requireOwnedMailDatabase } from "./owned-mail-database";
export async function startMailNext(
	nextRoot: string,
	apiUrl: string,
	secret: string,
	cookie: string,
) {
	requireOwnedMailDatabase();
	const sibling = fileURLToPath(new URL("../../../app", import.meta.url));
	const staged =
		resolve(nextRoot) === resolve(sibling) &&
		!existsSync(resolve(nextRoot, "../../.env"));
	const legacyRoots = [
		"F:/AIcrm/.scratch/mail-e2e/apps/app",
		"F:/AIcrm-mail-full-check/apps/app",
	];
	if (
		!staged &&
		!legacyRoots.some((root) => resolve(root) === resolve(nextRoot))
	)
		throw new Error("Explicit isolated staged Next root required");
	const server = createServer();
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const address = server.address();
	if (!address || typeof address === "string")
		throw new Error("Missing Next fixture port");
	await new Promise<void>((resolve) => server.close(() => resolve()));
	const host = `127.77.${randomBytes(1)[0]}.${1 + ((randomBytes(1)[0] ?? 0) % 254)}`;
	const url = `http://${host}:${address.port}`;
	const child: ChildProcess = spawn(
		"node",
		[
			"node_modules/next/dist/bin/next",
			"dev",
			"--turbopack",
			"--disable-source-maps",
			"--hostname",
			host,
			"--port",
			String(address.port),
		],
		{
			cwd: nextRoot,
			stdio: ["ignore", "pipe", "pipe"],
			env: {
				...process.env,
				NODE_ENV: "development",
				NODE_OPTIONS: "--max-old-space-size=1536",
				RAYON_NUM_THREADS: "2",
				APP_BUILD_DIR:
					process.env.APP_BUILD_DIR || `.next-mail-e2e-${address.port}`,
				TURBOPACK: "1",
				BETTER_AUTH_SECRET: secret,
				ALLOWED_SIGN_IN: "example.test",
				API_URL: apiUrl,
				APP_URL: url,
				NEXT_TELEMETRY_DISABLED: "1",
			},
		},
	);
	let logs = "";
	const directory =
		process.env.MAIL_E2E_ARTIFACTS || join(tmpdir(), "aicrm-mail-full-check");
	mkdirSync(directory, { recursive: true });
	const logPath = join(directory, `next-${address.port}.log`);
	writeFileSync(logPath, "");
	function record(value: unknown) {
		logs += String(value);
		writeFileSync(logPath, logs);
	}
	child.stdout?.on("data", record);
	child.stderr?.on("data", record);
	const stopped = new Promise<void>((done) =>
		child.once("close", () => done()),
	);
	async function stop() {
		if (child.pid && child.exitCode === null && child.signalCode === null) {
			if (process.platform === "win32")
				spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
					stdio: "ignore",
				});
			else child.kill("SIGTERM");
		}
		await stopped;
	}

	try {
		const deadline = Date.now() + 60000;
		while (Date.now() < deadline) {
			if (child.exitCode !== null)
				throw new Error(`Next exited: ${logs.slice(-1400)}`);
			try {
				if (
					(
						await fetch(`${url}/api/trpc/google.drafts`, {
							headers: { cookie },
							signal: AbortSignal.timeout(4000),
						})
					).ok
				)
					return { url, stop };
			} catch {}
			await Bun.sleep(400);
		}
		throw new Error(`Next startup timeout: ${logs.slice(-1400)}`);
	} catch (error) {
		await stop();
		throw error;
	}
}
