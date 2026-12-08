import type {
	PdfEditDocument,
	PdfFormFieldType,
} from "@crm/db/pdf-tools-contracts";
import {
	PDFButton,
	PDFCheckBox,
	PDFDict,
	type PDFDocument,
	PDFDropdown,
	type PDFField,
	PDFHexString,
	PDFName,
	PDFOptionList,
	PDFRadioGroup,
	PDFTextField,
	StandardFonts,
} from "pdf-lib";
import { PdfToolError } from "./errors";
import { embedTextFont } from "./font";
import { displayPoint, enclosingBox, pageGeometry } from "./geometry";
import { openPdf } from "./inspect";

function describe(field: PDFField): {
	type: PdfFormFieldType;
	value: string | boolean | string[] | null;
	options?: string[];
	multiline?: boolean;
	maxLength?: number;
} {
	if (field instanceof PDFTextField)
		return {
			type: "text",
			value: field.getText() ?? null,
			multiline: field.isMultiline(),
			maxLength: field.getMaxLength(),
		};
	if (field instanceof PDFCheckBox)
		return { type: "checkbox", value: field.isChecked() };
	if (field instanceof PDFRadioGroup)
		return {
			type: "radio",
			options: field.getOptions(),
			value: field.getSelected() ?? null,
		};
	if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
		const options = field.acroField
			.getOptions()
			.map((o) => o.value.decodeText());
		return {
			type: field instanceof PDFDropdown ? "dropdown" : "list",
			options,
			value:
				field instanceof PDFOptionList && field.isMultiselect()
					? field.getSelected()
					: (field.getSelected()[0] ?? null),
		};
	}
	return {
		type: field instanceof PDFButton ? "button" : "signature",
		value: null,
	};
}

function hasXfa(doc: PDFDocument) {
	return !!doc.catalog.AcroForm()?.has(PDFName.of("XFA"));
}

export async function formFields(bytes: Uint8Array) {
	const { doc } = await openPdf(bytes);
	const xfa = hasXfa(doc);
	const fields =
		xfa || !doc.catalog.AcroForm() ? [] : doc.getForm().getFields();
	const pages = doc.getPages();
	const locations = new Map<PDFDict, number>();
	for (const [i, page] of pages.entries()) {
		locations.set(page.node, i);
		for (const ref of page.node.Annots()?.asArray() ?? []) {
			const dict = doc.context.lookup(ref);
			if (dict instanceof PDFDict) locations.set(dict, i);
		}
	}
	return {
		supported: fields.length > 0,
		reason: xfa
			? ("xfa" as const)
			: !fields.length
				? ("none" as const)
				: undefined,
		fields: fields.map((field) => ({
			name: field.getName(),
			...describe(field),
			readOnly: field.isReadOnly(),
			required: field.isRequired(),
			widgets: field.acroField.getWidgets().flatMap((w, index) => {
				const p = w.P();
				const page =
					locations.get(w.dict) ??
					(p && locations.get(doc.context.lookup(p, PDFDict)));
				if (page === undefined) return [];
				const g = pageGeometry(pages[page]!);
				const { x, y, width, height } = w.getRectangle();
				return [
					{
						page,
						...(field instanceof PDFRadioGroup && {
							option:
								field.acroField.getExportValues()?.[index]?.decodeText() ??
								w.getOnValue()?.decodeText(),
						}),
						...enclosingBox([
							displayPoint(g, x, y),
							displayPoint(g, x + width, y + height),
						]),
					},
				];
			}),
		})),
	};
}

function invalid(): never {
	throw new PdfToolError("FORM_VALUE_INVALID");
}

export async function fillForm(
	doc: PDFDocument,
	edits: PdfEditDocument,
	fontBytes: Uint8Array | null,
) {
	if (hasXfa(doc)) throw new PdfToolError("FORM_UNSUPPORTED");
	const form = doc.getForm();
	const fields = form.getFields();
	const named = new Map(fields.map((f) => [f.getName(), f]));
	const choices = new Map<PDFDropdown | PDFOptionList, PDFHexString[]>();
	for (const [name, value] of Object.entries(edits.formValues ?? {})) {
		const field = named.get(name);
		if (!field || field.isReadOnly()) invalid();
		if (field instanceof PDFTextField) {
			if (
				typeof value !== "string" ||
				(!field.isMultiline() && /[\r\n]/.test(value)) ||
				value.length > (field.getMaxLength() ?? Infinity)
			)
				invalid();
			field.setText(value);
		} else if (field instanceof PDFCheckBox) {
			if (typeof value !== "boolean") invalid();
			if (value) field.check();
			else field.uncheck();
		} else if (field instanceof PDFRadioGroup) {
			if (typeof value !== "string" || !field.getOptions().includes(value))
				invalid();
			field.select(value);
		} else if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
			if (
				typeof value === "boolean" ||
				(Array.isArray(value) &&
					!(field instanceof PDFOptionList && field.isMultiselect()))
			)
				invalid();
			const values = typeof value === "string" ? [value] : value;
			const options = field.acroField.getOptions();
			const labels = values.map((v) => {
				const o = options.find((o) => o.value.decodeText() === v);
				if (!o) invalid();
				return (o.display ?? o.value).decodeText();
			});
			if (new Set(values).size !== values.length) invalid();
			field.select(labels);
			choices.set(
				field,
				values.map((v) => PDFHexString.fromText(v)),
			);
		} else invalid();
	}
	const refresh = fields.filter((f) => f.needsAppearancesUpdate());
	const text = refresh
		.flatMap((f) =>
			f instanceof PDFTextField
				? [f.getText() ?? ""]
				: f instanceof PDFDropdown || f instanceof PDFOptionList
					? f.getOptions()
					: [],
		)
		.join("");
	const latin = doc.embedStandardFont(StandardFonts.Helvetica);
	let font = latin;
	try {
		const values = Object.values(edits.formValues ?? {})
			.flat()
			.filter((value) => typeof value === "string")
			.join("");
		latin.encodeText((text + values).replace(/\s/g, " "));
	} catch {
		if (!fontBytes?.length) throw new PdfToolError("PDF_EDITING_UNAVAILABLE");
		font = (await embedTextFont(doc, fontBytes, text)).font;
	}
	const acro = form.acroForm.dict;
	const resources =
		acro.lookupMaybe(PDFName.of("DR"), PDFDict) ?? doc.context.obj({});
	const fonts =
		resources.lookupMaybe(PDFName.Font, PDFDict) ?? doc.context.obj({});
	fonts.set(PDFName.of(font.name), font.ref);
	resources.set(PDFName.Font, fonts);
	acro.set(PDFName.of("DR"), resources);
	acro.delete(PDFName.of("NeedAppearances"));
	form.updateFieldAppearances(font);
	for (const [field, values] of choices) {
		if (values.length)
			field.acroField.dict.set(
				PDFName.of("V"),
				values.length === 1 ? values[0]! : doc.context.obj(values),
			);
	}
	if (edits.flattenForm) {
		const widgets = new Set(
			fields.flatMap((f) =>
				f.acroField.getWidgets().map((w) => doc.context.getObjectRef(w.dict)),
			),
		);
		for (const field of fields)
			for (const widget of field.acroField.getWidgets()) {
				if (!widget.getAppearances()?.normal) {
					const { width, height } = widget.getRectangle();
					widget.setNormalAppearance(
						doc.context.register(
							doc.context.formXObject([], { BBox: [0, 0, width, height] }),
						),
					);
				}
			}
		form.flatten({ updateFieldAppearances: false });
		for (const page of doc.getPages())
			for (const ref of page.node.Annots()?.asArray().slice() ?? []) {
				if (widgets.has(ref as typeof page.ref))
					page.node.removeAnnot(ref as typeof page.ref);
			}
	}
}
