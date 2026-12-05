import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type MailCase,
	type MailFields,
	type ResearchBrief,
	type ResearchCase,
	scoreMailCase,
	scoreResearchCase,
} from "./lib/score";

type Mode = "check" | "live" | "record";

const args = process.argv.slice(2);
const mode: Mode = args.includes("--record")
	? "record"
	: args.includes("--live")
		? "live"
		: "check";
const asJson = args.includes("--json");
const only = args
	.find((arg) => arg.startsWith("--suite="))
	?.slice("--suite=".length);
const root = dirname(fileURLToPath(import.meta.url));
const threshold = 0.85;

const mailCases = JSON.parse(
	readFileSync(join(root, "data", "mail-cases.json"), "utf8"),
) as MailCase[];
const researchCases = JSON.parse(
	readFileSync(join(root, "data", "research-cases.json"), "utf8"),
) as ResearchCase[];

function assertUnique(ids: string[], label: string) {
	if (new Set(ids).size !== ids.length) {
		throw new Error(`${label} contains duplicate ids`);
	}
}

assertUnique(
	mailCases.map((item) => item.id),
	"mail-cases.json",
);
assertUnique(
	researchCases.map((item) => item.id),
	"research-cases.json",
);

function mutatedMail(item: MailCase): MailFields {
	return { ...item.gold, domain: "example.com", name: "Not The Company" };
}

function mutatedResearch(item: ResearchCase): ResearchBrief {
	return { ...item.gold, notableCustomers: ["Tesla"], positioning: "short" };
}

function rubricSelfTest() {
	const mail = mailCases.map((item) => {
		const gold = scoreMailCase(item.gold, item);
		const mutated = scoreMailCase(mutatedMail(item), item);
		return {
			id: item.id,
			goldScore: gold.score,
			mutatedScore: mutated.score,
			mutatedFailed: mutated.score < 1 || mutated.failures.length > 0,
			ok:
				gold.score === 1 && (mutated.score < 1 || mutated.failures.length > 0),
		};
	});
	const research = researchCases.map((item) => {
		const gold = scoreResearchCase(item.gold, item);
		const mutated = scoreResearchCase(mutatedResearch(item), item);
		return {
			id: item.id,
			goldScore: gold.score,
			mutatedScore: mutated.score,
			mutatedFailed: mutated.score < 1 || mutated.failures.length > 0,
			ok:
				gold.score === 1 && (mutated.score < 1 || mutated.failures.length > 0),
		};
	});
	return {
		mail,
		research,
		ok: mail.every((item) => item.ok) && research.every((item) => item.ok),
	};
}

function baselinePath(suite: "mail" | "research") {
	return join(root, "baseline", `${suite}.json`);
}

function readBaseline(suite: "mail" | "research") {
	const path = baselinePath(suite);
	if (!existsSync(path)) return null;
	return JSON.parse(readFileSync(path, "utf8")) as {
		recordedAt: string;
		model: string;
		predictions: Record<string, unknown>;
	};
}

function scorePredictionSet(
	suite: "mail" | "research",
	predictions: Record<string, unknown>,
) {
	if (suite === "mail") {
		const results = mailCases.map((item) =>
			scoreMailCase((predictions[item.id] ?? {}) as MailFields, item),
		);
		const average =
			results.reduce((sum, item) => sum + item.score, 0) / results.length;
		return { suite, average: Number(average.toFixed(3)), results };
	}
	const results = researchCases.map((item) =>
		scoreResearchCase((predictions[item.id] ?? {}) as ResearchBrief, item),
	);
	const average =
		results.reduce((sum, item) => sum + item.score, 0) / results.length;
	return { suite, average: Number(average.toFixed(3)), results };
}

async function liveMail() {
	const { extractLead } = await import("../agent/lib/lead-extract");
	const predictions: Record<string, MailFields> = {};
	const results = [];
	for (const item of mailCases) {
		const prediction = await extractLead(item.text);
		predictions[item.id] = prediction;
		results.push(scoreMailCase(prediction, item));
	}
	const average =
		results.reduce((sum, item) => sum + item.score, 0) / results.length;
	return {
		suite: "mail" as const,
		average: Number(average.toFixed(3)),
		results,
		predictions: predictions as Record<string, unknown>,
	};
}

async function liveResearch() {
	const [
		{ structureResearchSources },
		{ RESEARCH_SCHEMA, RESEARCH_INSTRUCTIONS },
	] = await Promise.all([
		import("../agent/lib/research-provider"),
		import("../agent/tools/research_company"),
	]);
	const predictions: Record<string, ResearchBrief> = {};
	const results = [];
	for (const item of researchCases) {
		const brief = await structureResearchSources(
			RESEARCH_INSTRUCTIONS,
			`Source: https://example.test\n${item.siteText}`,
			RESEARCH_SCHEMA,
		);
		predictions[item.id] = brief;
		results.push(scoreResearchCase(brief, item));
	}
	const average =
		results.reduce((sum, item) => sum + item.score, 0) / results.length;
	return {
		suite: "research" as const,
		average: Number(average.toFixed(3)),
		results,
		predictions: predictions as Record<string, unknown>,
	};
}

function modelLabel(): string {
	const model = process.env.ZAI_MODEL?.trim();
	return model && model.length > 0 ? model : "ZAI fallback";
}

function printSuite(summary: {
	suite: string;
	average: number;
	results: Array<{ id: string; score: number; failures: string[] }>;
}) {
	const failing = summary.results.filter((item) => item.score < 1);
	console.log(
		`${summary.suite}: average ${summary.average.toFixed(3)} · ${summary.results.length - failing.length}/${summary.results.length} cases at 1.0`,
	);
	for (const item of failing) {
		console.log(
			`  ${item.id}: ${item.score.toFixed(3)}${item.failures.length ? ` · ${item.failures.join("; ")}` : ""}`,
		);
	}
}

async function main() {
	if (mode === "check") {
		const selfTest = rubricSelfTest();
		const baselines = {
			mail: readBaseline("mail"),
			research: readBaseline("research"),
		};
		const checked = [] as Array<ReturnType<typeof scorePredictionSet>>;
		if (baselines.mail) {
			checked.push(scorePredictionSet("mail", baselines.mail.predictions));
		}
		if (baselines.research) {
			checked.push(
				scorePredictionSet("research", baselines.research.predictions),
			);
		}
		const report = {
			mode,
			rubric: {
				ok: selfTest.ok,
				mail: selfTest.mail.length,
				research: selfTest.research.length,
			},
			baselines: {
				mail: baselines.mail?.recordedAt ?? null,
				research: baselines.research?.recordedAt ?? null,
			},
			checked: checked.map((summary) => ({
				suite: summary.suite,
				average: summary.average,
			})),
			ok:
				selfTest.ok && checked.every((summary) => summary.average >= threshold),
		};
		if (asJson) {
			console.log(JSON.stringify(report, null, 2));
		} else {
			console.log(
				`rubric self-test: ${report.rubric.ok ? "pass" : "fail"} (mail ${report.rubric.mail}, research ${report.rubric.research})`,
			);
			if (!baselines.mail && !baselines.research) {
				console.log(
					"baseline: none recorded; run `bun evals/run.ts --record` with a working model provider",
				);
			}
			for (const summary of checked) printSuite(summary as never);
		}
		process.exitCode = report.ok ? 0 : 1;
		return;
	}

	if (only && only !== "mail" && only !== "research") {
		console.error(
			"usage: bun evals/run.ts [--live|--record] [--suite=mail|research] [--json]",
		);
		process.exitCode = 2;
		return;
	}

	try {
		const summaries = [];
		if (!only || only === "mail") summaries.push(await liveMail());
		if (!only || only === "research") summaries.push(await liveResearch());
		if (mode === "record") {
			for (const summary of summaries) {
				const path = baselinePath(summary.suite as "mail" | "research");
				writeFileSync(
					path,
					`${JSON.stringify(
						{
							recordedAt: new Date().toISOString(),
							model: modelLabel(),
							predictions: summary.predictions,
						},
						null,
						2,
					)}\n`,
				);
			}
		}
		const report = {
			mode,
			model: modelLabel(),
			suites: summaries.map((summary) => ({
				suite: summary.suite,
				average: summary.average,
			})),
			ok: summaries.every((summary) => summary.average >= threshold),
		};
		if (asJson) {
			console.log(JSON.stringify(report, null, 2));
		} else {
			console.log(`model: ${report.model} (${mode})`);
			for (const summary of summaries) printSuite(summary);
			if (mode === "record") console.log("baseline written");
		}
		process.exitCode = report.ok ? 0 : 1;
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		const unavailable =
			/api.?key|401|authentication|expired|provider|not configured|x-opencode|missing session|does not exist|ECONNREFUSED|ENOTFOUND|fetch failed/i.test(
				message,
			);
		if (asJson) {
			console.log(
				JSON.stringify(
					{ mode, ok: false, unavailable, error: message.slice(0, 300) },
					null,
					2,
				),
			);
		} else {
			console.error(
				`live model unavailable: ${message.slice(0, 300)}${unavailable ? "" : " (unexpected)"}`,
			);
		}
		process.exitCode = unavailable ? 3 : 1;
	}
}

await main();
