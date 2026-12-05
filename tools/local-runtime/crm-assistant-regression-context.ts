import assert from "node:assert/strict";
import type { Page, Request, Route } from "playwright-core";
import {
	inquirySubject,
	type RegressionFixture,
	type Usage,
} from "./crm-assistant-regression-db";
import {
	button,
	cancel,
	field,
	generated,
	instruction,
	openAssistantTask,
	packingDimensions,
} from "./crm-assistant-regression-ui";

const draftEndpoint = "**/api/trpc/crmAssistant.draft?*";
const failureMessage = "验收注入：草稿生成失败";
const replyInstruction =
	"Reply to the complete inquiry, including the glaze options and packing dimensions. Leave price and delivery unconfirmed.";
const obsoleteBody = "Obsolete response from the previous selection.";

function draftInput(request: Request) {
	assert.equal(request.method(), "POST");
	const payload = request.postDataJSON();
	return new URL(request.url()).searchParams.has("batch")
		? payload[0]
		: payload;
}

async function fulfillDraft(route: Route, result: unknown, status = 200) {
	return route.fulfill({
		status,
		json: new URL(route.request().url()).searchParams.has("batch")
			? [result]
			: result,
	});
}

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

async function selectOnCurrentPage(
	page: Page,
	selection: Record<string, string>,
) {
	await page.evaluate((params) => {
		const url = new URL(location.href);
		for (const [key, value] of Object.entries(params))
			url.searchParams.set(key, value);
		history.pushState(null, "", url);
	}, selection);
}

async function verifyLateDraft(
	page: Page,
	test: {
		title: string;
		draftField: string;
		oldLabel: string | RegExp;
		newLabel: string | RegExp;
		expectedInput: unknown;
		oldContext: object;
		switchSelection: () => Promise<void>;
		cancelFirst?: boolean;
	},
) {
	const captured = deferred<Request>();
	const release = deferred<void>();
	const finished = deferred<void>();
	const intercept = async (route: Route) => {
		captured.resolve(route.request());
		await release.promise;
		try {
			await fulfillDraft(route, {
				result: {
					data: {
						...test.oldContext,
						recipients: [],
						subject: "Obsolete subject",
						body: obsoleteBody,
						advice: null,
					},
				},
			});
		} finally {
			finished.resolve();
		}
	};
	await page.route(draftEndpoint, intercept, { times: 1 });
	try {
		const first = await openAssistantTask(page, test.title);
		await first.getByText(test.oldLabel, { exact: true }).waitFor();
		const [oldRequest] = await Promise.all([
			page.waitForRequest(draftEndpoint),
			button(first, "生成草稿").click(),
		]);
		assert.equal(await captured.promise, oldRequest);
		assert.deepEqual(draftInput(oldRequest), test.expectedInput);
		await button(first, "正在生成…").waitFor();
		if (test.cancelFirst) await cancel(first);
		await test.switchSelection();
		await first.waitFor({ state: "hidden" });
		const current = await openAssistantTask(page, test.title);
		await current.getByText(test.newLabel, { exact: true }).waitFor();
		const lateResponse = page.waitForResponse(
			(response) => response.request() === oldRequest,
		);
		release.resolve();
		assert.equal(await (await lateResponse).finished(), null);
		await finished.promise;
		assert.equal(await field(current, test.draftField).count(), 0);
		assert.equal(
			await current.getByText(test.oldLabel, { exact: true }).count(),
			0,
		);
		assert.equal(await instruction(current).inputValue(), "");
		return current;
	} finally {
		release.resolve();
		await page.unroute(draftEndpoint, intercept);
	}
}

export async function verifyAssistantContext(
	page: Page,
	workspace: string,
	fixture: RegressionFixture,
	accountId: string,
	readUsage: () => Promise<Usage>,
) {
	const customerA = fixture.company;
	const customerB = fixture.customerMailCompany;
	const initialUsage = new Set((await readUsage()).map(({ id }) => id));
	await page.goto(`${workspace}/companies/${encodeURIComponent(customerA.id)}`);
	await page
		.getByRole("heading", { name: customerA.name, exact: true })
		.first()
		.waitFor();

	const nextCustomer = await verifyLateDraft(page, {
		title: "邮件创作",
		draftField: "邮件正文",
		oldLabel: customerA.name,
		newLabel: customerB.name,
		oldContext: {
			company: { id: customerA.id, name: customerA.name },
			mail: null,
		},
		expectedInput: {
			task: "mail",
			source: { kind: "company", companyId: customerA.id },
			instruction: "",
			language: "en",
			expectedMessageId: null,
			expectedCompanyId: customerA.id,
		},
		switchSelection: async () => {
			await selectOnCurrentPage(page, { record: `company:${customerB.id}` });
			const drawer = page.locator('[data-slot="sheet-content"]');
			await drawer
				.getByRole("heading", { name: customerB.name, exact: true })
				.waitFor();
			const detailUrl = `${workspace}/companies/${encodeURIComponent(customerB.id)}`;
			await Promise.all([
				page.waitForURL(detailUrl),
				drawer.getByRole("link", { name: "打开完整详情", exact: true }).click(),
			]);
			await drawer.waitFor({ state: "hidden" });
			await page
				.getByRole("heading", { name: customerB.name, exact: true })
				.first()
				.waitFor();
		},
	});
	assert.equal((await readUsage()).length, initialUsage.size);
	await button(nextCustomer, "生成草稿").click();
	const customerDraft = field(nextCustomer, "邮件正文");
	await generated(customerDraft, nextCustomer, 95000);
	const customerText = await customerDraft.inputValue();
	assert.match(
		customerText,
		/绿色陶瓷(?:马克|咖啡)?杯|green\s+ceramic\s+(?:coffee\s+)?(?:mugs?|cups?)/iu,
	);
	assert.doesNotMatch(
		customerText,
		/obsolete response|\b(?:317|482|962)\b|琥珀色?玻璃罐|保温[杯壶瓶]|amber glass jars|insulated tumblers/iu,
	);
	await cancel(nextCustomer);
	console.log("PASS 切换客户（旧请求晚返回，草稿只引用当前客户资料）");

	const mailParams = (mail: { threadId: string; messageId: string }) => ({
		thread: mail.threadId,
		message: mail.messageId,
		account: accountId,
	});
	await page.goto(
		`${workspace}/mail?${new URLSearchParams(mailParams(fixture))}`,
	);
	await page
		.getByRole("heading", { name: inquirySubject, exact: true })
		.waitFor();
	const reply = await verifyLateDraft(page, {
		title: "辅助回复",
		draftField: "回复草稿",
		oldLabel: new RegExp(inquirySubject),
		newLabel: new RegExp(fixture.older.subject),
		oldContext: {
			company: null,
			mail: {
				id: fixture.messageId,
				subject: inquirySubject,
				sender: "Casey Sample",
			},
		},
		expectedInput: {
			task: "reply",
			source: {
				kind: "mail",
				threadId: fixture.threadId,
				messageId: fixture.messageId,
				mailboxAccountId: accountId,
			},
			instruction: "",
			language: "en",
			expectedMessageId: fixture.messageId,
			expectedCompanyId: null,
		},
		switchSelection: async () => {
			await selectOnCurrentPage(page, mailParams(fixture.older));
			await page
				.getByRole("heading", { name: fixture.older.subject, exact: true })
				.waitFor();
		},
		cancelFirst: true,
	});
	const beforeFailure = (await readUsage()).length;
	const retryRequests: Request[] = [];
	const captureReply = (request: Request) => {
		if (request.url().includes("/api/trpc/crmAssistant.draft?"))
			retryRequests.push(request);
	};
	page.on("request", captureReply);
	const failOnce = (route: Route) =>
		fulfillDraft(
			route,
			{ error: { message: failureMessage, code: -32603 } },
			500,
		);
	await page.route(draftEndpoint, failOnce, { times: 1 });
	try {
		await instruction(reply).fill(replyInstruction);
		await button(reply, "生成草稿").click();
		const alert = reply.getByRole("alert");
		await alert.waitFor();
		assert.equal(await alert.innerText(), failureMessage);
		assert.equal(await instruction(reply).inputValue(), replyInstruction);
		assert.equal(await field(reply, "回复草稿").count(), 0);
		assert.equal(retryRequests.length, 1);
		assert.equal((await readUsage()).length, beforeFailure);
		await button(reply, "生成草稿").click();
		const replyDraft = field(reply, "回复草稿");
		await generated(replyDraft, reply, 95000);
		assert.equal(retryRequests.length, 2);
		const [failedRequest, retryRequest] = retryRequests;
		assert(failedRequest && retryRequest);
		const input = draftInput(failedRequest);
		assert.equal(input.expectedMessageId, fixture.older.messageId);
		assert.equal(input.source.threadId, fixture.older.threadId);
		assert.equal(input.instruction, replyInstruction);
		assert.deepEqual(draftInput(retryRequest), input);
		assert.equal(await instruction(reply).inputValue(), replyInstruction);
		const body = await replyDraft.inputValue();
		for (const fact of [
			/\b73\b/,
			/ceramic mugs/i,
			/glaz(?:e|ing)/i,
			packingDimensions,
			/pric(?:e|ing)|quot(?:e|ation)/i,
			/delivery|lead time/i,
		])
			assert.match(body, fact);
		assert.match(body, /\n\s*\n\S/);
		assert.doesNotMatch(
			body,
			/obsolete response|\b(?:317|482|962)\b|amber glass jars|insulated tumblers/i,
		);
	} finally {
		page.off("request", captureReply);
		await page.unroute(draftEndpoint, failOnce);
	}
	await cancel(reply);
	console.log(
		"PASS 切换邮件与手动重试（保留说明，回复包含所选来信的完整要点）",
	);

	const followup = await openAssistantTask(page, "写跟进");
	await followup.getByText(new RegExp(fixture.older.subject)).waitFor();
	await button(followup, "生成草稿").click();
	const followupDraft = field(followup, "跟进草稿");
	await generated(followupDraft, followup, 95000);
	const text = await followupDraft.inputValue();
	const sections = text.split("\n\n");
	assert.equal(sections.length, 3);
	const [facts, actions, toConfirm] = sections as [string, string, string];
	assert.match(facts, /^已确认事实\n- /);
	assert.match(facts, /\b73\b/);
	assert.match(facts, /陶瓷(?:马克|咖啡)?杯|ceramic\s+(?:coffee\s+)?mugs?/iu);
	assert.match(actions, /^后续待办\n- /);
	assert.match(
		actions,
		/报价|釉|包装|外箱|纸箱|尺寸|\b(?:quote|quotation|glaze|glazing|packaging|carton)\b/iu,
	);
	assert.match(toConfirm, /^待确认\n- /);
	assert.match(
		toConfirm,
		/价格|单价|报价|\b(?:price|pricing|quote|quotation)\b/iu,
	);
	assert.match(toConfirm, /交期|交货|交付|\b(?:delivery|lead\s+time)\b/iu);
	assert.doesNotMatch(
		text,
		/\b(?:317|482|962)\b|玻璃罐|保温杯|amber glass jars|insulated tumblers/iu,
	);
	await cancel(followup);
	const calls = (await readUsage()).filter(({ id }) => !initialUsage.has(id));
	for (const task of ["mail", "reply", "followup"])
		assert(calls.some((call) => call.task === task && call.succeeded));
	console.log("PASS 切换邮件后的写跟进（已确认事实、后续待办、待确认）");
}
