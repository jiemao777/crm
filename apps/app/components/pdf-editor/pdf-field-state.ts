import {
	PDF_FORM_MAX_VALUE_LENGTH,
	PDF_TOOL_MAX_SIGNATURES,
} from "@crm/db/pdf-tools-contracts";
import type { PdfEditElement } from "@crm/db/pdf-tools-contracts";
import type { FormField, FormValues, PageImage } from "./phase-four-client";

import { elementId } from "./editor-state";

export function fieldValue(field: FormField, values: FormValues) {
	return Object.hasOwn(values, field.name) ? values[field.name] : field.value;
}

export function widgetPreview(
	field: FormField,
	values: FormValues,
	option?: string,
) {
	const value = fieldValue(field, values);
	switch (field.type) {
		case "button":
		case "signature":
			return undefined;
		case "checkbox":
			return value === true ? "✓" : "";
		case "radio":
			return option !== undefined && value === option ? "●" : "";
		default:
			return Array.isArray(value) ? value.join("\n") : String(value ?? "");
	}
}

export function fieldLimit(field: FormField) {
	return Math.min(
		field.maxLength ?? PDF_FORM_MAX_VALUE_LENGTH,
		PDF_FORM_MAX_VALUE_LENGTH,
	);
}

export function changeField(
	values: FormValues,
	field: FormField,
	value: FormValues[string],
): FormValues {
	if (field.readOnly || field.type === "button" || field.type === "signature")
		return values;
	switch (field.type) {
		case "text":
			if (typeof value !== "string") return values;
			value = value.slice(0, fieldLimit(field));
			break;
		case "checkbox":
			if (typeof value !== "boolean") return values;
			break;
		case "list":
			if (Array.isArray(field.value)) {
				if (
					!Array.isArray(value) ||
					!value.every((option) => field.options?.includes(option))
				)
					return values;
			} else if (typeof value !== "string" || !field.options?.includes(value))
				return values;
			break;
		default:
			if (typeof value !== "string" || !field.options?.includes(value))
				return values;
	}
	const next = { ...values, [field.name]: value };
	const original = field.value ?? (field.type === "checkbox" ? false : "");
	if (JSON.stringify(value) === JSON.stringify(original))
		delete next[field.name];
	return next;
}

export function missingRequired(fields: FormField[], values: FormValues) {
	return fields
		.filter((field) => {
			const value = fieldValue(field, values);
			return (
				field.required &&
				(!value ||
					(typeof value === "string" && !value.trim()) ||
					(Array.isArray(value) && !value.length))
			);
		})
		.map((field) => field.name);
}

export function imageRemoval(
	elements: PdfEditElement[],
	page: number,
	image: PageImage,
	confirmed = false,
) {
	const marked = elements.find(
		(el) =>
			el.kind === "removeImage" &&
			el.page === page &&
			el.imageId === image.imageId,
	);
	if (marked) return { type: "remove", id: marked.id } as const;
	if (!image.deletable) return { type: "unavailable" } as const;
	if (image.coversPage && !confirmed) return { type: "confirm" } as const;
	const { imageId, x, y, width, height } = image;
	return {
		type: "add",
		element: {
			kind: "removeImage",
			id: elementId(),
			page,
			imageId,
			x,
			y,
			width,
			height,
		},
	} as const;
}

export function signatureLimitReached(count: number) {
	return count >= PDF_TOOL_MAX_SIGNATURES;
}
