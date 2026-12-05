import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import type { RegressionFixture, Usage } from "./crm-assistant-regression-db";
import {
	button,
	cancel,
	generated,
	instruction,
	openAssistantTask,
} from "./crm-assistant-regression-ui";

export async function verifyCustomerAdvice(
	page: Page,
	fixture: RegressionFixture,
	hasRecords: boolean,
	readUsage: () => Promise<Usage>,
) {
	const existing = new Set((await readUsage()).map(({ id }) => id));
	const normalize = (value: string | null) =>
		(value ?? "")
			.replace(/\s+/gu, " ")
			.replace(/\p{Cc}/gu, "")
			.trim();
	const { company, communication, unavailable } = fixture;
	const companyLabel = normalize(company.name).slice(0, 200);
	const sources = [
		...(hasRecords
			? [
					{
						label: normalize(communication.subject).slice(0, 240),
						body: normalize(communication.body).slice(0, 1000),
						dated: true,
					},
				]
			: []),
		{
			label: `${companyLabel} · 客户简介`,
			body: normalize(company.description).slice(0, 1000),
			dated: false,
		},
		{
			label: `${companyLabel} · 产品意向`,
			body: normalize(company.productInterest).slice(0, 1000),
			dated: false,
		},
	].filter(({ body }) => body.length > 0);
	const advice = await openAssistantTask(page, "沟通建议");
	const generate = button(advice, "生成建议");
	const evidenceHeading = { name: "建议与依据", exact: true };
	const heading = advice.getByRole("heading", evidenceHeading);
	if (!sources.length) {
		const alert = advice.getByRole("alert");
		await alert.waitFor();
		assert.match(await alert.innerText(), /该客户没有可读的沟通记录/);
		assert.equal(await generate.count(), 0);
		assert.equal(await heading.count(), 0);
	} else {
		await advice.getByText(company.name, { exact: true }).waitFor();
		assert.equal(
			await instruction(advice).inputValue(),
			"",
			"Customer advice must run with no extra instruction",
		);
		await generate.click();
		await generated(heading, advice, 95000);

		const recommendations = await advice
			.locator("section")
			.filter({ has: page.getByRole("heading", evidenceHeading) })
			.getByRole("listitem")
			.all();
		let quotedCommunication = false;
		for (const recommendation of recommendations) {
			const figures = await recommendation.locator("figure").all();
			assert(figures.length > 0, "A recommendation had no evidence");
			for (const figure of figures) {
				const caption = await figure.locator("figcaption").innerText();
				const quote = (await figure.locator("blockquote").innerText()).trim();
				const source = sources.find(({ label, dated }) =>
					dated ? caption.startsWith(`${label} · `) : caption === label,
				);
				assert(
					source && quote && source.body.includes(quote),
					"Customer advice quoted text outside its indicated readable source",
				);
				if (source.dated) quotedCommunication = true;
			}
		}

		const confirmations = await advice
			.locator("section")
			.filter({
				has: page.getByRole("heading", { name: "待确认", exact: true }),
			})
			.getByRole("listitem")
			.allTextContents();
		assert(
			recommendations.length || confirmations.some((text) => text.trim()),
			"Customer advice should provide grounded recommendations or items to verify",
		);
		if (hasRecords) {
			assert(
				quotedCommunication,
				"Customer advice omitted the communication record",
			);
			const toConfirm = confirmations.join("\n");
			assert.match(toConfirm, /报价|价格|单价/);
			assert.match(toConfirm, /交期|交货|交付|到货|发货/);
		}
	}

	const output = await advice.innerText();
	assert(!output.includes(unavailable.subject));
	assert.doesNotMatch(output, /\b962\b|insulated tumblers|保温[杯壶瓶]/i);
	assert.equal(
		await advice
			.getByRole("button", { name: /核对并保存|确认保存|打开邮件编辑器|发送/ })
			.count(),
		0,
		"Advice must not expose a business write action",
	);
	await cancel(advice);

	const calls = (await readUsage()).filter(({ id }) => !existing.has(id));
	if (sources.length) {
		assert(calls.some(({ succeeded, task }) => succeeded && task === "advice"));
		assert(calls.every(({ task }) => task === "advice"));
		console.log(
			hasRecords
				? "PASS 客户详情沟通建议（补充说明留空，核对沟通原文及待确认事项）"
				: "PASS 客户详情沟通建议（仅参考客户资料，无不可读邮件内容）",
		);
	} else {
		assert.deepEqual(
			calls,
			[],
			"Empty customer advice must not call the model",
		);
		console.log("PASS 客户详情沟通建议（没有可读资料时提示并禁止生成）");
	}
}
