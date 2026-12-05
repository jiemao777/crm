import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { requireOwnedMailDatabase } from "./owned-mail-database";

type Fixture = {
	url: string;
	token: string;
	actors: string[];
	sessions: { cookieName: string; cookieValue: string }[];
};
export function mailFixture() {
	let child: ChildProcess | undefined;
	let stopped: Promise<void> | undefined;
	let fixture: Fixture | undefined;
	const secret = `http-fixture-${randomBytes(24).toString("hex")}`;
	return {
		async start(nextRoot?: string) {
			requireOwnedMailDatabase();
			let output = "";
			let errors = "";
			child = spawn(
				process.execPath,
				[
					fileURLToPath(
						new URL("../fixtures/mail-http-worker.ts", import.meta.url),
					),
				],
				{
					stdio: ["pipe", "pipe", "pipe"],
					env: {
						...process.env,
						MAIL_E2E_NEXT_DIR: nextRoot ?? "",
						MAIL_E2E_BROWSER: "",
						BETTER_AUTH_SECRET: secret,
						ALLOWED_SIGN_IN: "example.test",
						CREDENTIALS_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
						MAIL_SENDING_ENABLED: "true",
						MAIL_SEND_QUEUE_ENABLED: "false",
						CUSTOMER_NOTIFICATION_SMTP_HOST: "",
						AGENT_URL: "http://127.0.0.1:1",
					},
				},
			);
			child.stdout?.on("data", (value) => {
				output += String(value);
			});
			child.stderr?.on("data", (value) => {
				errors += String(value);
			});
			stopped = new Promise((resolve) => child?.once("exit", () => resolve()));
			for (let i = 0; i < 500; i++) {
				const ready = output
					.split("\n")
					.find((line) => line.startsWith('{"event":"ready"'));
				if (ready) {
					fixture = JSON.parse(ready);
					return;
				}
				if (child.exitCode !== null)
					throw new Error(`Fixture exited: ${errors.slice(-1000)}`);
				await Bun.sleep(40);
			}
			throw new Error("Mail fixture startup timed out.");
		},
		get secret() {
			return secret;
		},
		get current() {
			if (!fixture) throw new Error("Mail fixture is not ready.");
			return fixture;
		},
		async rpc<T>(
			name: string,
			input?: object,
			mutation = false,
			actor = 0,
		): Promise<{ status: number; data: T }> {
			if (!fixture) throw new Error("Mail fixture is not ready.");
			const session = fixture.sessions[actor];
			if (!session) throw new Error("Missing fixture session.");
			const response = await fetch(
				`${fixture.url}/api/trpc/${name}${!mutation && input ? `?input=${encodeURIComponent(JSON.stringify(input))}` : ""}`,
				{
					method: mutation ? "POST" : "GET",
					headers: {
						cookie: `${session.cookieName}=${session.cookieValue}`,
						"content-type": "application/json",
					},
					...(mutation ? { body: JSON.stringify(input) } : {}),
				},
			);
			const value = (await response.json()) as { result?: { data: T } };
			return { status: response.status, data: value.result?.data as T };
		},
		async file(path: string, actor = 0) {
			if (!fixture || !path.startsWith("/"))
				throw new Error("Invalid fixture file request.");
			const session = fixture.sessions[actor];
			if (!session) throw new Error("Missing fixture session.");
			return fetch(`${fixture.url}${path}`, {
				headers: { cookie: `${session.cookieName}=${session.cookieValue}` },
				redirect: "manual",
			});
		},
		async stop() {
			if (!child || !stopped) return;
			child.stdin?.write("stop\n");
			const clean = await Promise.race([
				stopped.then(() => true),
				Bun.sleep(10000).then(() => false),
			]);
			if (!clean) {
				child.kill("SIGKILL");
				throw new Error("Mail fixture failed to cleanly stop.");
			}
		},
	};
}
