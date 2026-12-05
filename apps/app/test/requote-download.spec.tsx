import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RequoteWorkbench } from "../components/quotations/requote-workbench";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";
import type { RouterOutputs } from "../lib/trpc/types";

type Detail = RouterOutputs["quotations"]["detail"];

const saved: Detail = {
	id: "quote",
	companyId: "customer",
	company: { name: "测试客户" },
	dealId: null,
	quoteNumber: "QT-1",
	originalQuoteNumber: null,
	sourceType: "EMAIL_TEXT",
	sourceSummary: null,
	sourceEmailMessageId: "message",
	sourceDocument: null,
	version: 1,
	rowVersion: 1,
	updatedAt: "2026-11-29T00:00:00Z",
	createdAt: "2026-11-29T00:00:00Z",
	quotationDate: null,
	validUntil: null,
	exchangeRate: null,
	currency: "USD",
	total: "0",
	incoterm: null,
	originPort: null,
	destinationPort: null,
	rate: {
		status: "OK",
		quotedRate: null,
		quotedRateSource: null,
		currentRate: null,
		currentRateDate: null,
		daysElapsed: 0,
		deviationPercent: null,
	},
	items: [],
	versions: [],
	revisionDiff: null,
	canRevise: false,
	conversion: null,
};

function workbench(quote: Detail) {
	return renderToStaticMarkup(
		<LanguageProvider initialLanguage="zh">
			<TRPCReactProvider>
				<RequoteWorkbench quote={quote} open={() => {}} />
			</TRPCReactProvider>
		</LanguageProvider>,
	);
}

test("工作台标明四种报价来源并优先显示已填写的报价日", () => {
	for (const [sourceType, label] of [
		["CRM", "系统报价"],
		["EXCEL", "Excel"],
		["WORD", "Word"],
		["EMAIL_TEXT", "邮件正文"],
	] as const) {
		const html = workbench({
			...saved,
			sourceType,
			quotationDate: "2026-10-08",
			sourceDocument:
				sourceType === "EMAIL_TEXT"
					? null
					: {
							id: "original",
							name: sourceType === "EXCEL" ? "original.xlsx" : "original.docx",
						},
		});
		expect(html).toContain(`来源 ${label}`);
		expect(html).toContain("报价日 2026-10-08");
		expect(html).not.toContain("按上海创建日期");
	}
});

test("空报价日按上海创建日期显示并标注，跨年时日期正确", () => {
	for (const [createdAt, day] of [
		["2026-12-31T15:59:59.999Z", "2026-12-31"],
		["2026-12-31T16:00:00.000Z", "2027-01-01"],
	] as const) {
		const html = workbench({ ...saved, createdAt });
		expect(html).toContain(`报价日 ${day}（按上海创建日期）`);
	}
});

test("报价工作台区分已锁定汇率与汇率表基准", () => {
	const rate = {
		...saved.rate,
		quotedRate: "710.0000",
		currentRate: "690.0000",
		currentRateDate: "2026-11-30",
	};
	const locked = workbench({
		...saved,
		exchangeRate: "710",
		rate: { ...rate, quotedRateSource: "quotation" },
	});
	const historical = workbench({
		...saved,
		rate: { ...rate, quotedRateSource: "table" },
	});
	expect(locked).toContain(
		"报价汇率 710.0000（已锁定），当前汇率 690.0000（2026-11-30）",
	);
	expect(historical).toContain("报价汇率 710.0000（汇率表）");
});

test("邮件正文和既有 CRM 报价均可导出 PDF，无原件时不显示文件操作", () => {
	for (const sourceType of ["EMAIL_TEXT", "CRM"] as const) {
		for (const canRevise of [false, true]) {
			const html = workbench({ ...saved, sourceType, canRevise });
			expect(html).toContain("导出 PDF");
			expect(html).not.toContain("下载原文件");
			expect(html).not.toContain("按已保存版本回填");
		}
	}
});

test("归档报价按扩展名显示对应的回填操作和旧格式提示", () => {
	for (const [extension, format] of [
		["XLSX", "Excel"],
		["docx", "Word"],
		["xls", "Excel"],
		["DOC", "Word"],
	] as const) {
		const html = workbench({
			...saved,
			sourceType: format === "Excel" ? "EXCEL" : "WORD",
			sourceDocument: { id: "document", name: `sample.${extension}` },
		});
		expect(html).toContain("导出 PDF");
		expect(html).toContain("下载原文件");
		expect(html).toContain(`按已保存版本回填 ${format}`);
		expect(html.includes("不支持原样回填")).toBe(extension.length === 3);
	}
});

test("可改价时能选整单或同名商品的指定行，只读时隐藏调价范围", () => {
	const items = ["line-a", "line-b"].map((id) => ({
		id,
		productName: "样瓶",
		sku: null,
		specification: null,
		quantity: "2",
		unit: "件",
		unitPrice: "3",
		lineTotal: "6",
		sourceLocation: null,
	}));
	const html = workbench({ ...saved, items, canRevise: true });
	expect(html).toContain("调价范围");
	expect(html).toMatch(/<option value="" selected="">整单<\/option>/);
	expect(html).toContain('<option value="line-a">第 1 行 · 样瓶</option>');
	expect(html).toContain('<option value="line-b">第 2 行 · 样瓶</option>');
	expect(workbench({ ...saved, items, canRevise: false })).not.toContain(
		"调价范围",
	);
});
