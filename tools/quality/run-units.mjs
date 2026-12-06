import { spawnSync } from "node:child_process";
import path from "node:path";
import { resolveBunExecutable, root, testFiles } from "./test-files.mjs";

const specs = testFiles(false);
const bun = resolveBunExecutable();
const byWorkspace = Map.groupBy(specs, (spec) => spec.workspace);
let failures = 0;
for (const [workspace, entries] of byWorkspace) {
	const files = entries.map(({ file }) => `./${file}`);
	for (let start = 0; start < files.length; start += 50) {
		const useNode = workspace === "tools/local-runtime";
		const result = spawnSync(
			useNode ? process.execPath : bun,
			[useNode ? "--test" : "test", ...files.slice(start, start + 50)],
			{
				cwd: path.join(root, workspace),
				stdio: "inherit",
			},
		);
		if (result.error) throw result.error;
		if (result.status !== 0) failures++;
	}
}
console.log(`${specs.length} unit test files, ${failures} failed batches`);
process.exitCode = failures ? 1 : 0;
