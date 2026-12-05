import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("access metadata covers every schema model and relation exactly", async () => {
	const schema = await readFile(
		new URL("../prisma/schema.prisma", import.meta.url),
		"utf8",
	);
	const metadata = JSON.parse(
		await readFile(
			new URL("../src/access-relations.json", import.meta.url),
			"utf8",
		),
	);
	const models = [...schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)];
	const names = new Set(models.map((match) => match[1]));
	assert.deepEqual(Object.keys(metadata).sort(), [...names].sort());
	for (const [, model, body] of models) {
		const expected = {};
		for (const [, field, type, suffix] of body.matchAll(
			/^\s+(\w+)\s+(\w+)(\[\]|\?)?(?:\s|$)/gm,
		)) {
			if (!names.has(type)) continue;
			expected[field] = {
				model: type,
				list: suffix === "[]",
				optional: suffix === "?",
			};
		}
		assert.deepEqual(metadata[model], expected, model);
	}
});
