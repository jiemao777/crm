import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const source = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../../..",
);
const target = path.join(source, ".scratch/mail-e2e");
const excluded = new Set([
	"node_modules",
	".git",
	".next",
	".turbo",
	"dist",
	"coverage",
	"generated-images",
]);
fs.mkdirSync(target, { recursive: true });
for (const name of ["package.json", "bun.lock", "tsconfig.json"]) {
	const file = path.join(source, name);
	if (fs.existsSync(file)) fs.copyFileSync(file, path.join(target, name));
}
for (const name of ["apps/app", "packages"])
	fs.cpSync(path.join(source, name), path.join(target, name), {
		recursive: true,
		filter: (file) => {
			const name = path.basename(file);
			return (
				!excluded.has(name) &&
				!name.startsWith(".env") &&
				!name.startsWith(".next-")
			);
		},
	});
function link(relative) {
	const destination = path.join(target, relative, "node_modules");
	const dependency = path.join(source, relative, "node_modules");
	if (fs.existsSync(dependency) && !fs.existsSync(destination))
		fs.symlinkSync(dependency, destination, "junction");
}
link("");
link("apps/app");
for (const entry of fs.readdirSync(path.join(source, "packages"), {
	withFileTypes: true,
}))
	if (entry.isDirectory()) link(`packages/${entry.name}`);
const configPath = path.join(target, "apps/app/next.config.ts");
const config = fs.readFileSync(configPath, "utf8");
const marker = "\tturbopack: {\n";
if (!config.includes(marker))
	throw new Error("Staged Turbopack config missing");
fs.writeFileSync(
	configPath,
	config.replace(marker, `${marker}\t\troot: ${JSON.stringify(source)},\n`),
);
console.log(`Staged browser source without environment files: ${target}`);
