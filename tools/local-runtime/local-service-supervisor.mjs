import fs from "node:fs";
import { spawn } from "node:child_process";

export function superviseService({ name, executable, args, cwd, env, logPath, onState, retryBaseMs = 2000 }) {
	let child;
	let timer;
	let stopped = false;
	let failures = 0;
	let stopping;
	const record = (event, details = {}) => onState({ service: name, event, at: new Date().toISOString(), ...details });
	function launch() {
		if (stopped) return;
		const started = Date.now();
		const log = fs.openSync(logPath, "a");
		fs.writeSync(log, `\n[supervisor] ${new Date().toISOString()} starting ${name}\n`);
		child = spawn(executable, args, { cwd, env, windowsHide: true, detached: process.platform !== "win32", stdio: ["ignore", log, log] });
		fs.closeSync(log);
		child.once("spawn", () => record("started", { pid: child.pid }));
		child.once("error", error => record("spawn-error", { code: error.code ?? "UNKNOWN" }));
		child.once("close", (code, signal) => {
			record("exited", { pid: child.pid, code, signal, uptimeMs: Date.now() - started });
			if (stopped) return;
			failures = Date.now() - started >= 60000 ? 0 : failures + 1;
			const delayMs = Math.min(30000, retryBaseMs * 2 ** Math.min(failures - 1, 4));
			record("restart-scheduled", { delayMs });
			timer = setTimeout(launch, delayMs);
		});
	}
	launch();
	return {
		stop() {
			if (stopping) return stopping;
			stopped = true;
			clearTimeout(timer);
			const owned = child;
			if (!owned?.pid || owned.exitCode !== null || owned.signalCode !== null) return Promise.resolve();
			stopping = new Promise(resolve => {
				owned.once("close", () => { record("stopped", { pid: owned.pid }); resolve(); });
				if (process.platform === "win32") {
					const killer = spawn("taskkill", ["/PID", String(owned.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore", shell: false });
					killer.once("error", () => owned.kill());
					killer.once("close", code => { if (code !== 0) owned.kill(); });
				} else {
					try { process.kill(-owned.pid, "SIGTERM"); } catch { owned.kill(); }
				}
			});
			return stopping;
		},
	};
}
