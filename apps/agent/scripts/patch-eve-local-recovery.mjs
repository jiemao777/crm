import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const queueEdits = [
	[
		"c=new Map,l=new Map,u=async",
		"c=new Map,l=new Map,crmActiveQueueMessages=new Set,u=async",
	],
	[
		"return(async()=>{d?.delaySeconds",
		"crmActiveQueueMessages.add(h);return(async()=>{d?.delaySeconds",
	],
	[
		".finally(()=>{for(let e of f)e()})",
		".finally(()=>{crmActiveQueueMessages.delete(h);for(let e of f)e()})",
	],
	[
		"return{queue:u,createQueueHandler:",
		"return{queue:u,isQueueMessageActive:e=>crmActiveQueueMessages.has(e),createQueueHandler:",
	],
];

export const ownershipEdit = [
	"let n=A&&jr(e);",
	'let n=A&&jr(e)&&(typeof t.isQueueMessageActive!=="function"||t.isQueueMessageActive(e.ownerMessageId));',
];

export function transform(source, edits) {
	for (const [before, after] of edits) {
		if (source.includes(after)) {
			assert.equal(source.split(after).length, 2, "Duplicate recovery patch");
			continue;
		}
		assert.equal(
			source.split(before).length,
			2,
			"Unsupported eve recovery source",
		);
		source = source.replace(before, after);
	}
	return source;
}

export const PATCHED_EVE_VERSION = "0.29.4";

export function eveVersion(directory) {
	return JSON.parse(
		fs.readFileSync(path.join(directory, "package.json"), "utf8"),
	).version;
}

export function patchEve(directory) {
	if (eveVersion(directory) !== PATCHED_EVE_VERSION) return 0;
	const changes = [
		["@workflow/world-local/index.js", queueEdits],
		["@workflow/core/runtime.js", [ownershipEdit]],
	].map(([relative, edits]) => {
		const file = path.join(directory, "dist/src/compiled", relative);
		const before = fs.readFileSync(file, "utf8");
		return { file, before, after: transform(before, edits) };
	});
	for (const { file, before, after } of changes)
		if (before !== after) fs.writeFileSync(file, after);
	return changes.filter(({ before, after }) => before !== after).length;
}

if (
	process.argv[1] &&
	path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
	const directory = fileURLToPath(
		new URL("../node_modules/eve", import.meta.url),
	);
	console.log(
		JSON.stringify({ eveLocalRecoveryPatchedFiles: patchEve(directory) }),
	);
}
