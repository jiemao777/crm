import { expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
	eveVersion,
	ownershipEdit,
	PATCHED_EVE_VERSION,
	queueEdits,
	transform,
} from "../scripts/patch-eve-local-recovery.mjs";

const packageRoot = fs.realpathSync(
	new URL("../node_modules/eve", import.meta.url),
);
const patched = eveVersion(packageRoot) === PATCHED_EVE_VERSION;
const localWorld = await import(
	pathToFileURL(
		path.join(packageRoot, "dist/src/compiled/@workflow/world-local/index.js"),
	).href
);

test.skipIf(!patched)(
	"a local queue distinguishes a live delivery from an owner lost on restart",
	async () => {
		const directory = fs.mkdtempSync(
			path.join(os.tmpdir(), "crm-workflow-recovery-"),
		);
		const world = localWorld.createWorld({
			dataDir: directory,
			recoverActiveRuns: false,
		});
		let release: () => void = () => {};
		const blocked = new Promise<void>((resolve) => {
			release = resolve;
		});
		let activeId: string | null = null;
		world.registerHandler("__wkf_workflow_", async (request: Request) => {
			activeId = request.headers.get("x-vqs-message-id");
			await blocked;
			return Response.json({});
		});
		try {
			expect(typeof world.isQueueMessageActive).toBe("function");
			const { messageId } = await world.queue("__wkf_workflow_fixture", {
				runId: "owned-fixture",
			});
			expect(activeId).toBe(messageId);
			expect(world.isQueueMessageActive(messageId)).toBe(true);
			const restarted = localWorld.createWorld({
				dataDir: directory,
				recoverActiveRuns: false,
			});
			try {
				expect(restarted.isQueueMessageActive(messageId)).toBe(false);
			} finally {
				await restarted.close();
			}
			release();
			for (
				let attempt = 0;
				attempt < 100 && world.isQueueMessageActive(messageId);
				attempt++
			)
				await Bun.sleep(5);
			expect(world.isQueueMessageActive(messageId)).toBe(false);
		} finally {
			release();
			await world.close();
			const resolved = fs.realpathSync(directory);
			expect(path.dirname(resolved).toLowerCase()).toBe(
				fs.realpathSync(os.tmpdir()).toLowerCase(),
			);
			expect(path.basename(resolved).startsWith("crm-workflow-recovery-")).toBe(
				true,
			);
			fs.rmSync(resolved, { recursive: true });
		}
	},
);

test.skipIf(!patched)(
	"the ownership gate keeps live local owners and preserves other worlds' lease behavior",
	() => {
		const runtime = fs.readFileSync(
			path.join(packageRoot, "dist/src/compiled/@workflow/core/runtime.js"),
			"utf8",
		);
		expect(runtime.includes(ownershipEdit[1])).toBe(true);
		const evaluate = new Function(
			"A",
			"jr",
			"e",
			"t",
			`${ownershipEdit[1]}return n;`,
		);
		const step = { ownerMessageId: "old-owner" };
		expect(evaluate(true, () => true, step, {})).toBe(true);
		expect(
			evaluate(true, () => true, step, { isQueueMessageActive: () => true }),
		).toBe(true);
		expect(
			evaluate(true, () => true, step, { isQueueMessageActive: () => false }),
		).toBe(false);
		expect(
			evaluate(false, () => true, step, { isQueueMessageActive: () => true }),
		).toBe(false);
		expect(
			evaluate(true, () => false, step, { isQueueMessageActive: () => true }),
		).toBe(false);
	},
);

test("the compatibility transform is idempotent and refuses an unknown source layout", () => {
	const source = queueEdits.map(([before]) => before).join("\n");
	const patched = transform(source, queueEdits);
	expect(transform(patched, queueEdits)).toBe(patched);
	expect(() => transform("unsupported", queueEdits)).toThrow(
		"Unsupported eve recovery source",
	);
});
