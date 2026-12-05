import JSZip from "jszip";
import { SaxesParser } from "saxes";
import type { SalesOrderDocumentStructureOperation } from "./sales-order-document-structure.contracts";
import { shiftSalesOrderDocumentReferences } from "./sales-order-document-structure-references";
import {
	type SalesOrderDocumentTableReferenceChange,
	shiftSalesOrderDocumentTableReferences,
} from "./sales-order-document-table-references";

type Definition = { attributes: Record<string, string>; formula: string };
const derivedNames = new Set([
	"_xlnm.Print_Area",
	"_xlnm.Print_Titles",
	"_xlnm._FilterDatabase",
]);

function readNames(xml: string) {
	const names: Definition[] = [];
	const sheets: string[] = [];
	const namespaces: Record<string, string> = {};
	let current: Definition | undefined;
	const parser = new SaxesParser({ xmlns: false });
	parser.on("doctype", () => {
		throw new Error("Unsupported workbook declaration");
	});
	parser.on("opentag", (tag) => {
		const local = tag.name.split(":").at(-1);
		if (local === "workbook")
			for (const [key, value] of Object.entries(tag.attributes))
				if (key === "xmlns" || key.startsWith("xmlns:"))
					namespaces[key] = value;
		if (local === "sheet" && tag.attributes.name)
			sheets.push(tag.attributes.name);
		if (local === "definedName") {
			if (!tag.attributes.name || current || names.length >= 10000)
				throw new Error("Invalid defined name");
			current = { attributes: { ...tag.attributes }, formula: "" };
		}
	});
	const append = (text: string) => {
		if (!current) return;
		current.formula += text;
		if (current.formula.length > 8192)
			throw new Error("Defined name formula too long");
	};
	parser.on("text", append);
	parser.on("cdata", append);
	parser.on("closetag", (tag) => {
		if (tag.name.split(":").at(-1) === "definedName" && current) {
			names.push(current);
			current = undefined;
		}
	});
	parser.write(xml).close();
	return { names, sheets, namespaces };
}

function escapeXml(value: string) {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

export async function preserveSalesOrderDocumentDefinedNames(
	output: JSZip,
	bytes: Buffer,
	operations: SalesOrderDocumentStructureOperation[] = [],
	tableChanges: SalesOrderDocumentTableReferenceChange[][] = [],
) {
	const source = await JSZip.loadAsync(bytes);
	const inputXml = await source.file("xl/workbook.xml")?.async("string");
	const outputXml = await output.file("xl/workbook.xml")?.async("string");
	if (!inputXml || !outputXml) throw new Error("Missing workbook definitions");
	const input = readNames(inputXml);
	const rendered = readNames(outputXml);
	const names = input.names
		.filter((entry) => !derivedNames.has(entry.attributes.name ?? ""))
		.map((entry) => {
			const scope = entry.attributes.localSheetId;
			const scopeIndex = scope === undefined ? null : Number(scope);
			if (
				scopeIndex !== null &&
				(!Number.isInteger(scopeIndex) ||
					scopeIndex < 0 ||
					!input.sheets[scopeIndex])
			)
				throw new Error("Invalid defined name scope");
			let formula = entry.formula;
			for (const operation of operations)
				formula = shiftSalesOrderDocumentReferences(
					formula,
					scopeIndex === null ? "" : (input.sheets[scopeIndex] ?? ""),
					operation,
					input.sheets,
				);
			for (const changes of tableChanges)
				formula = shiftSalesOrderDocumentTableReferences(formula, changes);
			return { ...entry, formula };
		});
	names.push(
		...rendered.names.filter((entry) =>
			derivedNames.has(entry.attributes.name ?? ""),
		),
	);
	const block = names.length
		? `<definedNames>${names
				.map(
					(entry) =>
						`<definedName${Object.entries(entry.attributes)
							.map(([key, value]) => ` ${key}="${escapeXml(value)}"`)
							.join("")}>${escapeXml(entry.formula)}</definedName>`,
				)
				.join("")}</definedNames>`
		: "";
	let xml = /<definedNames\b[^>]*>[\s\S]*?<\/definedNames>/.test(outputXml)
		? outputXml.replace(/<definedNames\b[^>]*>[\s\S]*?<\/definedNames>/, block)
		: outputXml.replace(
				/<calcPr\b|<extLst\b|<\/workbook>/,
				(match) => `${block}${match}`,
			);
	const namespaces = Object.entries(input.namespaces).filter(([key, value]) => {
		if (rendered.namespaces[key] && rendered.namespaces[key] !== value)
			throw new Error("Conflicting workbook namespace");
		return !rendered.namespaces[key];
	});
	if (namespaces.length)
		xml = xml.replace(
			/<workbook\b/,
			(match) =>
				`${match}${namespaces.map(([key, value]) => ` ${key}="${escapeXml(value)}"`).join("")}`,
		);
	output.file("xl/workbook.xml", xml);
}
