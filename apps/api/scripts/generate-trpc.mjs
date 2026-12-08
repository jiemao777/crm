import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	renameSync,
	rmdirSync,
	unlinkSync,
	existsSync,
	writeFileSync,
	watch,
} from "node:fs";
import { spawnSync } from "node:child_process";
import ts from "typescript";

const routerPath = "src/pdf-tools/pdf-tools.router.ts";
const output = "src/generated/server.ts";

function withNestedPdfProcedures(generated) {
	const source = ts.createSourceFile(
		routerPath,
		readFileSync(routerPath, "utf8"),
		ts.ScriptTarget.Latest,
		true,
	);
	const router = source.statements.find(
		(node) =>
			ts.isClassDeclaration(node) && node.name?.text === "PdfToolsRouter",
	);
	if (!router) throw new Error("Missing PdfToolsRouter");
	const groups = new Map();
	const inputs = new Set();
	for (const method of router.members) {
		if (!ts.isMethodDeclaration(method) || !ts.isStringLiteral(method.name))
			continue;
		const [group, name, extra] = method.name.text.split(".");
		const call = ts
			.getDecorators(method)
			?.map((d) => d.expression)
			.find(
				(e) =>
					ts.isCallExpression(e) &&
					["Query", "Mutation"].includes(e.expression.getText()),
			);
		if (!name || extra || !call)
			throw new Error("Unsupported nested procedure " + method.name.text);
		const input = call.arguments[0]?.properties
			.find((p) => p.name?.getText() === "input")
			?.initializer.getText();
		if (input) inputs.add(input);
		const procedure =
			"publicProcedure" +
			(input ? ".input(" + input + ")" : "") +
			"." +
			call.expression.getText().toLowerCase() +
			'(async () => "PLACEHOLDER_DO_NOT_REMOVE" as unknown as Awaited<ReturnType<PdfToolsRouter[' +
			JSON.stringify(method.name.text) +
			"]>>)";
		if (!groups.has(group)) groups.set(group, []);
		groups.get(group).push("      " + name + ": " + procedure);
	}

	const anchor = "  pdfTools: t.router({";
	if (!generated.includes(anchor)) throw new Error("Missing pdfTools router");
	generated = generated.replace(
		/import \{ ([^}\n]+) \} from "@crm\/db\/pdf-tools-contracts";/,
		(_, names) => {
			const merged = new Set([...names.split(", "), ...inputs]);
			return (
				"import { " +
				[...merged].join(", ") +
				' } from "@crm/db/pdf-tools-contracts";'
			);
		},
	);
	const nested = [...groups].map(
		([group, entries]) =>
			"    " + group + ": t.router({\n" + entries.join(",\n") + "\n    }),",
	);
	return generated.replace(anchor, [anchor, ...nested].join("\n"));
}

function generate() {
	const directory = mkdtempSync("src/.trpc-");
	const staged = directory + "/server.ts";
	try {
		const run = spawnSync(
			process.execPath,
			[
				"node_modules/nestjs-trpc/bin/nestjs-trpc.js",
				"generate",
				"-e",
				"src/app.module.ts",
				"-r",
				"**/*.router.ts",
				"-o",
				directory,
			],
			{ stdio: "inherit" },
		);
		if (run.status !== 0) throw new Error("tRPC generation failed");
		const generated = withNestedPdfProcedures(readFileSync(staged, "utf8"));
		writeFileSync(staged, generated);
		mkdirSync("src/generated", { recursive: true });
		renameSync(staged, output);
	} finally {
		if (existsSync(staged)) unlinkSync(staged);
		rmdirSync(directory);
	}
}

generate();
if (process.argv.includes("--watch")) {
	let timer;
	watch("src", { recursive: true }, (_, file) => {
		if (!file?.endsWith(".router.ts") && !file?.endsWith(".module.ts")) return;
		clearTimeout(timer);
		timer = setTimeout(() => {
			try {
				generate();
			} catch (error) {
				console.error(error);
			}
		}, 150);
	});
}
