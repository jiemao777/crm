import { readFile, writeFile } from "node:fs/promises";

const schemaUrl = new URL("../prisma/schema.prisma", import.meta.url);
const metadataUrl = new URL("../src/access-relations.json", import.meta.url);

const schema = await readFile(schemaUrl, "utf8");
const models = [...schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)];
const names = new Set(models.map((match) => match[1]));

const metadata = {};
for (const [, model, body] of models) {
	const relations = {};
	for (const [, field, type, suffix] of body.matchAll(
		/^\s+(\w+)\s+(\w+)(\[\]|\?)?(?:\s|$)/gm,
	)) {
		if (!names.has(type)) continue;
		relations[field] = {
			model: type,
			list: suffix === "[]",
			optional: suffix === "?",
		};
	}
	metadata[model] = relations;
}

const sorted = Object.fromEntries(
	Object.entries(metadata).sort(([left], [right]) => left.localeCompare(right)),
);

await writeFile(metadataUrl, `${JSON.stringify(sorted, null, "\t")}\n`);
process.stdout.write(`models=${Object.keys(sorted).length}\n`);
