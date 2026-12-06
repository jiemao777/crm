import { describe, expect, it } from "bun:test";
import { DOMParser } from "@xmldom/xmldom";
import JSZip from "jszip";
import {
	type DoubleGQuotation,
	renderDoubleGQuotation,
} from "../src/quotations/templates/double-g";

const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const drawing =
	"http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
const quote: DoubleGQuotation = {
	customer: "Replacement & Company",
	number: "Q-100",
	quotationDate: "2026-11-23",
	currency: "EUR",
	items: [
		{
			productName: "Other product",
			sku: "ABC",
			unit: "box",
			quantity: "2.5",
			unitPrice: "1.23456",
			lineTotal: "3.0864",
			specification: null,
		},
	],
	total: "3.0864",
};

async function privateTemplateFixture() {
	const zip = new JSZip();
	const rows = Array.from({ length: 32 }, (_, i) => {
		const r = i + 1;
		const cells = Array.from("ABCDEFG", (c) => {
			const value =
				(c === "C" && r >= 5 && r <= 11) || (c === "A" && r >= 30)
					? "stale-quote"
					: "";
			return `<x:c r="${c}${r}" t="str"><x:v>${value}</x:v></x:c>`;
		}).join("");
		return `<x:row r="${r}" ht="20">${cells}</x:row>`;
	}).join("");
	zip.file(
		"xl/worksheets/sheet1.xml",
		`<x:worksheet xmlns:x="${main}"><x:sheetData>${rows}</x:sheetData><x:mergeCells><x:mergeCell ref="A15:F15"/><x:mergeCell ref="A17:F17"/><x:mergeCell ref="A30:G30"/></x:mergeCells><x:drawing/></x:worksheet>`,
	);
	zip.file(
		"xl/workbook.xml",
		`<x:workbook xmlns:x="${main}"><x:sheets/></x:workbook>`,
	);
	zip.file(
		"xl/styles.xml",
		`<x:styleSheet xmlns:x="${main}"><x:numFmts><x:numFmt numFmtId="200" formatCode="#"/></x:numFmts></x:styleSheet>`,
	);
	zip.file("xl/media/image.jpg", "fixture picture bytes");
	zip.file(
		"xl/drawings/drawing1.xml",
		`<d:wsDr xmlns:d="${drawing}"><d:oneCellAnchor><d:from><d:row>13</d:row></d:from></d:oneCellAnchor></d:wsDr>`,
	);
	zip.file(
		"[Content_Types].xml",
		'<Types><Override PartName="/xl/drawings/drawing1.xml"/></Types>',
	);
	return zip.generateAsync({ type: "nodebuffer" });
}

async function render(data: DoubleGQuotation) {
	const bytes = await renderDoubleGQuotation(
		data,
		await privateTemplateFixture(),
	);
	const zip = await JSZip.loadAsync(bytes);
	const xml = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const cell = (address: string) =>
		Array.from(doc.getElementsByTagNameNS(main, "c")).find(
			(c) => c.getAttribute("r") === address,
		)!;
	return { zip, xml, doc, cell };
}

describe("Double G quotation layout", () => {
	it("carries lengthy item specifications across printable rows with one line amount", async () => {
		const spec = `${"长规格".repeat(420)}末尾校验`;
		const item = { ...quote.items[0]!, specification: spec };
		const { doc, cell } = await render({ ...quote, items: [item] });
		const cells = Array.from(doc.getElementsByTagNameNS(main, "c"));
		const totalRow = cells.find((c) => c.textContent === "TOTAL AMOUNT (EUR)")!;
		const end = Number(totalRow.getAttribute("r")?.slice(1));
		expect(end).toBeGreaterThan(15);
		const fragmentRows = Array.from({ length: end - 14 }, (_, i) => i + 14);
		expect(fragmentRows.map((i) => cell(`D${i}`).textContent).join("")).toBe(
			spec,
		);
		expect(fragmentRows.slice(1).every((i) => !cell(`G${i}`).textContent)).toBe(
			true,
		);
		expect(
			cell(`G${end}`).getElementsByTagNameNS(main, "v")[0]?.textContent,
		).toBe(quote.total);
	});
	it("fills only the selected customer and commercial terms and removes unrelated product artwork", async () => {
		const { zip, xml, cell } = await render({
			...quote,
			validUntil: "2026-12-01",
			packing: "Cartons",
			remarks: ["Revised conditions"],
		});
		expect(cell("C5").textContent).toBe(quote.customer);
		expect(cell("C6").textContent).toBe(quote.number);
		expect(cell("C7").textContent).toBe("2026-11-23");
		expect(cell("C8").textContent).toBe("Cartons");
		expect(cell("C10").textContent).toBe("");
		expect(xml).not.toContain("stale-quote");
		expect(xml).toContain("Revised conditions");
		expect(xml).toContain("Valid until: 2026-12-01");
		expect(cell("E13").textContent).toBe("QTY\n(box)");
		expect(cell("F13").textContent).toContain("EUR");
		expect(cell("G14").getElementsByTagNameNS(main, "f")[0]?.textContent).toBe(
			"ROUND(E14*F14,4)",
		);
		expect(cell("G15").getElementsByTagNameNS(main, "v")[0]?.textContent).toBe(
			"3.0864",
		);
		expect(zip.file("xl/media/image.jpg")).toBeNull();
		expect(
			await zip.file("[Content_Types].xml")!.async("string"),
		).not.toContain("drawing1.xml");
	});

	it("moves the original artwork to the matching item and shifts compact fees, formulas and merges", async () => {
		const item = quote.items[0]!;
		const fee = {
			...item,
			productName: "Express freight",
			unit: null,
			sku: null,
			quantity: "1",
			unitPrice: "10",
			lineTotal: "10",
		};
		const { zip, xml, cell } = await render({
			...quote,
			items: [
				fee,
				{ ...item, productName: "定制 Double G 玻璃船" },
				item,
				item,
			],
			total: "19.2592",
		});
		expect(xml).toContain('ref="A14:F14"');
		expect(xml).toContain('ref="A18:F18"');
		expect(cell("A14").textContent).toBe("Express freight");
		expect(cell("G14").textContent).toBe("10");
		expect(cell("G18").getElementsByTagNameNS(main, "f")[0]?.textContent).toBe(
			"SUM(G14:G17)",
		);
		expect(await zip.file("xl/media/image.jpg")!.async("string")).toBe(
			"fixture picture bytes",
		);
		expect(
			await zip.file("xl/drawings/drawing1.xml")!.async("string"),
		).toContain("<d:row>14</d:row>");
	});
});
