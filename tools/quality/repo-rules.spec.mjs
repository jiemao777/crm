import assert from "node:assert/strict";
import { test } from "node:test";
import {
	CHECKS,
	commentLines,
	DESIGN_OVERRIDE,
	DIRECT_INVALIDATION,
	declaredApiEnv,
	documentedEnv,
	factFieldsInSync,
	INTELLIGENCE_PACKAGE,
	resolveDiffBase,
} from "./repo-rules.mjs";

test("every repository rule passes on the committed tree except changed-line rules", () => {
	for (const [name, check] of Object.entries(CHECKS)) {
		if (name === "changed-lines") continue;
		assert.deepEqual(check(), [], name);
	}
});

test("comments are found in TS and JSX but strings and directives are not comments", () => {
	const source = [
		'const url = "http://a.b/c";',
		"const s = `// not a comment`;",
		"// biome-ignore lint/style: reason",
		"// @ts-expect-error reason",
		"// a real comment",
		"export const P = () => <div>{/* jsx comment */}x</div>;",
		"const y = 1; /* trailing */",
	].join("\n");
	const lines = commentLines(source, "probe.tsx").map((c) => c.line);
	assert.deepEqual(lines.sort(), [5, 6, 7]);
});

test("design overrides are hex colours and arbitrary radii, not tokens", () => {
	assert.ok(DESIGN_OVERRIDE.test('className="text-[#ff0000]"'));
	assert.ok(DESIGN_OVERRIDE.test('className="rounded-[7px]"'));
	assert.ok(!DESIGN_OVERRIDE.test('className="rounded-lg text-primary"'));
	assert.ok(!DESIGN_OVERRIDE.test('href="#section"'));
});

test("model and research SDKs are recognised as intelligence packages", () => {
	for (const name of [
		"ai",
		"openai",
		"@ai-sdk/openai",
		"@anthropic-ai/sdk",
		"@tavily/core",
	])
		assert.ok(INTELLIGENCE_PACKAGE.test(name), name);
	for (const name of ["aid", "@nestjs/common", "zod", "openapi-types"])
		assert.ok(!INTELLIGENCE_PACKAGE.test(name), name);
});

test("env declarations include required and optional properties", () => {
	const declared = declaredApiEnv(
		"class E {\n\tA_B!: string;\n\tC_X?: number;\n}",
	);
	assert.deepEqual([...declared].sort(), ["A_B", "C_X"]);
	const documented = documentedEnv('AA="1"\n# BB=\nC_D=""\n');
	assert.deepEqual([...documented].sort(), ["AA", "BB", "C_D"]);
});

test("fact fields and API fact columns must match", () => {
	const agent =
		'const FIELDS = {\n\tname: { column: null },\n\ttitle: { column: "title" },\n\ttenure: { column: "tenure" },\n} as const;';
	const api =
		'const FACT_COLUMNS: Record<string, string | undefined> = {\n\ttitle: "title",\n};';
	assert.equal(factFieldsInSync(agent, api).length, 1);
	assert.deepEqual(
		factFieldsInSync(
			agent,
			api.replace('title: "title",', 'title: "title",\n\ttenure: "tenure",'),
		),
		[],
	);
});

test("direct query invalidation is recognised", () => {
	assert.ok(
		DIRECT_INVALIDATION.test("queryClient.invalidateQueries({ queryKey })"),
	);
	assert.ok(DIRECT_INVALIDATION.test("void client.refetchQueries(key)"));
	assert.ok(!DIRECT_INVALIDATION.test("cache.company(id)"));
});

test("resolveDiffBase falls back on empty or all-zero git SHAs", () => {
	assert.equal(resolveDiffBase(undefined), "HEAD");
	assert.equal(resolveDiffBase("abc1234"), "abc1234");
	assert.notEqual(
		resolveDiffBase("0000000000000000000000000000000000000000"),
		"0000000000000000000000000000000000000000",
	);
	assert.ok(["HEAD~1", "HEAD"].includes(resolveDiffBase("")));
});
