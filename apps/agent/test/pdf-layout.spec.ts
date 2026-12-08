import { expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dbBoxes } from "../agent/lib/layout-db";
import { modelName, modelSize } from "../agent/lib/layout-model-file";
import { layoutModel, layoutRoute } from "../agent/lib/pdf-layout";

test("DB expands confident rotated components, clips at the border and rejects low scores", () => {
	const width = 64,
		height = 48,
		scores = new Float32Array(width * height);
	for (let x = 0; x < 30; x++)
		for (let dy = 0; dy < 4; dy++)
			scores[(dy + Math.floor(x / 5)) * width + x] = 0.91;
	for (let x = 31; x < 50; x++)
		for (let y = 22; y < 26; y++) scores[y * width + x] = 0.4;
	const boxes = dbBoxes(scores, width, height);
	expect(boxes).toHaveLength(1);
	expect(boxes[0]!.x).toBe(0);
	expect(boxes[0]!.y).toBe(0);
	expect(boxes[0]!.width).toBeGreaterThan(30);
	expect(boxes[0]!.height).toBeGreaterThan(9);
	expect(boxes[0]!.height).toBeLessThan(22);
});

test("missing directory, corrupt model of the right size and unsupported dimensions are optional", async () => {
	const dir = await mkdtemp(join(tmpdir(), "layout-test-"));
	try {
		expect(await layoutModel("")).toBeNull();
		expect(await layoutModel(join(dir, "missing"))).toBeNull();
		await writeFile(join(dir, modelName), Buffer.alloc(modelSize));
		expect(await layoutModel(dir)).toBeNull();
		expect(
			(await layoutRoute(new Request("http://localhost", { method: "POST" })))
				.status,
		).toBe(400);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
