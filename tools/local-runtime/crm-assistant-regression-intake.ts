import assert from "node:assert/strict";
import type { Locator, Page } from "playwright-core";
import {
	bilingualCompanyName,
	bilingualContactEmail,
	bilingualContactName,
	bilingualLead,
} from "../../apps/app/test/fixtures/bilingual-lead";
import { LEAD_EXTRACTION_BRIDGE_TIMEOUT_MS } from "../../packages/db/src/crm-assistant";
import {
	button,
	cancel,
	dialog,
	field,
	openAssistantTask,
} from "./crm-assistant-regression-ui";

const customerTask = "AI 新建客户";
const normalCustomer = "新建客户";

type IntakeOptions = {
	source: string;
	alternateSource: string;
	stage: string;
	tag: string;
	nextNumber: string;
};

export async function extractCustomer(surface: Locator) {
	await button(surface, "AI 识别填充").click();
	const result = surface
		.getByRole("status")
		.filter({ hasText: /^AI (?:已识别信息|暂不可用)/ });
	await result.waitFor({ timeout: LEAD_EXTRACTION_BRIDGE_TIMEOUT_MS + 5_000 });
	assert.equal(
		await result.innerText(),
		"AI 已识别信息，添加前请检查。",
		"Customer extraction did not complete with the model",
	);
}

async function openOption(
	page: Page,
	trigger: Locator,
	search: string,
	name: string,
	query = name,
) {
	await trigger.click();
	await page.getByPlaceholder(search, { exact: true }).fill(query);
	const option = page.getByRole("option", { name, exact: true }).first();
	await option.waitFor();
	return option;
}

async function verifyOptions(
	page: Page,
	surface: Locator,
	expected: IntakeOptions,
) {
	const source = surface.locator("#create-company-source");
	for (const name of [expected.source, expected.alternateSource]) {
		await openOption(page, source, "搜索来源", name);
		await button(page, "完成").click();
	}
	const stage = surface.locator("#create-company-stage");
	await (await openOption(page, stage, "搜索客户阶段", expected.stage)).click();
	assert.equal(await stage.innerText(), expected.stage);

	const tags = surface.locator("#create-company-tags");
	await (await openOption(page, tags, "搜索标签", expected.tag)).click();
	await button(page, "完成").click();
	assert.equal(await tags.innerText(), expected.tag);
}

async function verifyNumberPreview(surface: Locator, expected: string) {
	await surface.getByText("预览编号，保存时分配。", { exact: true }).waitFor();
	assert.equal(await surface.getByLabel(/^客户编号/).inputValue(), expected);
}

async function expandContact(surface: Locator) {
	await button(
		surface.locator('[data-slot="customer-create-contact-extra"]'),
		"展开全部（选填）",
	).click();
	const name = field(surface, /^姓名(?:\s*\*)?$/);
	if (!(await name.isVisible()))
		await surface.getByText("姓名与姓氏", { exact: true }).click();
	await name.waitFor();
	await surface.getByLabel(/^姓氏/).waitFor();
	await surface.getByLabel(/^职级/).waitFor();
	await surface.getByLabel(/^生日/).waitFor();
	await surface.getByRole("radiogroup", { name: /^性别/ }).waitFor();
	return name;
}

async function verifyBilingualLead(
	page: Page,
	surface: Locator,
	entry: "客户列表" | "CRM 助手",
	expected: IntakeOptions,
) {
	await verifyNumberPreview(surface, expected.nextNumber);
	await verifyOptions(page, surface, expected);
	const date = surface.getByLabel(/^录入日期/);
	assert.equal(
		await date.inputValue(),
		await page.evaluate(() =>
			new Intl.DateTimeFormat("sv-SE").format(new Date()),
		),
	);
	const input = field(surface, "邮件正文或客户资料");
	const company = field(surface, /^公司名称/);
	const nickname = field(surface, /^昵称/);
	const email = field(surface, /^邮箱/);
	const phone = surface.getByLabel(/^联系电话/);
	const code = surface.getByRole("combobox", { name: "电话区号", exact: true });
	const country = surface.locator("#create-company-country");
	const source = surface.locator("#create-company-source");
	const products = field(surface, /^产品范围/);
	const title = surface.getByLabel(/^职位/);
	assert.equal(await company.inputValue(), "");
	const firstInquiry = `${bilingualLead}\nPhone: +1 (514) 555-0147\n客户来源：${expected.source}\n`;
	await input.fill(firstInquiry);
	await extractCustomer(surface);
	const name = await expandContact(surface);
	assert.equal(await company.inputValue(), bilingualCompanyName);
	assert.equal(await name.inputValue(), bilingualContactName);
	assert.equal(await nickname.inputValue(), bilingualContactName);
	assert.equal(await email.inputValue(), bilingualContactEmail);
	assert.equal(await code.innerText(), "+1");
	assert.equal((await phone.inputValue()).replace(/\D/g, ""), "5145550147");
	assert.equal(await country.innerText(), "加拿大 (Canada)");
	assert.equal(await source.innerText(), expected.source);
	const originalProducts = await products.inputValue();
	assert.match(originalProducts, /amber\s+glass\s+jars?|琥珀色?玻璃罐/i);
	assert.match(originalProducts, /\b500\s*mL\b/i);

	await input.fill(
		`Contact: Mira Ellis\nEmail: mira@example.test\nCountry: Germany\nPhone: +49 30 55501234\nLead source: ${expected.alternateSource}\nCould you quote 750 mL ceramic mugs (model AJ-450, size 12 × 8 cm)?\n请确认报价和预计交期。`,
	);
	await extractCustomer(surface);
	assert.equal(await company.inputValue(), "");
	assert.equal(await name.inputValue(), "Mira Ellis");
	assert.equal(await nickname.inputValue(), "Mira Ellis");
	assert.equal(await email.inputValue(), "mira@example.test");
	assert.equal(await code.innerText(), "+49");
	assert.equal((await phone.inputValue()).replace(/\D/g, ""), "3055501234");
	assert.equal(await country.innerText(), "德国 (Germany)");
	assert.equal(await source.innerText(), expected.alternateSource);
	const updatedProducts = await products.inputValue();
	assert.match(updatedProducts, /ceramic\s+mugs?|陶瓷杯/i);
	assert.match(updatedProducts, /\b750\s*mL\b/i);
	assert.match(updatedProducts, /12\s*[×x]\s*8\s*cm/i);
	assert.match(updatedProducts, /\bAJ-450\b/i);
	assert.doesNotMatch(updatedProducts, /500\s*mL|amber\s+glass\s+jars?/i);

	await input.fill(
		"Hello, could you send a quotation and confirm the lead time?\n请确认报价和预计交期，谢谢。",
	);
	await extractCustomer(surface);
	for (const value of [company, name, nickname, email, phone, products])
		assert.equal(await value.inputValue(), "");
	assert.equal(await code.innerText(), "区号");
	assert.equal(await country.innerText(), "请选择");
	assert.equal(await source.innerText(), "请选择");

	const manualName = "Cedar Sample Trading (reviewed)";
	const manualContact = "Jamie Review";
	const manualCountry = "日本 (Japan)";
	const manualProducts = "手动核对：250 mL 透明玻璃杯";
	await company.fill(manualName);
	await name.fill(manualContact);
	await email.fill("reviewed@example.test");
	await email.fill("");
	await (
		await openOption(page, country, "搜索国家或地区", manualCountry, "Japan")
	).click();
	await products.fill(manualProducts);
	await date.fill("2025-05-08");
	await surface.getByLabel(/^客户编号/).fill("QA-PREVIEW-ONLY");
	await title.fill("Purchasing manager");
	if (entry === "客户列表") {
		await phone.fill("2015550144");
		await (
			await openOption(page, source, "搜索来源", expected.alternateSource)
		).click();
	} else {
		await code.click();
		await page.getByRole("option", { name: "+81", exact: true }).click();
		await source.click();
		await button(page, "清空").click();
	}
	await button(page, "完成").click();
	await input.fill(firstInquiry);
	await extractCustomer(surface);
	assert.equal(await company.inputValue(), manualName);
	assert.equal(await name.inputValue(), manualContact);
	assert.equal(await nickname.inputValue(), bilingualContactName);
	assert.equal(await email.inputValue(), "");
	assert.equal(await country.innerText(), manualCountry);
	assert.equal(await products.inputValue(), manualProducts);
	assert.equal(await date.inputValue(), "2025-05-08");
	assert.equal(
		await surface.getByLabel(/^客户编号/).inputValue(),
		"QA-PREVIEW-ONLY",
	);
	assert.equal(await title.inputValue(), "Purchasing manager");
	assert.equal(
		await surface.locator("#create-company-stage").innerText(),
		expected.stage,
	);
	assert.equal(
		await surface.locator("#create-company-tags").innerText(),
		expected.tag,
	);
	assert.equal(await code.innerText(), entry === "客户列表" ? "+1" : "+81");
	assert.equal(
		(await phone.inputValue()).replace(/\D/g, ""),
		entry === "客户列表" ? "2015550144" : "5145550147",
	);
	assert.equal(
		await source.innerText(),
		entry === "客户列表" ? expected.alternateSource : "请选择",
	);
	await cancel(surface);
	console.log(
		`PASS ${entry}：工作区选项、中英询价、重新识别、独立保留手动字段、录入日期与联系人展开字段`,
	);
}

async function openAiCustomerFromList(page: Page) {
	await button(page, "更多新建操作").hover();
	await page.getByRole("menuitem", { name: customerTask, exact: true }).click();
	return dialog(page, customerTask);
}

export async function verifyTradeShowSource(page: Page) {
	for (const { inquiry, expectedSource } of [
		{
			inquiry:
				"Hello, my name is Alex Morgan and I work for Example Ceramics Ltd. in Canada. We found you at a trade show. Please quote 200 ceramic mugs. My email is alex.morgan@example.org and my phone number is +1 416 555 0142.",
			expectedSource: "展会",
		},
		{
			inquiry:
				"We would like to buy 200 ceramic cups for an upcoming trade show.",
			expectedSource: "",
		},
	]) {
		const surface = await openAiCustomerFromList(page);
		const source = surface.locator("button#create-company-source");
		assert.equal(await source.innerText(), "请选择");
		await field(surface, "邮件正文或客户资料").fill(inquiry);
		await extractCustomer(surface);
		assert.equal(await source.innerText(), expectedSource || "请选择", inquiry);
		const exhibition = await openOption(page, source, "搜索来源", "展会");
		assert.equal(
			await exhibition.getAttribute("data-checked"),
			String(expectedSource === "展会"),
			inquiry,
		);
		await button(page, "完成").click();
		await cancel(surface);
		console.log(
			`PASS AI 新建客户：客户来源${expectedSource || "留空"}，已取消`,
		);
	}
}

export async function verifyCustomerCreateEntrances(
	page: Page,
	workspace: string,
	expected: IntakeOptions,
) {
	await page.goto(`${workspace}/companies`);
	const startNormal = page.getByRole("link", {
		name: normalCustomer,
		exact: true,
	});
	await startNormal.click();
	const normal = dialog(page, normalCustomer);
	await verifyNumberPreview(normal, expected.nextNumber);
	await verifyOptions(page, normal, expected);
	await expandContact(normal);
	const normalDate = normal.getByLabel(/^录入日期/);
	assert.equal(await normalDate.inputValue(), "");
	await normalDate.fill("2025-05-08");
	await field(normal, /^公司名称/).fill("Cancelled normal intake draft");
	await cancel(normal);
	console.log("PASS 普通新建客户：工作区来源、阶段、标签和联系人字段");

	await verifyTradeShowSource(page);
	await verifyBilingualLead(
		page,
		await openAiCustomerFromList(page),
		"客户列表",
		expected,
	);

	await page.goto(`${workspace}/companies`);
	const sidebar = page.locator("#global-assistant");
	const trigger = button(page, "打开聊天");
	for (let attempt = 0; attempt < 3; attempt++) {
		if ((await sidebar.isVisible()) || !(await trigger.isVisible())) break;
		await trigger.click();
		await sidebar.waitFor({ timeout: 3000 }).catch(() => undefined);
	}
	await verifyBilingualLead(
		page,
		await openAssistantTask(page, customerTask),
		"CRM 助手",
		expected,
	);
	await button(sidebar, "关闭聊天").click();
	await sidebar.waitFor({ state: "hidden" });
	await startNormal.click();
	await verifyNumberPreview(normal, expected.nextNumber);
	assert.equal(await normalDate.inputValue(), "");
	assert.equal(await field(normal, /^公司名称/).inputValue(), "");
	await cancel(normal);
	console.log("PASS 取消新建后，同一客户编号仍可预览");
}
