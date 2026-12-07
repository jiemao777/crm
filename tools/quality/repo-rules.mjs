import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

export const root = fileURLToPath(new URL("../../", import.meta.url));

const read = (file) => readFileSync(path.join(root, file), "utf8");

const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
const SPEC = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const SKIP_DIRS = new Set([
	"node_modules",
	"generated",
	"dist",
	".turbo",
	".eve",
	".output",
]);

export function walk(dir, accept = SOURCE) {
	const base = path.join(root, dir);
	if (!existsSync(base)) return [];
	const files = [];
	const visit = (current) => {
		for (const entry of readdirSync(current, { withFileTypes: true })) {
			if (entry.name.startsWith(".next") || SKIP_DIRS.has(entry.name)) continue;
			const full = path.join(current, entry.name);
			if (entry.isDirectory()) visit(full);
			else if (accept.test(entry.name))
				files.push(path.relative(root, full).replaceAll("\\", "/"));
		}
	};
	visit(base);
	return files;
}

const ENV_READ =
	/process\.env\.([A-Z][A-Z0-9_]*)|process\.env\[["']([A-Z][A-Z0-9_]*)["']\]/g;

export function envReads(files) {
	const names = new Map();
	for (const file of files) {
		if (SPEC.test(file)) continue;
		for (const match of read(file).matchAll(ENV_READ)) {
			const name = match[1] ?? match[2];
			if (!names.has(name)) names.set(name, file);
		}
	}
	return names;
}

export const PLATFORM_PROVIDED_ENV = new Set([
	"NODE_ENV",
	"PORT",
	"VERCEL_OIDC_TOKEN",
	"NEXT_PUBLIC_API_URL",
]);

export function declaredApiEnv(
	source = read("apps/api/src/config/env.validation.ts"),
) {
	return new Set(
		[...source.matchAll(/^\s+([A-Z][A-Z0-9_]+)[!?]?:/gm)].map((m) => m[1]),
	);
}

export function documentedEnv(source = read(".env.example")) {
	return new Set(
		[...source.matchAll(/^#?\s*([A-Z][A-Z0-9_]+)=/gm)].map((m) => m[1]),
	);
}

function checkSingleRootEnv() {
	const problems = [];
	for (const group of ["apps", "packages"]) {
		const base = path.join(root, group);
		if (!existsSync(base)) continue;
		for (const pkg of readdirSync(base)) {
			const dir = path.join(base, pkg);
			if (!existsSync(dir)) continue;
			for (const name of readdirSync(dir)) {
				if (/^\.env(\..+)?$/.test(name))
					problems.push(
						`${group}/${pkg}/${name}: the only env file is the root .env; document new variables in .env.example`,
					);
			}
		}
	}
	return problems;
}

function checkApiEnvDeclared() {
	const declared = declaredApiEnv();
	const problems = [];
	for (const [name, file] of envReads(walk("apps/api/src"))) {
		if (PLATFORM_PROVIDED_ENV.has(name) || declared.has(name)) continue;
		problems.push(
			`${file}: reads ${name}; declare it in apps/api/src/config/env.validation.ts`,
		);
	}
	return problems;
}

const ENV_SOURCES = [
	"apps/api/src",
	"apps/agent/agent",
	"apps/app/app",
	"apps/app/lib",
	"apps/app/components",
	"packages/auth/src",
	"packages/db/src",
	"packages/env/src",
	"packages/ui/src",
];

function checkEnvDocumented() {
	const documented = documentedEnv();
	const problems = [];
	for (const [name, file] of envReads(
		ENV_SOURCES.flatMap((dir) => walk(dir)),
	)) {
		if (PLATFORM_PROVIDED_ENV.has(name) || documented.has(name)) continue;
		problems.push(
			`${file}: reads ${name}; add it to the root .env.example with a note on what it does`,
		);
	}
	return problems;
}

function checkRoutersAuthenticated() {
	return walk("apps/api/src", /\.router\.ts$/)
		.filter((file) => !/@UseMiddlewares\(\s*AuthMiddleware/.test(read(file)))
		.map(
			(file) =>
				`${file}: tRPC routers need @UseMiddlewares(AuthMiddleware); a router without it is public`,
		);
}

function checkGeneratedRouter() {
	const problems = [];
	if (!existsSync(path.join(root, "apps/api/src/generated/server.ts")))
		problems.push("apps/api/src/generated/server.ts must be committed");
	const pkg = JSON.parse(read("apps/api/package.json"));
	if (/trpc:generate|nestjs-trpc/.test(pkg.scripts?.build ?? ""))
		problems.push(
			"apps/api build must not regenerate the tRPC router: the generator binary needs GLIBC 2.39",
		);
	const turbo = JSON.parse(read("apps/api/turbo.json"));
	if (
		(turbo.tasks?.build?.dependsOn ?? []).some((d) =>
			d.includes("trpc:generate"),
		)
	)
		problems.push("apps/api/turbo.json build must not depend on trpc:generate");
	return problems;
}

export const INTELLIGENCE_PACKAGE =
	/^(?:ai|openai|@ai-sdk\/.+|@anthropic-ai\/.+|@google\/genai|@google\/generative-ai|@tavily\/.+|@mistralai\/.+|@openrouter\/.+|groq-sdk|cohere-ai)$/;

function checkApiHasNoIntelligence() {
	const problems = [];
	const pkg = JSON.parse(read("apps/api/package.json"));
	for (const dep of Object.keys({
		...pkg.dependencies,
		...pkg.devDependencies,
	}))
		if (INTELLIGENCE_PACKAGE.test(dep))
			problems.push(
				`apps/api/package.json: ${dep} is a model or research vendor client; it belongs in apps/agent`,
			);
	for (const file of walk("apps/api/src")) {
		for (const match of read(file).matchAll(/from\s+["']([^"']+)["']/g))
			if (INTELLIGENCE_PACKAGE.test(match[1]))
				problems.push(
					`${file}: imports ${match[1]}; intelligence lives in apps/agent, the API only enqueues AgentTask rows`,
				);
	}
	return problems;
}

function checkApiUsesNestLogger() {
	const problems = [];
	for (const file of walk("apps/api/src")) {
		if (SPEC.test(file)) continue;
		read(file)
			.split("\n")
			.forEach((line, index) => {
				if (/\bconsole\.(?:log|info|warn|error|debug|trace)\(/.test(line))
					problems.push(
						`${file}:${index + 1}: use new Logger(Name.name), not console`,
					);
				if (
					/\b(?:logger|Logger)\.(?:log|warn|error|debug|verbose)\(\s*(["'`])[^"'`]*\1\s*,\s*\{/.test(
						line,
					)
				)
					problems.push(
						`${file}:${index + 1}: pass one object, logger.log({ message, ...fields }); extra arguments print as extra lines`,
					);
			});
	}
	return problems;
}

function checkSingleWorkspace() {
	const problems = [];
	for (const file of [...walk("apps/api/src"), ...walk("apps/agent/agent")]) {
		if (SPEC.test(file)) continue;
		read(file)
			.split("\n")
			.forEach((line, index) => {
				if (!/\borganizationId\b/.test(line)) return;
				if (
					/WORKSPACE_ID/.test(line) ||
					/["']organizationId["']/.test(line) ||
					/organizationId_userId/.test(line)
				)
					return;
				problems.push(
					`${file}:${index + 1}: organizationId is always WORKSPACE_ID; never take it as a parameter`,
				);
			});
	}
	return problems;
}

export function factFieldsInSync(
	agentSource = read("apps/agent/agent/lib/facts.ts"),
	apiSource = read("apps/api/src/contacts/contacts.service.ts"),
) {
	const fieldsBlock = /const FIELDS = \{([\s\S]*?)\} as const;/.exec(
		agentSource,
	)?.[1];
	const columnsBlock = /const FACT_COLUMNS[^=]*=\s*\{([\s\S]*?)\};/.exec(
		apiSource,
	)?.[1];
	if (!fieldsBlock || !columnsBlock)
		return [
			"could not find FIELDS in apps/agent/agent/lib/facts.ts or FACT_COLUMNS in apps/api/src/contacts/contacts.service.ts",
		];
	const agent = [...fieldsBlock.matchAll(/(\w+):\s*\{\s*column:\s*"(\w+)"/g)]
		.map((m) => `${m[1]}=${m[2]}`)
		.sort();
	const api = [...columnsBlock.matchAll(/(\w+):\s*"(\w+)"/g)]
		.map((m) => `${m[1]}=${m[2]}`)
		.sort();
	const missing = agent.filter((x) => !api.includes(x));
	const extra = api.filter((x) => !agent.includes(x));
	return [
		...missing.map(
			(x) =>
				`FACT_COLUMNS in contacts.service.ts is missing ${x} from FIELDS in agent lib/facts.ts`,
		),
		...extra.map(
			(x) =>
				`FACT_COLUMNS in contacts.service.ts has ${x}, which FIELDS in agent lib/facts.ts does not write`,
		),
	];
}

function checkSandboxIsolation() {
	const source = read("apps/agent/agent/sandbox/sandbox.ts");
	const problems = [];
	if (!/networkPolicy:\s*"deny-all"/.test(source))
		problems.push(
			'apps/agent/agent/sandbox/sandbox.ts must open with networkPolicy: "deny-all"',
		);
	if (/DATABASE_URL|process\.env/.test(source))
		problems.push(
			"apps/agent/agent/sandbox/sandbox.ts must not hand the sandbox environment variables or DATABASE_URL",
		);
	return problems;
}

function git(args) {
	return execFileSync("git", args, {
		cwd: root,
		encoding: "utf8",
		maxBuffer: 1 << 28,
	});
}

export function resolveDiffBase(raw = process.env.REPO_RULES_BASE) {
	if (raw === undefined) return "HEAD";
	const trimmed = String(raw).trim();
	if (trimmed && !/^0+$/.test(trimmed)) return trimmed;
	try {
		git(["rev-parse", "--verify", "HEAD~1"]);
		return "HEAD~1";
	} catch {
		return "HEAD";
	}
}

export function changedLines(base = resolveDiffBase()) {
	const changed = new Map();
	let current = null;
	for (const line of git([
		"diff",
		"-U0",
		"--no-color",
		"--no-ext-diff",
		base,
		"--",
	]).split("\n")) {
		const file = /^\+\+\+ b\/(.+)$/.exec(line);
		if (file) {
			current = file[1];
			changed.set(current, changed.get(current) ?? new Set());
			continue;
		}
		const hunk = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(line);
		if (hunk && current) {
			const start = Number(hunk[1]);
			const count = hunk[2] === undefined ? 1 : Number(hunk[2]);
			for (let n = start; n < start + count; n++) changed.get(current).add(n);
		}
	}
	for (const file of git(["ls-files", "--others", "--exclude-standard"]).split(
		"\n",
	)) {
		if (!file) continue;
		const full = path.join(root, file);
		if (!existsSync(full)) continue;
		const count = readFileSync(full, "utf8").split("\n").length;
		changed.set(file, new Set(Array.from({ length: count }, (_, i) => i + 1)));
	}
	return changed;
}

const ALLOWED_COMMENT =
	/^(?:\/\/\s*biome-ignore|\/\*\s*biome-ignore|\/\/\s*@ts-expect-error|\/\/\/\s*<reference|\/\/\s*eslint-disable|\/\*\s*eslint-disable|\/\*\*?\s*@jsx|#!)/;

export function commentLines(source, fileName) {
	const lineStarts = ts.computeLineStarts(source);
	const lineOf = (pos) => {
		let lo = 0;
		let hi = lineStarts.length - 1;
		while (lo < hi) {
			const mid = (lo + hi + 1) >> 1;
			if (lineStarts[mid] <= pos) lo = mid;
			else hi = mid - 1;
		}
		return lo + 1;
	};
	const found = [];
	const sourceFile = ts.createSourceFile(
		fileName,
		source,
		ts.ScriptTarget.Latest,
		true,
		/\.[jt]sx$/.test(fileName) ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
	);
	const seen = new Set();
	const collect = (ranges) => {
		for (const range of ranges ?? []) {
			if (seen.has(range.pos)) continue;
			seen.add(range.pos);
			const text = source.slice(range.pos, range.end);
			if (ALLOWED_COMMENT.test(text)) continue;
			found.push({
				line: lineOf(range.pos),
				text: text.split("\n")[0].slice(0, 80),
			});
		}
	};
	const visit = (node) => {
		collect(ts.getLeadingCommentRanges(source, node.getFullStart()));
		collect(ts.getTrailingCommentRanges(source, node.getEnd()));
		if (ts.isJsxExpression(node) && !node.expression) {
			const inner = source.slice(node.getStart() + 1, node.getEnd() - 1).trim();
			if (inner.startsWith("/*") && !ALLOWED_COMMENT.test(inner))
				found.push({ line: lineOf(node.getStart()), text: inner.slice(0, 80) });
		}
		ts.forEachChild(node, visit);
	};
	visit(sourceFile);
	collect(ts.getLeadingCommentRanges(source, sourceFile.getEnd()));
	return found;
}

export const DESIGN_OVERRIDE =
	/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![0-9a-fA-F])|rounded-\[[^\]]+\]/;

function checkChangedLines() {
	const problems = [];
	for (const [file, lines] of changedLines()) {
		const full = path.join(root, file);
		if (!existsSync(full) || lines.size === 0) continue;
		if (/(^|\/)(node_modules|generated|\.agents|\.claude)\//.test(file))
			continue;
		if (SOURCE.test(file) && !file.endsWith(".d.ts")) {
			const source = readFileSync(full, "utf8");
			for (const comment of commentLines(source, file))
				if (lines.has(comment.line))
					problems.push(
						`${file}:${comment.line}: no code comments (${comment.text})`,
					);
		}
		if (/^apps\/app\/.+\.tsx$/.test(file)) {
			readFileSync(full, "utf8")
				.split("\n")
				.forEach((text, index) => {
					if (lines.has(index + 1) && DESIGN_OVERRIDE.test(text))
						problems.push(
							`${file}:${index + 1}: hard-coded colour or radius; use a packages/ui token or component variant`,
						);
				});
		}
		if (
			/^apps\/app\/.+\.tsx?$/.test(file) &&
			file !== "apps/app/lib/trpc/cache.ts" &&
			!SPEC.test(file)
		) {
			readFileSync(full, "utf8")
				.split("\n")
				.forEach((text, index) => {
					if (lines.has(index + 1) && DIRECT_INVALIDATION.test(text))
						problems.push(
							`${file}:${index + 1}: invalidate through useCrmCache() in apps/app/lib/trpc/cache.ts, not by listing query keys`,
						);
				});
		}
	}
	return problems;
}

export const DIRECT_INVALIDATION =
	/\.(?:invalidateQueries|refetchQueries|resetQueries)\(/;

export const CHECKS = {
	"single-root-env": checkSingleRootEnv,
	"api-env-declared": checkApiEnvDeclared,
	"env-documented": checkEnvDocumented,
	"routers-authenticated": checkRoutersAuthenticated,
	"generated-router-committed": checkGeneratedRouter,
	"api-has-no-intelligence": checkApiHasNoIntelligence,
	"api-uses-nest-logger": checkApiUsesNestLogger,
	"single-workspace": checkSingleWorkspace,
	"fact-fields-in-sync": () => factFieldsInSync(),
	"agent-sandbox-isolated": checkSandboxIsolation,
	"changed-lines": checkChangedLines,
};

if (
	process.argv[1] &&
	fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
	const only = process.argv.slice(2);
	let failures = 0;
	for (const [name, check] of Object.entries(CHECKS)) {
		if (only.length && !only.includes(name)) continue;
		const problems = check();
		if (problems.length === 0) continue;
		failures += problems.length;
		console.error(`\n✗ ${name}`);
		for (const problem of problems) console.error(`  ${problem}`);
	}
	console.log(
		failures ? `\n${failures} repo rule violation(s)` : "repo rules: ok",
	);
	process.exitCode = failures ? 1 : 0;
}
