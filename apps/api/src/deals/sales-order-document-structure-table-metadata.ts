import JSZip from "jszip";
import { SaxesParser } from "saxes";
import type { SalesOrderDocumentStructureOperation } from "./sales-order-document-structure.contracts";
import { salesOrderDocumentShiftPosition } from "./sales-order-document-structure-bindings";
import { shiftSalesOrderDocumentReferences } from "./sales-order-document-structure-references";
import {
	type SalesOrderDocumentTableReferenceChange,
	shiftSalesOrderDocumentTableReferences,
} from "./sales-order-document-table-references";

type Element = {
	name: string;
	attributes: Record<string, string>;
	children: (Element | string)[];
};

function parse(xml: string) {
	const stack: Element[] = [];
	let root: Element | undefined;
	const parser = new SaxesParser({ xmlns: false });
	parser.on("doctype", () => {
		throw new Error("Unsupported table declaration");
	});
	parser.on("opentag", (tag) => {
		const node: Element = {
			name: tag.name,
			attributes: { ...tag.attributes },
			children: [],
		};
		const parent = stack.at(-1);
		if (parent) parent.children.push(node);
		else root = node;
		stack.push(node);
	});
	const text = (value: string) => {
		stack.at(-1)?.children.push(value);
	};
	parser.on("text", text);
	parser.on("cdata", text);
	parser.on("closetag", () => {
		stack.pop();
	});
	parser.write(xml).close();
	if (root?.name !== "table") throw new Error("Invalid table metadata root");
	return root;
}

function escapeXml(value: string) {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

function serialize(node: Element): string {
	const attributes = Object.entries(node.attributes)
		.map(([key, value]) => ` ${key}="${escapeXml(value)}"`)
		.join("");
	return `<${node.name}${attributes}>${node.children.map((child) => (typeof child === "string" ? escapeXml(child) : serialize(child))).join("")}</${node.name}>`;
}

function elements(node: Element, name: string) {
	return node.children.filter(
		(child): child is Element =>
			typeof child !== "string" && child.name === name,
	);
}

function firstColumn(ref: string) {
	const match = /^([A-Z]+)[1-9][0-9]*(?::|$)/.exec(ref);
	if (!match?.[1]) throw new Error("Invalid table range");
	return [...match[1]].reduce(
		(value, letter) => value * 26 + letter.charCodeAt(0) - 64,
		0,
	);
}

async function tables(zip: JSZip) {
	const result = new Map<string, { path: string; root: Element }>();
	for (const [path, file] of Object.entries(zip.files)) {
		if (file.dir || !/^xl\/tables\/[^/]+\.xml$/.test(path)) continue;
		const root = parse(await file.async("string"));
		const name = root.attributes.name;
		if (!name || result.has(name)) throw new Error("Invalid table name");
		result.set(name, { path, root });
	}
	return result;
}

export async function prepareSalesOrderDocumentTableReader(bytes: Buffer) {
	const zip = await JSZip.loadAsync(bytes);
	const input = await tables(zip);
	if (!input.size) return bytes;
	for (const table of input.values()) {
		for (const columns of elements(table.root, "tableColumns")) {
			for (const column of elements(columns, "tableColumn"))
				column.children = [];
		}
		for (const filter of elements(table.root, "autoFilter")) {
			for (const column of elements(filter, "filterColumn"))
				column.children = [];
		}
		zip.file(table.path, serialize(table.root));
	}
	return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

export async function preserveSalesOrderDocumentStructureTableMetadata(
	output: JSZip,
	bytes: Buffer,
	operations: SalesOrderDocumentStructureOperation[],
	changes: SalesOrderDocumentTableReferenceChange[][],
	tableSheets: Map<string, string>,
	sheets: string[],
) {
	const source = await tables(await JSZip.loadAsync(bytes));
	const rendered = await tables(output);
	for (const [name, target] of rendered) {
		const input = source.get(name)?.root;
		const sheet = tableSheets.get(name);
		if (!input || !sheet) throw new Error("Missing source table metadata");
		const sourceColumns = elements(input, "tableColumns")[0];
		const outputColumns = elements(target.root, "tableColumns")[0];
		if (!sourceColumns || !outputColumns)
			throw new Error("Missing table columns");
		const oldColumns = elements(sourceColumns, "tableColumn");
		const newColumns = elements(outputColumns, "tableColumn");
		const names = newColumns.map((column) => column.attributes.name);
		if (new Set(names).size !== names.length)
			throw new Error("Duplicate table columns");
		const sourceStart = firstColumn(input.attributes.ref ?? "");
		const outputStart = firstColumn(target.root.attributes.ref ?? "");
		const columnIndices = oldColumns.map((column, index) => {
			let position: number | null = sourceStart + index;
			for (const operation of operations) {
				if (
					position !== null &&
					operation.sheet === sheet &&
					operation.axis === "COLUMN"
				)
					position = salesOrderDocumentShiftPosition(position, operation);
			}
			if (position === null) return -1;
			const targetIndex = position - outputStart;
			if (names[targetIndex] !== column.attributes.name)
				throw new Error("Table column identity mismatch");
			return targetIndex;
		});
		const transform = (node: Element) => {
			if (["calculatedColumnFormula", "totalsRowFormula"].includes(node.name)) {
				let formula = node.children
					.map((child) => (typeof child === "string" ? child : ""))
					.join("");
				operations.forEach((operation, index) => {
					formula = shiftSalesOrderDocumentReferences(
						shiftSalesOrderDocumentTableReferences(
							formula,
							changes[index] ?? [],
							name,
						),
						sheet,
						operation,
						sheets,
					);
				});
				node.children = [formula];
			}
			if (
				["autoFilter", "sortState", "sortCondition"].includes(node.name) &&
				node.attributes.ref
			) {
				for (const operation of operations)
					node.attributes.ref = shiftSalesOrderDocumentReferences(
						node.attributes.ref,
						sheet,
						operation,
						sheets,
					);
			}
			node.children = node.children.filter((child) => {
				if (typeof child === "string") return true;
				if (child.name === "filterColumn") {
					const originalIndex = Number(child.attributes.colId);
					if (
						!Number.isInteger(originalIndex) ||
						originalIndex < 0 ||
						originalIndex >= columnIndices.length
					)
						throw new Error("Invalid table filter column");
					const index = columnIndices[originalIndex];
					if (index === undefined || index < 0) return false;
					child.attributes.colId = String(index);
				}
				transform(child);
				return child.attributes.ref !== "#REF!";
			});
		};
		transform(input);
		sourceColumns.children = newColumns.map((column, index) => {
			const originalIndex = columnIndices.indexOf(index);
			const original =
				originalIndex < 0 ? undefined : oldColumns[originalIndex];
			if (!original) return column;
			original.attributes.id = column.attributes.id ?? "";
			return original;
		});
		sourceColumns.attributes.count = String(newColumns.length);
		for (const attribute of [
			"id",
			"ref",
			"headerRowCount",
			"totalsRowCount",
			"totalsRowShown",
		]) {
			const value = target.root.attributes[attribute];
			if (value === undefined) delete input.attributes[attribute];
			else input.attributes[attribute] = value;
		}
		output.file(
			target.path,
			'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
				serialize(input),
		);
	}
}
