import JSZip from "jszip";
import { SaxesParser } from "saxes";

const relationshipType =
	"http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLink";
const relationshipNamespace =
	"http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const contentType =
	"application/vnd.openxmlformats-officedocument.spreadsheetml.externalLink+xml";

function elements(xml: string, local: string) {
	const result: Record<string, string>[] = [];
	const parser = new SaxesParser({ xmlns: true });
	parser.on("doctype", () => {
		throw Error("Unsupported external link declaration");
	});
	parser.on("opentag", (tag) => {
		if (tag.local !== local) return;
		const values: Record<string, string> = {};
		for (const attribute of Object.values(tag.attributes))
			values[
				attribute.local === "id" && attribute.uri === relationshipNamespace
					? "relationshipId"
					: attribute.local
			] = attribute.value;
		result.push(values);
	});
	parser.write(xml).close();
	return result;
}

function escapeAttribute(value: string) {
	return value
		.replace(/&/g, "&amp;")
		.replace(/"/g, "&quot;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

async function processExternalLinks(output: JSZip | undefined, bytes: Buffer) {
	const source = await JSZip.loadAsync(bytes);
	const workbook = await source.file("xl/workbook.xml")?.async("string");
	if (!workbook) throw Error("Missing source workbook");
	const references = elements(workbook, "externalReference");
	if (!references.length) {
		if (
			Object.keys(source.files).some((path) =>
				/^xl\/externalLinks\/.*\.xml$/.test(path),
			)
		)
			throw Error("Unreferenced external link parts");
		return;
	}
	const sourceRelations = await source
		.file("xl/_rels/workbook.xml.rels")
		?.async("string");
	const types = await source.file("[Content_Types].xml")?.async("string");
	const renderedWorkbook = await output
		?.file("xl/workbook.xml")
		?.async("string");
	const renderedRelations = await output
		?.file("xl/_rels/workbook.xml.rels")
		?.async("string");
	const renderedTypes = await output
		?.file("[Content_Types].xml")
		?.async("string");
	if (
		!sourceRelations ||
		!types ||
		(output && (!renderedWorkbook || !renderedRelations || !renderedTypes))
	)
		throw Error("Missing external link package metadata");
	if (
		(renderedWorkbook &&
			elements(renderedWorkbook, "externalReference").length) ||
		(renderedRelations &&
			elements(renderedRelations, "Relationship").some(
				(r) => r.Type === relationshipType,
			))
	)
		throw Error("Output already contains external links");
	const sourceEntries = elements(sourceRelations, "Relationship");
	const declaredTypes = elements(types, "Override");
	const used = new Set(
		renderedRelations
			? elements(renderedRelations, "Relationship").map((r) => r.Id)
			: [],
	);
	const copied = new Map<string, Buffer>();
	const relations: string[] = [];
	const overrides: string[] = [];
	const ids: string[] = [];
	const sourceIds = new Set<string>();
	for (const reference of references) {
		const sourceId = reference.relationshipId;
		if (!sourceId || sourceIds.has(sourceId))
			throw Error("Invalid external link reference");
		sourceIds.add(sourceId);
		const matching = sourceEntries.filter((r) => r.Id === sourceId);
		const relation = matching[0];
		if (
			matching.length !== 1 ||
			!relation ||
			relation.Type !== relationshipType ||
			relation.TargetMode === "External" ||
			!/^externalLinks\/externalLink[1-9][0-9]*\.xml$/.test(
				relation.Target ?? "",
			)
		)
			throw Error("Invalid external link relationship");
		const path = `xl/${relation.Target}`;
		if (
			copied.has(path) ||
			output?.file(path) ||
			!declaredTypes.some(
				(t) => t.PartName === `/${path}` && t.ContentType === contentType,
			)
		)
			throw Error("Invalid external link content type");
		const part = source.file(path);
		if (!part) throw Error("Missing external link part");
		const partBytes = await part.async("nodebuffer");
		const books = elements(partBytes.toString("utf8"), "externalBook");
		if (books.length !== 1 || !books[0]?.relationshipId)
			throw Error("Unsupported external link source");
		copied.set(path, partBytes);
		const relationsPath = `${path.replace("externalLinks/", "externalLinks/_rels/")}.rels`;
		const linkRelations = source.file(relationsPath);
		if (!linkRelations)
			throw Error("Missing external link source relationship");
		const linkRelationBytes = await linkRelations.async("nodebuffer");
		const linkEntries = elements(
			linkRelationBytes.toString("utf8"),
			"Relationship",
		);
		if (
			linkEntries.length !== 1 ||
			linkEntries[0]?.Id !== books[0].relationshipId ||
			linkEntries[0]?.Type !== `${relationshipNamespace}/externalLinkPath` ||
			linkEntries[0]?.TargetMode !== "External" ||
			!linkEntries[0]?.Target?.trim()
		)
			throw Error("Invalid external link source relationship");
		copied.set(relationsPath, linkRelationBytes);
		let suffix = 1;
		while (used.has(`rIdPreservedExternal${suffix}`)) suffix++;
		const id = `rIdPreservedExternal${suffix}`;
		used.add(id);
		ids.push(id);
		relations.push(
			`<Relationship Id="${id}" Type="${relationshipType}" Target="${escapeAttribute(relation.Target ?? "")}"/>`,
		);
		overrides.push(
			`<Override PartName="/${path}" ContentType="${contentType}"/>`,
		);
	}
	if (!output) return;
	if (!renderedWorkbook || !renderedRelations || !renderedTypes)
		throw Error("Missing output package metadata");
	const referenceXml = `<externalReferences>${ids.map((id) => `<externalReference r:id="${id}"/>`).join("")}</externalReferences>`;
	if (!renderedWorkbook.includes(`xmlns:r="${relationshipNamespace}"`))
		throw Error("Missing output relationship namespace");
	const following =
		/<(?:definedNames|calcPr|oleSize|customWorkbookViews|pivotCaches|smartTagPr|smartTagTypes|webPublishing|fileRecoveryPr|webPublishObjects|extLst)(?:\s|>)/;
	const addedWorkbook = following.test(renderedWorkbook)
		? renderedWorkbook.replace(following, (match) => referenceXml + match)
		: renderedWorkbook.replace(
				/<\/workbook>\s*$/,
				`${referenceXml}</workbook>`,
			);
	const addedRelations = renderedRelations.replace(
		/<\/Relationships>\s*$/,
		`${relations.join("")}</Relationships>`,
	);
	const addedTypes = renderedTypes.replace(
		/<\/Types>\s*$/,
		`${overrides.join("")}</Types>`,
	);
	if (
		addedWorkbook === renderedWorkbook ||
		addedRelations === renderedRelations ||
		addedTypes === renderedTypes
	)
		throw Error("Unsupported output package roots");
	for (const [path, content] of copied) output.file(path, content);
	output.file("xl/workbook.xml", addedWorkbook);
	output.file("xl/_rels/workbook.xml.rels", addedRelations);
	output.file("[Content_Types].xml", addedTypes);
}

export async function validateSalesOrderDocumentExternalLinks(bytes: Buffer) {
	await processExternalLinks(undefined, bytes);
}

export async function preserveSalesOrderDocumentExternalLinks(
	output: JSZip,
	bytes: Buffer,
) {
	await processExternalLinks(output, bytes);
}
