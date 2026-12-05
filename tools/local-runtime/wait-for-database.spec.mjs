import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import net from "node:net";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const database = new URL(process.env.DATABASE_URL);
assert.equal(database.hostname, "127.0.0.1");
assert.equal(database.port, "55441");
assert.equal(database.pathname, `/${process.env.OWNED_TEST_DATABASE}`);
assert.match(database.pathname, /^\/crm_main_products_test_[a-f0-9]+$/);
const executable = fileURLToPath(
	new URL("./wait-for-database.mjs", import.meta.url),
);

async function fixture(code = "57P03") {
	let forward = false;
	let rejected = 0;
	let observed;
	const rejection = new Promise((resolve) => {
		observed = resolve;
	});
	const sockets = new Set();
	const server = net.createServer((socket) => {
		sockets.add(socket);
		socket.on("error", () => {});
		socket.on("close", () => sockets.delete(socket));
		if (forward) {
			const upstream = net.connect({
				host: database.hostname,
				port: Number(database.port),
			});
			sockets.add(upstream);
			upstream.on("error", () => socket.destroy());
			upstream.on("close", () => sockets.delete(upstream));
			socket.pipe(upstream).pipe(socket);
			return;
		}
		let responded = false;
		socket.on("data", (bytes) => {
			if (responded) return;
			if (bytes.length === 8 && bytes.readInt32BE(4) === 80877103) {
				socket.write("N");
				return;
			}
			const fields = Buffer.from(
				`SFATAL\0C${code}\0Mdo-not-log-fixture-secret\0\0`,
			);
			const length = Buffer.alloc(4);
			length.writeInt32BE(fields.length + 4);
			responded = true;
			socket.end(Buffer.concat([Buffer.from("E"), length, fields]));
			rejected++;
			observed();
		});
	});
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	const target = new URL(database);
	target.port = String(server.address().port);
	target.searchParams.set("sslmode", "disable");
	return {
		rejection,
		rejected: () => rejected,
		ready: () => {
			forward = true;
		},
		run(timeout = 5000) {
			const child = spawn(
				"node",
				[executable, `--timeout-ms=${timeout}`, "--interval-ms=30"],
				{
					env: { ...process.env, DATABASE_URL: target.toString() },
					windowsHide: true,
					stdio: ["ignore", "pipe", "pipe"],
				},
			);
			let output = "";
			child.stdout.on("data", (bytes) => {
				output += bytes;
			});
			child.stderr.on("data", (bytes) => {
				output += bytes;
			});
			return {
				child,
				result: once(child, "close").then(([exit]) => ({ exit, output })),
			};
		},
		async close() {
			for (const socket of sockets) socket.destroy();
			await new Promise((resolve) => server.close(resolve));
		},
	};
}

test("waits through PostgreSQL startup despite an open TCP port, then executes real SQL", {
	timeout: 10000,
}, async () => {
	const proxy = await fixture();
	const run = proxy.run();
	try {
		await proxy.rejection;
		assert.equal(run.child.exitCode, null);
		proxy.ready();
		const result = await run.result;
		assert.equal(result.exit, 0, result.output);
		assert.match(result.output, /Database ready/);
		assert(proxy.rejected() >= 1);
	} finally {
		if (run.child.exitCode === null) run.child.kill();
		await proxy.close();
	}
});

test("times out while PostgreSQL remains in startup without logging connection secrets", {
	timeout: 5000,
}, async () => {
	const proxy = await fixture();
	const run = proxy.run(250);
	try {
		const result = await run.result;
		assert.equal(result.exit, 1);
		assert(proxy.rejected() >= 2);
		assert.match(result.output, /57P03/);
		assert(!result.output.includes("do-not-log-fixture-secret"));
		if (database.password) assert(!result.output.includes(database.password));
	} finally {
		if (run.child.exitCode === null) run.child.kill();
		await proxy.close();
	}
});

test("rejects invalid database credentials without retrying", {
	timeout: 5000,
}, async () => {
	const proxy = await fixture("28P01");
	const run = proxy.run();
	try {
		const result = await run.result;
		assert.equal(result.exit, 1);
		assert.equal(proxy.rejected(), 1);
		assert.match(result.output, /28P01/);
		assert(!result.output.includes("do-not-log-fixture-secret"));
	} finally {
		if (run.child.exitCode === null) run.child.kill();
		await proxy.close();
	}
});
