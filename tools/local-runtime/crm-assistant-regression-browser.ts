import assert from "node:assert/strict";
import type { BrowserContext, Locator, Page } from "playwright-core";
import { verifyCustomerAdvice } from "./crm-assistant-regression-customer-advice";
import {
	verifyAdditionalCustomerMail,
	verifyCustomerMail,
	verifyCustomerMailRecipient,
} from "./crm-assistant-regression-customer-mail";
import {
	type CustomerMailSource,
	inquiryBody,
	inquirySubject,
	onlyRecipient,
	type RegressionFixture,
	type Usage,
} from "./crm-assistant-regression-db";
import { extractCustomer } from "./crm-assistant-regression-intake";
import {
	button,
	cancel,
	dialog,
	field,
	generated,
	instruction,
	openAssistantTask,
	packingDimensions,
} from "./crm-assistant-regression-ui";

type Input = Record<string, unknown>;
const object = (value: unknown): Input =>
	value && typeof value === "object" ? (value as Input) : {};

export async function protectBrowser(
	context: BrowserContext,
	base: string,
	fixture: RegressionFixture,
	accountId?: string,
) {
	const unexpected: string[] = [];
	const draftIds = new Set<string>();
	await context.route("**/*", async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		if (url.origin !== base) return route.abort();
		if (["GET", "HEAD"].includes(request.method())) return route.continue();

		const prefix = "/api/trpc/";
		if (request.method() !== "POST" || !url.pathname.startsWith(prefix)) {
			unexpected.push(`${request.method()} ${url.pathname}`);
			return route.abort();
		}
		const methods = decodeURIComponent(url.pathname.slice(prefix.length)).split(
			",",
		);
		if (methods.length === 1 && methods[0] === "mailAccounts.syncForeground")
			return route.abort();
		const batch = url.searchParams.has("batch");
		const payload = object(request.postDataJSON());
		const allowed = methods.every((method, index) => {
			const input = batch ? object(payload[index]) : payload;
			switch (method) {
				case "crmAssistant.draft": {
					const source = object(input.source);
					if (source.kind === "company") {
						if (
							input.expectedCompanyId !== source.companyId ||
							input.instruction !== ""
						)
							return false;
						if (source.companyId === fixture.customerMailCompany.id)
							return input.task === "mail" && input.expectedMessageId === null;
						return (
							source.companyId === fixture.company.id &&
							((input.task === "reply" &&
								input.expectedMessageId === fixture.messageId) ||
								((input.task === "followup" ||
									input.task === "advice" ||
									input.task === "mail") &&
									input.expectedMessageId === null))
						);
					}
					return (
						source.kind === "mail" &&
						((source.threadId === fixture.threadId &&
							source.messageId === fixture.messageId) ||
							(source.threadId === fixture.older.threadId &&
								source.messageId === fixture.older.messageId &&
								(input.task === "reply" || input.task === "followup")))
					);
				}
				case "crmAssistant.polish":
				case "crmAssistant.suggestSetup":
				case "companies.aiExtract":
					return true;
				case "google.markThreadRead":
					return (
						(input.threadId === fixture.threadId ||
							input.threadId === fixture.older.threadId) &&
						input.read === true
					);
				case "google.startCompose": {
					const initial = object(input.initialMessage);
					return input.mode === "REPLY"
						? input.messageId === fixture.messageId
						: input.mode === "NEW" &&
								initial.subject === fixture.draftSubject &&
								onlyRecipient(initial.to, fixture.recipient);
				}
				case "mailAccounts.selectSender":
					return (
						Boolean(accountId) &&
						input.accountId === accountId &&
						input.aliasId === null &&
						typeof input.draftId === "string" &&
						draftIds.has(input.draftId)
					);
				case "google.saveDraft":
					return (
						typeof input.draftId === "string" &&
						draftIds.has(input.draftId) &&
						(input.subject === fixture.draftSubject ||
							input.subject === `Re: ${inquirySubject}`) &&
						onlyRecipient(input.to, fixture.recipient)
					);
				default:
					return false;
			}
		});
		if (!allowed) {
			unexpected.push(...methods);
			return route.abort();
		}
		if (!methods.includes("google.startCompose")) return route.continue();

		const response = await route.fetch({ maxRedirects: 0 });
		const body: unknown = await response.json();
		for (const [index, method] of methods.entries()) {
			if (method !== "google.startCompose") continue;
			const entry = object(batch && Array.isArray(body) ? body[index] : body);
			const draft = object(object(object(entry.result).data).draft);
			if (typeof draft.id === "string") draftIds.add(draft.id);
		}
		return route.fulfill({ response });
	});
	return unexpected;
}

const labels = {
	reply: "辅助回复",
	advice: "沟通建议",
	polish: "沟通润色",
	customer: "AI 新建客户",
	followup: "写跟进",
	mail: "邮件创作",
	settings: "智能配置",
};

async function verifyDefaultReply(surface: Locator) {
	await surface.getByText(new RegExp(inquirySubject)).waitFor();
	assert.equal(
		await instruction(surface).inputValue(),
		"",
		"Reply instructions must be blank in the default flow",
	);
	await button(surface, "生成草稿").click();
	const body = field(surface, "回复草稿");
	await generated(body, surface, 95000);
	const text = await body.inputValue();
	for (const fact of [
		/\b317\b/,
		/amber glass jars/i,
		packingDimensions,
		/pric(?:e|ing)|quot(?:e|ation)/i,
		/delivery|lead time/i,
	])
		assert.match(text, fact, "Reply did not use the expected inquiry");
	assert.match(
		text,
		/\n\s*\n\S/,
		"Reply needs a substantive response paragraph",
	);
	return { body, text };
}

async function generateFollowupDraft(surface: Locator, quantity: string) {
	await button(surface, "生成草稿").click();
	const body = field(surface, "跟进草稿");
	await generated(body, surface);
	const text = await body.inputValue();
	const [facts, actions, confirm] = text.split("\n\n");
	assert(
		facts?.startsWith("已确认事实\n- ") &&
			facts.includes(quantity) &&
			actions?.startsWith("后续待办\n- ") &&
			confirm?.startsWith("待确认\n- "),
		"Follow-up is missing substantive sections or the exact recorded quantity",
	);
	assert(
		/价格|报价|单价|\b(?:price|pricing|quote|quotation)\b/iu.test(confirm) &&
			/交期|交货|交付|\b(?:delivery|lead\s+time)\b/iu.test(confirm),
		"Follow-up did not flag both price and delivery for verification",
	);
	return { body, text, facts, actions };
}

async function reviewFollowup(
	page: Page,
	surface: Locator,
	draft: { body: Locator; text: string },
	companyName: string,
	mailSubject?: string,
) {
	const edited = `${draft.text}\n\n验收补充：核实外箱规格。`;
	await draft.body.fill(edited);
	await button(surface, "核对并保存").click();
	const review = dialog(page, "确认保存跟进");
	await button(review, "确认保存").waitFor();
	await review.getByText(companyName, { exact: true }).waitFor();
	if (mailSubject) {
		const reference = review
			.locator("dl > div")
			.filter({ has: page.getByText("参考邮件", { exact: true }) })
			.locator("dd");
		assert(
			(await reference.innerText()).split(" · ")[0] === mailSubject,
			"The follow-up review references the wrong email",
		);
	}
	const reviewed = field(review, "跟进草稿");
	assert.equal(await reviewed.inputValue(), edited);
	assert.equal(await reviewed.isEditable(), false);
	await button(review, "返回编辑").click();
	await cancel(surface);
}

async function reviewEmail(
	page: Page,
	recipient: string,
	native: Locator,
	subject: string,
	marker: string,
	sender?: string,
	chooseSender = false,
) {
	await native.waitFor();
	assert.equal(await field(native, "主题").inputValue(), subject);
	await field(native, "撰写邮件内容")
		.getByText(marker, { exact: true })
		.waitFor();
	const send = button(native, "发送");
	if (sender && chooseSender && (await send.isDisabled())) {
		await native
			.getByRole("combobox", { name: "选择发件邮箱", exact: true })
			.click();
		const option = page.getByRole("option").filter({ hasText: sender });
		assert.equal(await option.count(), 1, "Expected one owned sending mailbox");
		await option.click();
	}
	await send.click();
	const review = page.getByRole("alertdialog", {
		name: "发送前确认",
		exact: true,
	});
	await review.waitFor();
	const text = await review.innerText();
	assert(
		text.includes(subject) &&
			text.includes(recipient) &&
			(!sender || text.includes(sender)),
		"Send review has the wrong subject or recipient",
	);
	await cancel(review);
	assert(await native.isVisible());
	assert.equal(await field(native, "主题").inputValue(), subject);
	await button(native, "关闭").click();
	await native.waitFor({ state: "hidden" });
}

export async function reviewCustomerReply(
	page: Page,
	fixture: RegressionFixture,
	sender?: string,
) {
	const reply = await openAssistantTask(page, labels.reply);
	await reply.getByText(fixture.company.name, { exact: true }).waitFor();
	const { body, text } = await verifyDefaultReply(reply);
	assert.doesNotMatch(text, /\b(?:73|962)\b|ceramic mugs|insulated tumblers/i);
	const revised = `${text}\n\nPlease confirm the preferred packing format.`;
	await body.fill(revised);
	assert.equal(await body.inputValue(), revised);
	await button(reply, "打开邮件编辑器").click();
	await reviewEmail(
		page,
		fixture.recipient,
		dialog(page, "回复"),
		`Re: ${inquirySubject}`,
		"Please confirm the preferred packing format.",
		sender,
	);
	console.log("PASS 客户详情辅助回复（最近可读来信，修改带到发送确认后取消）");
}

export async function reviewMailReply(
	page: Page,
	fixture: RegressionFixture,
	sender?: string,
) {
	const reply = await openAssistantTask(page, labels.reply);
	const { body: replyBody, text: replyText } = await verifyDefaultReply(reply);
	const replyEdit = "Could you confirm the preferred packing format?";
	await replyBody.fill(`${replyText}\n\n${replyEdit}`);
	await button(reply, "打开邮件编辑器").click();
	await reviewEmail(
		page,
		fixture.recipient,
		dialog(page, "回复"),
		`Re: ${inquirySubject}`,
		replyEdit,
		sender,
	);
	console.log("PASS 辅助回复（补充说明留空，发送前确认并取消）");
}

export async function reviewNewMail(
	page: Page,
	fixture: RegressionFixture,
	sender?: string,
) {
	const mail = await openAssistantTask(page, labels.mail);
	await mail.getByText(new RegExp(inquirySubject)).waitFor();
	assert(
		(await mail.innerText()).includes(fixture.recipient),
		"New mail has the wrong recommended recipient",
	);
	await instruction(mail).fill(
		"Thank the buyer. Preserve the exact product and quantity, acknowledge the request for carton dimensions, and state that price and delivery date remain unconfirmed. Avoid new promises.",
	);
	await button(mail, "生成草稿").click();
	const mailBody = field(mail, "邮件正文");
	await generated(mailBody, mail);
	const mailText = await mailBody.inputValue();
	for (const fact of [/317/, /cork lids/i, packingDimensions])
		assert.match(mailText, fact, "New email did not use the selected inquiry");
	const mailSubject = field(mail, "邮件主题");
	assert(
		(await mailSubject.inputValue()).trim(),
		"AI did not generate a new email subject",
	);
	const mailEdit = "Please let me know your preferred packaging.";
	await mailSubject.fill(fixture.draftSubject);
	await mailBody.fill(`${mailText}\n\n${mailEdit}`);
	await button(mail, "打开邮件编辑器").click();
	await reviewEmail(
		page,
		fixture.recipient,
		dialog(page, "新邮件"),
		fixture.draftSubject,
		mailEdit,
		sender,
		true,
	);
	console.log("PASS 邮件创作（发送前确认并取消）");
}

export async function verifyCustomerAssistant(
	page: Page,
	workspace: string,
	fixture: RegressionFixture,
	readUsage: () => Promise<Usage>,
	sources: {
		setCommunication: (source: CustomerMailSource) => Promise<void>;
		addReadableMail: () => Promise<void>;
		recordFailure: (error: unknown) => void;
	},
	addressedCustomer:
		| { id: string; name: string; expectedRecipient: string }
		| undefined,
	sender?: string,
) {
	const loadCustomer = async (
		company: { id: string; name: string } = fixture.company,
	) => {
		await page.goto(`${workspace}/companies/${encodeURIComponent(company.id)}`);
		await page
			.getByRole("heading", { name: company.name, exact: true })
			.first()
			.waitFor();
	};
	const existing = new Set((await readUsage()).map(({ id }) => id));
	await loadCustomer();
	for (const [name, message] of [
		[labels.reply, "该客户在你的邮箱中没有可回复的来信"],
		[labels.followup, "该客户没有可读的沟通记录"],
	] as const) {
		const empty = await openAssistantTask(page, name);
		const alert = empty.getByRole("alert");
		await alert.waitFor();
		assert((await alert.innerText()).includes(message));
		assert.equal(await button(empty, "生成草稿").count(), 0);
		await cancel(empty);
		console.log(`PASS 客户详情${name}（无可读资料提示，禁止生成）`);
	}
	assert.deepEqual(
		(await readUsage()).filter(({ id }) => !existing.has(id)),
		[],
		"An empty customer context must not call the model",
	);

	await verifyCustomerAdvice(page, fixture, false, readUsage);

	const unsupportedQuantity =
		/\p{Nd}|\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|dozen|hundred|thousand)(?:[ -][\p{L}-]+){0,3}\s+(?:units?|pieces?|sets?|mugs?|cups?)\b|[零一二两兩三四五六七八九十百千万萬]+\s*(?:个|個|件|套|只|隻|箱)/iu;
	const unrelatedProducts =
		/amber\s+glass\s+jars?|insulated\s+tumblers?|琥珀色?玻璃罐|保温[杯壶瓶]/iu;
	await sources.setCommunication("productOnly");
	await loadCustomer(fixture.customerMailCompany);
	await verifyCustomerMail(page, {
		company: fixture.customerMailCompany,
		scenario: "只有产品时保留绿色陶瓷杯，未补写数量",
		expectedFacts: [
			/绿色陶瓷(?:马克)?杯|green\s+ceramic\s+(?:coffee\s+)?(?:mugs?|cups?)/iu,
		],
		unexpectedFacts: [unsupportedQuantity, unrelatedProducts],
	}).catch(sources.recordFailure);

	await sources.setCommunication("noProductOrQuantity");
	await loadCustomer(fixture.customerMailCompany);
	await verifyCustomerMail(page, {
		company: fixture.customerMailCompany,
		scenario: "产品和数量都缺失时请客户确认，未补写具体值",
		expectedFacts: [
			/\b(?:which|what|any specific)\s+(?:types? of\s+)?(?:products?|items?)\b|\b(?:products?|items?)\s+you(?:['’]re| are| would| may| need| want)|\b(?:product|item)\s+(?:details|requirements|preferences|specifications)\b|(?:哪些|哪种|哪款|什么|何种|什麼|請提供|请提供)[^。！？]{0,20}(?:产品|產品|商品)/iu,
		],
		unexpectedFacts: [
			unsupportedQuantity,
			unrelatedProducts,
			/陶瓷(?:马克)?杯|ceramic\s+(?:coffee\s+)?(?:mugs?|cups?)/iu,
		],
	}).catch(sources.recordFailure);

	await verifyAdditionalCustomerMail(
		page,
		fixture.customerMailCompany,
		loadCustomer,
		sources.setCommunication,
		readUsage,
		sources.recordFailure,
	).catch(sources.recordFailure);
	await sources.addReadableMail();
	await sources.setCommunication("complete");
	await loadCustomer();
	await reviewCustomerReply(page, fixture, sender);

	const followup = await openAssistantTask(page, labels.followup);
	await followup.getByText(fixture.company.name, { exact: true }).waitFor();
	assert.equal(await instruction(followup).inputValue(), "");
	const draft = await generateFollowupDraft(followup, "482");
	assert.match(draft.facts, /陶瓷(?:马克|咖啡)?杯|ceramic\s+(?:mugs?|cups?)/iu);
	assert.match(
		draft.actions,
		/(?:外盒|外箱|包装盒|纸箱).{0,8}(?:尺寸|规格)|(?:carton|box|packaging)\s+(?:dimensions|size)/iu,
	);
	assert.doesNotMatch(draft.text, /\b(?:73|317|962)\b/);
	await reviewFollowup(page, followup, draft, fixture.company.name);
	console.log("PASS 客户详情写跟进（补充说明留空，三段草稿可编辑，未保存）");
	await verifyCustomerAdvice(page, fixture, true, readUsage);
	await verifyCustomerMail(page, {
		company: fixture.company,
		expectedFacts: [
			/\b482\b/,
			/陶瓷(?:马克)?杯|ceramic (?:coffee )?(?:mugs?|cups?)/i,
		],
	});
	if (addressedCustomer) {
		await page.goto(
			`${workspace}/companies/${encodeURIComponent(addressedCustomer.id)}`,
		);
		await page
			.getByRole("heading", { name: addressedCustomer.name, exact: true })
			.first()
			.waitFor();
		await verifyCustomerMailRecipient(page, { company: addressedCustomer });
	}
}

export async function verifyAssistant(
	page: Page,
	fixture: RegressionFixture,
	expected: {
		source: string;
		sender?: string;
		websiteRule: "BLOCK" | "WARN" | "IGNORE";
	},
	readUsage: () => Promise<Usage>,
) {
	const sidebar = page.locator("#global-assistant");
	const open = (name: string) => openAssistantTask(page, name);
	const selectedInquiry = async (surface: Locator) => {
		await surface.getByText(new RegExp(inquirySubject)).waitFor();
	};

	await page
		.getByRole("heading", { name: inquirySubject, exact: true })
		.waitFor({ timeout: 20000 });
	await button(page, "打开聊天").click();
	for (const name of [...Object.values(labels), "AI 使用效果"])
		await button(sidebar, name).waitFor();

	await reviewMailReply(page, fixture, expected.sender);

	const advice = await open(labels.advice);
	await selectedInquiry(advice);
	await instruction(advice).fill(
		"给两条下一步建议，引用原文的数量和纸箱尺寸，并标出待确认的报价和交期。",
	);
	await button(advice, "生成建议").click();
	await generated(
		advice.getByRole("heading", { name: "建议与依据" }),
		advice,
		95000,
	);
	const quotes = await advice.locator("blockquote").allTextContents();
	assert(
		quotes.length && quotes.every((quote) => inquiryBody.includes(quote)),
		"Advice did not provide literal citations",
	);
	assert.match(await advice.innerText(), /待确认[\s\S]*(报价|价格|交期|交付)/);
	await cancel(advice);
	console.log("PASS 沟通建议");

	const followup = await open(labels.followup);
	await selectedInquiry(followup);
	assert.match(await followup.innerText(), /关联客户/);
	assert.equal(await instruction(followup).inputValue(), "");
	const followupDraft = await generateFollowupDraft(followup, "317");
	await reviewFollowup(
		page,
		followup,
		followupDraft,
		fixture.company.name,
		inquirySubject,
	);
	console.log("PASS 写跟进");

	await reviewNewMail(page, fixture, expected.sender);

	const prompt = field(sidebar, "向 CRM 助手提问");
	const original =
		"Hi Casey, thanks for asking about 317 amber glass jars with cork lids. We cannot confirm a price or a delivery date yet.";
	await prompt.fill(original);
	const polish = await open(labels.polish);
	assert.equal(await field(polish, "原文").inputValue(), original);
	await button(polish, "开始润色").click();
	const copy = button(polish, "复制润色稿");
	await generated(copy, polish);
	const revision = field(polish, "润色稿");
	const revived = await revision.inputValue();
	for (const fact of [
		/317/,
		/cork lids/i,
		/cannot|can’t|can't|not yet|unable/i,
		/pric(e|ing)/i,
		/delivery date/i,
	])
		assert.match(revived, fact, "Polishing changed an important fact");
	await revision.fill(`${revived} Thank you for your patience.`);
	const clipboardWrite = await page.evaluateHandle(() => {
		const clipboard = navigator.clipboard;
		const writeText = clipboard.writeText;
		let written: string | undefined;
		clipboard.writeText = async (text) => {
			await writeText.call(clipboard, text);
			written = text;
		};
		return {
			get text() {
				return written;
			},
			restore() {
				clipboard.writeText = writeText;
			},
		};
	});
	try {
		await copy.click();
		await page.getByText("已复制润色稿", { exact: true }).waitFor();
		assert.equal(
			await clipboardWrite.evaluate((result) => result.text),
			await revision.inputValue(),
		);
	} finally {
		await clipboardWrite.evaluate((result) => result.restore());
		await clipboardWrite.dispose();
	}
	await button(polish, "关闭").first().click();
	await polish.waitFor({ state: "hidden" });
	console.log("PASS 沟通润色");

	const lead = `Company: Cedar Harbor Packaging QA\nLead source: ${expected.source}\nCould you quote red glazed ceramic mugs?`;
	await prompt.fill(lead);
	const customer = await open(labels.customer);
	const leadInput = field(customer, "邮件正文或客户资料");
	assert.equal(await leadInput.inputValue(), lead);
	await extractCustomer(customer);
	const plainProduct = await field(customer, /^产品范围/).inputValue();
	assert.match(plainProduct, /ceramic\s+mugs?|陶瓷杯/i);
	assert.doesNotMatch(
		plainProduct,
		/\d/,
		"An unwritten product specification appeared in the range",
	);
	await cancel(customer);
	assert.equal(await prompt.inputValue(), lead);
	await prompt.fill("");
	console.log("PASS AI 新建客户（助手输入自动带入，产品未写规格时不补写）");

	const ruleLabels = { BLOCK: "阻止", WARN: "提醒", IGNORE: "不检查" };
	const next = expected.websiteRule === "WARN" ? "BLOCK" : "WARN";
	const setup = await open(labels.settings);
	await field(setup, "希望解决的问题（可选）").fill(
		next === "WARN"
			? "不同客户可能共用一个官网，录入时希望提醒并允许人工核实后继续。只评估客户判重的网址字段。"
			: "共用官网已经导致客户重复录入，希望阻止重复网址的录入。只评估客户判重的网址字段。",
	);
	await button(setup, "生成配置建议").click();
	await generated(button(setup, "重新生成建议"), setup);
	const card = setup.locator("li").filter({ hasText: "企业管理 / 客户判重" });
	const recommendation = await card.innerText();
	for (const text of [
		"网址",
		`当前值\n${ruleLabels[expected.websiteRule]}`,
		`建议值\n${ruleLabels[next]}`,
		"建议依据",
		"应用后的影响",
	])
		assert(
			recommendation.includes(text),
			`Configuration review is missing ${text}`,
		);
	await button(card, "核对并应用").click();
	const setupReview = dialog(page, "确认应用配置");
	await button(setupReview, "确认应用").waitFor();
	assert(
		(await setupReview.innerText()).includes(
			recommendation.split("建议依据")[0]?.trim() ?? "",
		),
	);
	await cancel(setupReview);
	console.log("PASS 智能配置");

	await button(sidebar, "AI 使用效果").click();
	await sidebar.getByText("按任务统计", { exact: true }).waitFor();
	const usageText = await sidebar.innerText();
	const usage = await readUsage();
	const format = new Intl.NumberFormat("zh-CN");
	const successes = usage.filter(({ succeeded }) => succeeded).length;
	const tokens = (key: "inputTokens" | "outputTokens") => {
		const values = usage.flatMap((item) =>
			item[key] === null ? [] : [item[key]],
		);
		return `${format.format(values.reduce((sum, value) => sum + value, 0))} / ${format.format(values.length)}`;
	};
	for (const text of [
		`模型调用\n${format.format(usage.length)}`,
		`成功\n${format.format(successes)}`,
		`失败\n${format.format(usage.length - successes)}`,
		tokens("inputTokens"),
		tokens("outputTokens"),
		...Object.entries(labels).map(
			([id, label]) =>
				`${label}\n${format.format(usage.filter(({ task }) => task === id).length)}`,
		),
	])
		assert(
			usageText.includes(text),
			`Usage display differs from the actual call records: ${text}`,
		);
	console.log("PASS AI 使用效果");
	return usage;
}
