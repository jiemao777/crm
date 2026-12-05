import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { superviseService } from "./local-service-supervisor.mjs";

test("restarts exited services, retains logs, and stops restarting on shutdown", async () => {
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), "crm-supervisor-test-"));
	const logPath = path.join(directory, "service.log");
	fs.writeFileSync(logPath, "previous-run\n");
	const states = [];
	let resolveStarted;
	const thirdStart = new Promise(resolve => { resolveStarted = resolve; });
	const service = superviseService({
		name: "fixture",
		executable: process.execPath,
		args: ["-e", "setTimeout(()=>process.exit(7),25)"],
		cwd: directory,
		env: process.env,
		logPath,
		retryBaseMs: 10,
		onState(state) {
			states.push(state);
			if (states.filter(value => value.event === "started").length === 3) resolveStarted();
		},
	});
	try {
		await Promise.race([thirdStart, new Promise((_, reject) => { const timeout = setTimeout(() => reject(new Error("Service did not restart")), 5000); timeout.unref(); })]);
		await service.stop();
		await new Promise(resolve => setTimeout(resolve, 150));
		assert.equal(states.filter(value => value.event === "started").length, 3);
		assert.equal(states.filter(value => value.event === "restart-scheduled").length, 2);
		assert.equal(states.find(value => value.event === "exited").code, 7);
		assert.ok(fs.readFileSync(logPath, "utf8").startsWith("previous-run\n"));
	} finally {
		await service.stop();
		fs.unlinkSync(logPath);
		fs.rmdirSync(directory);
	}
});

test("shutdown removes the owned descendant process and prevents another launch", async () => {
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), "crm-supervisor-tree-"));
	const logPath = path.join(directory, "service.log");
	const pidPath = path.join(directory, "descendant.pid");
	const source = `
		const { spawn } = require("node:child_process");
		const { writeFileSync } = require("node:fs");
		const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
			stdio: "ignore",
			windowsHide: true,
		});
		process.once("SIGTERM", () => setTimeout(() => process.exit(1), 2000));
		child.once("exit", () => process.exit(0));
		writeFileSync(${JSON.stringify(pidPath)}, String(child.pid));
		setInterval(() => {}, 1000);
	`;
	const states = [];
	const service = superviseService({ name: "tree", executable: process.execPath, args: ["-e", source], cwd: directory, env: process.env, logPath, retryBaseMs: 10, onState: state => states.push(state) });
	try {
		const deadline = Date.now() + 5000;
		while (!fs.existsSync(pidPath) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20));
		assert.ok(fs.existsSync(pidPath));
		const descendant = Number(fs.readFileSync(pidPath, "utf8"));
		process.kill(descendant, 0);
		await service.stop();
		await service.stop();
		assert.throws(() => process.kill(descendant, 0));
		assert.equal(states.filter(state => state.event === "started").length, 1);
		assert.equal(states.filter(state => state.event === "stopped").length, 1);
		assert.equal(states.filter(state => state.event === "restart-scheduled").length, 0);
	} finally {
		await service.stop();
		for (const filename of [logPath, pidPath]) if (fs.existsSync(filename)) fs.unlinkSync(filename);
		fs.rmdirSync(directory);
	}
});
