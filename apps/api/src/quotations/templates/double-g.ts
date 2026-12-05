import { quoteLineTotal, quoteTotals } from "@crm/db/quotation-pricing";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import JSZip from "jszip";
import type { QuotationMailDocument } from "../../google/quotation-mail-document";

export type DoubleGQuotation = {
	number: string;
	quotationDate: string | null;
	customer: string;
	currency: string;
	items: QuotationMailDocument["items"];
	total: string;
	incoterm?: string | null;
	originPort?: string | null;
	destinationPort?: string | null;
	validUntil?: string | null;
	packing?: string | null;
	leadTime?: string | null;
	paymentTerm?: string | null;
	countryOfOrigin?: string | null;
	remarks?: string[];
};

const sheetNs = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const spreadsheetDrawing =
	"http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
const sheetPath = "xl/worksheets/sheet1.xml";
const drawingPath = "xl/drawings/drawing1.xml";
const feeName =
	/^(?:(?:express\s+)?freight\b|shipping(?:\s+(?:fee|cost|charge))?\b|(?:one[- ]time\s+)?(?:mold|mould|tooling)\s+(?:fee|cost|charge)\b|运费|模具费)/i;
const serializer = new XMLSerializer();

async function xmlPart(zip: JSZip, path: string) {
	const xml = await zip.file(path)!.async("string");
	return new DOMParser().parseFromString(xml, "application/xml");
}

function elements(parent: Element | Document, name: string) {
	return Array.from(parent.getElementsByTagNameNS(sheetNs, name));
}

function add(parent: Element, name: string, text?: string) {
	const element = parent.ownerDocument!.createElementNS(sheetNs, "x:" + name);
	parent.appendChild(element);
	if (text !== undefined) element.textContent = text;
	return element;
}

function clear(element: Element) {
	while (element.firstChild) element.removeChild(element.firstChild);
}

function write(
	row: Element,
	column: string,
	value?: string | null,
	numeric = false,
	formula?: string,
) {
	const cell = elements(row, "c").find(
		(c) => c.getAttribute("r") === column + row.getAttribute("r"),
	)!;
	clear(cell);
	cell.removeAttribute("t");
	if (value == null || value === "") return;
	if (numeric) {
		if (formula) add(cell, "f", formula);
		add(cell, "v", value);
	} else {
		cell.setAttribute("t", "inlineStr");
		const text = add(
			add(cell, "is"),
			"t",
			value.replace(/\p{Cc}/gu, (ch) => ("\t\n\r".includes(ch) ? ch : "")),
		);
		text.setAttribute("xml:space", "preserve");
	}
}

function rowBlocks(text: string, width: number) {
	const blocks: { text: string; lines: number }[] = [];
	let block = "";
	let lines = 1;
	let column = 0;
	for (const ch of text.replace(/\r\n/g, "\n")) {
		const size = ch.charCodeAt(0) > 255 ? 2 : 1;
		if (ch === "\n" || column + size > width) {
			lines++;
			column = 0;
			if (lines > 19) {
				blocks.push({ text: block, lines: 19 });
				block = "";
				lines = 1;
				if (ch === "\n") continue;
			}
		}
		block += ch;
		if (ch !== "\n") column += size;
	}
	blocks.push({ text: block, lines });
	return blocks;
}

function wraps(text: string, width: number) {
	return rowBlocks(text, width).reduce(
		(count, block) => count + block.lines,
		0,
	);
}

function setHeight(row: Element, lines: number, minimum: number) {
	row.setAttribute(
		"ht",
		String(Math.min(409, Math.max(minimum, lines * 17 + 6))),
	);
	row.setAttribute("customHeight", "1");
}

function compactFee(item: DoubleGQuotation["items"][number]) {
	return (
		feeName.test(item.productName) &&
		Number(item.quantity) === 1 &&
		!item.sku &&
		!item.specification &&
		!item.unit &&
		Number(item.lineTotal) === Number(item.unitPrice)
	);
}

export async function renderDoubleGQuotation(
	quote: DoubleGQuotation,
	templateBytes: Buffer,
) {
	const zip = await JSZip.loadAsync(templateBytes);
	const [doc, workbook, styles] = await Promise.all([
		xmlPart(zip, sheetPath),
		xmlPart(zip, "xl/workbook.xml"),
		xmlPart(zip, "xl/styles.xml"),
	]);
	const data = elements(doc, "sheetData")[0]!;
	const merges = elements(doc, "mergeCells")[0]!;
	const patterns = new Map(
		elements(data, "row").map((row) => [Number(row.getAttribute("r")), row]),
	);
	const mergePatterns = elements(merges, "mergeCell").map(
		(cell) => cell.getAttribute("ref")!,
	);
	clear(data);
	clear(merges);
	let next = 0;
	function append(pattern: number) {
		const row = patterns.get(pattern)!.cloneNode(true) as Element;
		const index = ++next;
		row.setAttribute("r", String(index));
		for (const cell of elements(row, "c"))
			cell.setAttribute(
				"r",
				cell.getAttribute("r")!.replace(/\d+$/, String(index)),
			);
		data.appendChild(row);
		for (const ref of mergePatterns) {
			if (ref.match(/\d+/)?.[0] === String(pattern))
				add(merges, "mergeCell").setAttribute(
					"ref",
					ref.replace(/\d+/g, String(index)),
				);
		}
		return row;
	}
	const generalItems = quote.items.filter((item) => !compactFee(item));
	const units = new Set(generalItems.map((item) => item.unit || ""));
	const commonUnit = units.size === 1 ? generalItems[0]?.unit : null;
	const headerValues = [
		quote.customer,
		quote.number,
		quote.quotationDate,
		quote.packing,
		quote.leadTime,
		quote.paymentTerm,
		quote.countryOfOrigin,
	];
	for (let i = 1; i <= 13; i++) {
		const row = append(i);
		if (i >= 5 && i <= 11) {
			const value = headerValues[i - 5];
			write(row, "C", value);
			if (value)
				setHeight(row, wraps(value, 88), Number(row.getAttribute("ht")));
		}
		if (i === 13) {
			write(row, "E", commonUnit ? `QTY\n(${commonUnit})` : "QTY");
			write(row, "F", `UNIT PRICE\n(${quote.currency})`);
			write(row, "G", `Amount\n(${quote.currency})`);
		}
	}
	let photoRow: number | undefined;
	for (const item of quote.items) {
		if (compactFee(item)) {
			const row = append(15);
			write(row, "A", item.productName);
			write(row, "G", item.lineTotal, true);
			setHeight(row, wraps(item.productName, 100), 26);
			continue;
		}
		const showPhoto =
			!photoRow &&
			/\bDouble[\s-]*G\b/i.test(item.productName) &&
			/decanter|glass|boat|酒瓶|玻璃|船/i.test(item.productName);
		if (showPhoto) photoRow = next + 1;
		const specification = [
			item.specification,
			!commonUnit && item.unit ? `Unit: ${item.unit}` : null,
		]
			.filter(Boolean)
			.join("\n");
		const sku = rowBlocks(item.sku ?? "", 10);
		const name = rowBlocks(item.productName, 20);
		const specs = rowBlocks(specification, 25);
		const calculated = quoteLineTotal(item.quantity, item.unitPrice);
		for (let i = 0; i < Math.max(sku.length, name.length, specs.length); i++) {
			const row = append(14);
			write(row, "A", sku[i]?.text);
			write(row, "B", name[i]?.text);
			write(row, "D", specs[i]?.text);
			write(row, "E", i ? null : item.quantity, true);
			write(row, "F", i ? null : item.unitPrice, true);
			write(
				row,
				"G",
				i ? null : item.lineTotal,
				true,
				quoteTotals([item.lineTotal], calculated).delta === "0.0000"
					? `ROUND(E${next}*F${next},4)`
					: undefined,
			);
			setHeight(
				row,
				Math.max(sku[i]?.lines ?? 0, name[i]?.lines ?? 0, specs[i]?.lines ?? 0),
				showPhoto && i === 0 ? 306 : 26,
			);
		}
	}
	const lastItem = next;
	const totalRow = append(17);
	write(totalRow, "A", `TOTAL AMOUNT (${quote.currency})`);
	const reconciled =
		quoteTotals(
			quote.items.map((item) => item.lineTotal),
			quote.total,
		).delta === "0.0000";
	write(
		totalRow,
		"G",
		quote.total,
		true,
		lastItem >= 14 && reconciled ? `SUM(G14:G${lastItem})` : undefined,
	);
	for (let pattern = 18; pattern <= 28; pattern++) append(pattern);
	const remarks = [
		quote.incoterm && `Incoterm: ${quote.incoterm}`,
		quote.originPort && `Origin port: ${quote.originPort}`,
		quote.destinationPort && `Destination port: ${quote.destinationPort}`,
		quote.validUntil && `Valid until: ${quote.validUntil}`,
		...(quote.remarks ?? []),
	].filter((value): value is string => !!value);
	if (remarks.length) append(29);
	for (const remark of remarks) {
		for (const block of rowBlocks(remark, 112)) {
			const row = append(30);
			write(row, "A", block.text);
			setHeight(row, block.lines, 28);
		}
	}
	merges.setAttribute("count", String(elements(merges, "mergeCell").length));
	const properties = doc.createElementNS(sheetNs, "x:sheetPr");
	doc.documentElement.insertBefore(properties, doc.documentElement.firstChild);
	add(properties, "pageSetUpPr").setAttribute("fitToPage", "1");
	const page = doc.createElementNS(sheetNs, "x:pageSetup");
	const margins = elements(doc, "pageMargins")[0];
	if (margins) {
		margins.setAttribute("left", "0.4");
		margins.setAttribute("right", "0.4");
		margins.setAttribute("top", "0.32");
		margins.setAttribute("bottom", "0.32");
	}
	page.setAttribute("paperSize", "9");
	page.setAttribute("orientation", "portrait");
	page.setAttribute("fitToWidth", "1");
	page.setAttribute(
		"fitToHeight",
		elements(data, "row").reduce(
			(height, row) => height + Number(row.getAttribute("ht")),
			0,
		) <= 1300
			? "1"
			: "0",
	);
	const drawing = elements(doc, "drawing")[0]!;
	doc.documentElement.insertBefore(page, drawing);
	const names = add(workbook.documentElement, "definedNames");
	const area = add(names, "definedName", `'Quotation'!$A$1:$G$${next}`);
	area.setAttribute("name", "_xlnm.Print_Area");
	area.setAttribute("localSheetId", "0");
	if (page.getAttribute("fitToHeight") === "0") {
		const titles = add(names, "definedName", "'Quotation'!$13:$13");
		titles.setAttribute("name", "_xlnm.Print_Titles");
		titles.setAttribute("localSheetId", "0");
	}
	const calc = add(workbook.documentElement, "calcPr");
	calc.setAttribute("fullCalcOnLoad", "1");
	const currencyFormat = elements(styles, "numFmt").find(
		(fmt) => fmt.getAttribute("numFmtId") === "200",
	)!;
	currencyFormat.setAttribute(
		"formatCode",
		(quote.currency === "USD" ? '"$"' : "") + "#,##0.00####",
	);
	if (photoRow) {
		const picture = await xmlPart(zip, drawingPath);
		picture.getElementsByTagNameNS(spreadsheetDrawing, "row")[0]!.textContent =
			String(photoRow - 1);
		const size = picture.getElementsByTagNameNS(spreadsheetDrawing, "ext")[0];
		if (size) {
			size.setAttribute("cx", "2804160");
			size.setAttribute("cy", "3417570");
		}
		zip.file(drawingPath, serializer.serializeToString(picture));
	} else {
		doc.documentElement.removeChild(drawing);
		for (const path of [
			"xl/drawings/",
			"xl/media/",
			"xl/worksheets/_rels/sheet1.xml.rels",
		])
			zip.remove(path);
		const types = await xmlPart(zip, "[Content_Types].xml");
		for (const override of Array.from(types.documentElement.childNodes)) {
			if (
				override.nodeType === 1 &&
				(override as Element).getAttribute("PartName") === "/" + drawingPath
			)
				types.documentElement.removeChild(override);
		}
		zip.file("[Content_Types].xml", serializer.serializeToString(types));
	}
	zip.file(sheetPath, serializer.serializeToString(doc));
	zip.file("xl/workbook.xml", serializer.serializeToString(workbook));
	zip.file("xl/styles.xml", serializer.serializeToString(styles));
	return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
