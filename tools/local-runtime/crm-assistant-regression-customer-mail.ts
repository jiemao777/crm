import assert from "node:assert/strict";
import type { Locator, Page } from "playwright-core";
import type { CustomerMailSource, Usage } from "./crm-assistant-regression-db";
import {
	button,
	cancel,
	field,
	generated,
	instruction,
	openAssistantTask,
} from "./crm-assistant-regression-ui";

type CustomerMailTarget = {
	company: { name: string; expectedRecipient: string | null };
};
type CustomerMailFixture = CustomerMailTarget & {
	expectedFacts?: readonly RegExp[];
	unexpectedFacts?: readonly RegExp[];
	checkDraft?: (subject: string, body: string) => void;
	scenario?: string;
};

async function verifyContext(
	page: Page,
	surface: Locator,
	company: CustomerMailTarget["company"],
) {
	const displayed = (name: string) =>
		surface
			.locator("dl > div")
			.filter({ has: page.getByText(name, { exact: true }) })
			.locator("dd");
	assert(
		(await displayed("关联客户").innerText()) === company.name,
		"Customer mail references the wrong company",
	);
	assert(
		(await displayed("预选收件人").innerText()) ===
			(company.expectedRecipient ?? "请在邮件编辑器中选择"),
		company.expectedRecipient
			? "Customer mail did not preselect the expected recipient"
			: "Customer mail did not flag the missing recipient for review",
	);
	assert.equal(await displayed("参考邮件").count(), 0);
}

async function openCustomerMail(
	page: Page,
	company: CustomerMailTarget["company"],
) {
	const surface = await openAssistantTask(page, "邮件创作");
	const alert = surface.getByRole("alert");
	await instruction(surface).or(alert).first().waitFor();
	assert(!(await alert.isVisible()), "Customer mail context could not load");
	await verifyContext(page, surface, company);
	assert.equal(await button(surface, "打开邮件编辑器").count(), 0);
	return surface;
}

export async function verifyCustomerMailRecipient(
	page: Page,
	{ company }: CustomerMailTarget,
) {
	assert(company.expectedRecipient, "A known recipient is required");
	const surface = await openCustomerMail(page, company);
	await cancel(surface);
	console.log("PASS 客户详情邮件创作（核对预选收件人并取消）");
}

export async function verifyCustomerMail(
	page: Page,
	{
		company,
		expectedFacts = [],
		unexpectedFacts = [],
		checkDraft,
		scenario,
	}: CustomerMailFixture,
) {
	const surface = await openCustomerMail(page, company);
	assert(
		(await instruction(surface).inputValue()) === "",
		"Customer mail must generate with blank instructions",
	);
	await button(surface, "生成草稿").click();

	const subject = field(surface, "邮件主题");
	const body = field(surface, "邮件正文");
	await generated(body, surface, 90000).catch((cause: unknown) => {
		throw new Error(
			`Customer mail generation failed (${scenario ?? "customer inquiry"})`,
			{ cause },
		);
	});
	const generatedSubject = await subject.inputValue();
	const generatedBody = await body.inputValue();
	assert(generatedSubject.trim(), "Customer mail did not generate a subject");
	assert(
		generatedBody
			.trim()
			.split(/\n\s*\n/)
			.some(
				(paragraph) =>
					paragraph.trim().split(/\s+/).length >= 8 ||
					(paragraph.match(/\p{Script=Han}/gu)?.length ?? 0) >= 12,
			),
		"Customer mail did not generate a substantive message",
	);
	for (const [index, fact] of expectedFacts.entries()) {
		assert(
			new RegExp(fact).test(generatedBody),
			`Customer mail omitted source fact ${index + 1} (${scenario ?? "customer inquiry"})`,
		);
	}
	for (const fact of unexpectedFacts) {
		assert(
			!new RegExp(fact).test(`${generatedSubject}\n${generatedBody}`),
			`Customer mail included unsupported details (${scenario ?? "customer inquiry"}): ${fact}`,
		);
	}
	checkDraft?.(generatedSubject, generatedBody);
	await verifyContext(page, surface, company);

	const editedSubject = "QA customer mail draft";
	const editedBody = "Could you confirm the preferred carton dimensions?";
	await subject.fill(editedSubject);
	await body.fill(editedBody);
	assert(
		(await subject.inputValue()) === editedSubject &&
			(await body.inputValue()) === editedBody &&
			(await button(surface, "打开邮件编辑器").isEnabled()),
		"Customer mail edits were not retained in the assistant draft",
	);
	await cancel(surface);
	if (scenario) {
		console.log(
			`PASS 客户详情邮件创作（补充说明留空，${scenario}，编辑并取消）`,
		);
		return;
	}
	console.log(
		company.expectedRecipient
			? "PASS 客户详情邮件创作（补充说明留空，预选收件人，编辑并取消）"
			: "PASS 客户详情邮件创作（补充说明留空，无收件人时提示选择，编辑并取消）",
	);
}

const unknownProduct =
	/\b(?:which|what|any specific)\s+(?:types? of\s+)?(?:products?|items?)\b|\b(?:confirm|specify|provide|share)\s+(?:the |your )?(?:specific |exact )?(?:products?|items?)\b|\b(?:products?|items?)\s+you(?:['’]re| are| would| may| need| want)|\b(?:product|item)\s+(?:name|type|details|requirements|preferences|specifications)\b|(?:哪些|哪种|哪種|哪款|什么|何种|什麼|請提供|请提供|告知|确认|確認|请问|請問)[^。！？]{0,20}(?:产品|產品|商品)/iu;

function verifyPendingTerms(subject: string, body: string) {
	for (const clause of `${subject}\n${body}`.split(
		/\n|[。！？；;]|(?<=[.!?])\s+/u,
	)) {
		if (
			!/\b(?:pric(?:e|ing)|lead\s*time|delivery\s+(?:date|time|schedule))\b|报价|報價|价格|價格|单价|單價|交期|交货日期|交貨日期/iu.test(
				clause,
			)
		)
			continue;
		if (
			/\b(?:pricing|quotation|quote) (?:request|inquiry)\b|(?:询价|詢價|报价请求|報價請求)\s*$/iu.test(
				clause,
			)
		)
			continue;
		assert.match(
			clause,
			/\b(?:confirm(?:ed|ation)?|pending|check|verify|after|once|before|discuss|subject to|to be determined)\b|待确认|待確認|未确认|未確認|再确认|再確認|核实|核實|确认后|確認後|确认(?:价格|报价|交期)|確認(?:價格|報價|交期)/iu,
			"Customer mail presented a commercial term without indicating that it was pending",
		);
		assert.doesNotMatch(
			clause,
			/[$€£¥￥]\s*\d|\b(?:USD|EUR|GBP|CNY|RMB)\s*\d|\d+\s*(?:元|美元|人民币|天|日|周|週|月|(?:business\s+)?(?:days?|weeks?|months?)\b)|\b(?:next (?:week|month)|in stock|fixed|guaranteed)\b|保证|保證|现货|現貨/iu,
			"Customer mail invented a price or lead time",
		);
	}
}

export async function verifyAdditionalCustomerMail(
	page: Page,
	company: CustomerMailTarget["company"] & { id: string },
	loadCustomer: (company: { id: string; name: string }) => Promise<void>,
	setCommunication: (source: CustomerMailSource) => Promise<void>,
	readUsage: () => Promise<Usage>,
	recordFailure: (error: unknown) => void,
) {
	await setCommunication("quantityOnly");
	await loadCustomer(company);
	await verifyCustomerMail(page, {
		company,
		scenario: "只有数量时保留 482，询问具体产品",
		expectedFacts: [/\b482\b/u, unknownProduct],
		unexpectedFacts: [
			/\b(?:amber glass|ceramic mugs?|ceramic cups?|insulated tumblers?)\b|玻璃[瓶罐]|陶瓷(?:马克)?杯|保温[杯壶瓶]/iu,
		],
		checkDraft: verifyPendingTerms,
	}).catch(recordFailure);

	await setCommunication("multipleProducts");
	await loadCustomer(company);
	const priorCalls = new Set((await readUsage()).map(({ id }) => id));
	await verifyCustomerMail(page, {
		company,
		scenario: "两款产品各自保留数量、单位和容量，报价和交期仍待确认",
		checkDraft(subject, body) {
			const clauses = body
				.normalize("NFKC")
				.split(
					/\n|[。！？；;，,]|(?<=[.!?])\s+|(?:和|及|以及|与|與|\band\b)\s*(?=\d)/iu,
				);
			for (const { product, count, capacity, numbers } of [
				{
					product: /琥珀色?玻璃瓶|amber\s+glass\s+bottles?/iu,
					count: /\b36\s*(?:箱|(?:cartons?|boxes|cases?)\b)/iu,
					capacity: /\b250\s*(?:毫升|(?:ml|millilit(?:er|re)s?)\b)/iu,
					numbers: ["250", "36"],
				},
				{
					product:
						/蓝色陶瓷(?:马克)?杯|藍色陶瓷(?:馬克)?杯|blue\s+ceramic\s+(?:coffee\s+)?(?:cups?|mugs?)/iu,
					count: /\b79\s*(?:套|sets?\b)/iu,
					capacity: /\b560\s*(?:毫升|(?:ml|millilit(?:er|re)s?)\b)/iu,
					numbers: ["560", "79"],
				},
			]) {
				assert(
					clauses.some(
						(clause) =>
							product.test(clause) &&
							count.test(clause) &&
							capacity.test(clause) &&
							(clause.match(/\d+/gu) ?? []).sort().join(",") ===
								numbers.join(","),
					),
					`Customer mail did not keep ${product} with its own quantity, unit and capacity`,
				);
			}
			verifyPendingTerms(subject, body);
		},
	});
	const attempts = (await readUsage()).filter(
		({ id, task }) => task === "mail" && !priorCalls.has(id),
	);
	assert(attempts.length > 0 && attempts.length <= 2);
	if (!attempts.some(({ succeeded }) => succeeded)) {
		assert.equal(attempts.length, 2);
		console.log("PASS 两款产品的预览在两次模型调用超时后保留原文商品清单");
	}
}
