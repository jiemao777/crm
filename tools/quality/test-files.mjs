import { execSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../../", import.meta.url));

export function resolveBunExecutable() {
	if (process.platform !== "win32") return "bun";
	return execSync("bun --print process.execPath", { encoding: "utf8" }).trim();
}

const workspaces = {
	"apps/api": ["src", "test"],
	"apps/app": ["app", "components", "lib", "test"],
	"apps/agent": ["agent", "test"],
	"packages/db": ["src", "test"],
	"packages/auth": ["src", "test"],
	"packages/env": ["src", "test"],
	"packages/ui": ["src", "test"],
	"tools/local-runtime": ["."],
	"tools/quality": ["."],
};

export function testFiles(integration) {
	const specs = [];
	for (const [workspace, directories] of Object.entries(workspaces)) {
		for (const directory of directories) {
			const base = path.join(root, workspace, directory);
			if (!existsSync(base)) continue;
			for (const entry of readdirSync(base, {
				recursive: true,
				withFileTypes: true,
			})) {
				if (!entry.isFile() || !/\.(test|spec)\.[cm]?[jt]sx?$/.test(entry.name))
					continue;
				const isIntegration =
					/\.(integration|e2e)\.(test|spec)\./.test(entry.name) ||
					entry.name === "customer-recycle-http.spec.ts" ||
					entry.name === "wait-for-database.spec.mjs";
				if (isIntegration !== integration) continue;
				const file = path
					.relative(
						path.join(root, workspace),
						path.join(entry.parentPath, entry.name),
					)
					.replaceAll("\\", "/");
				specs.push({ workspace, file });
			}
		}
	}
	return specs.sort(
		(a, b) =>
			a.workspace.localeCompare(b.workspace) || a.file.localeCompare(b.file),
	);
}
