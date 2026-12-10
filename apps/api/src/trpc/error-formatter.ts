import {
	type CustomerDuplicateRejection,
	customerDuplicateRejection,
} from "@crm/db/customer-duplicate-policy";
import { PDF_TOOL_ERROR_CODES } from "@crm/db/pdf-tools-contracts";
import { ConflictException } from "@nestjs/common";
import type { TRPCDefaultErrorShape, TRPCErrorFormatter } from "@trpc/server";
import { CustomerImportDuplicateConflict } from "../companies/customer-import-duplicate-conflict";
import { PdfToolFailure } from "../pdf-tools/pdf-tool-storage";

interface Issue {
	message?: unknown;
	path?: unknown;
}

/**
 * tRPC stringifies a failed input parse into the whole `ZodError`, so a form
 * that sends eight characters too few shows the reader a JSON array with
 * `code`, `minimum`, `inclusive` and a `path` in it. The sentence we wrote for
 * that rule is in there, and it is the only part anybody wants.
 *
 * Read by duck-typing rather than `instanceof ZodError`: the error crosses a
 * package boundary, and two copies of zod in a workspace would silently stop
 * matching and put the JSON back on screen.
 */
function issuesIn(cause: unknown): Issue[] | null {
	if (typeof cause !== "object" || cause === null) return null;

	const issues = (cause as { issues?: unknown }).issues;

	return Array.isArray(issues) && issues.length > 0
		? (issues as Issue[])
		: null;
}

function sentence(issue: Issue): string | null {
	if (typeof issue.message !== "string" || issue.message.trim() === "") {
		return null;
	}

	const message = issue.message.trim();

	// Zod's own defaults ("Required", "Invalid input") name nothing, so they are
	// only useful with the field in front of them. Ours are whole sentences.
	if (/[.!?]$/.test(message)) return message;

	const field = Array.isArray(issue.path)
		? issue.path.filter((part) => typeof part === "string").at(-1)
		: undefined;

	return field ? `${field}: ${message}` : message;
}

export function readableInputError(
	message: string,
	cause: unknown,
): string | null {
	const issues = issuesIn(cause);
	if (!issues) return null;

	const sentences = [...new Set(issues.map(sentence).filter(Boolean))];

	return sentences.length > 0 ? sentences.join(" ") : message;
}

type CrmErrorShape = Omit<TRPCDefaultErrorShape, "data"> & {
	data: TRPCDefaultErrorShape["data"] & {
		duplicate?: CustomerDuplicateRejection;
		importRowId?: string;
		relatedPages?: number[];
		invalidField?: string;
	};
};

export const formatTrpcError: TRPCErrorFormatter<object, CrmErrorShape> = ({
	shape,
	error,
	path,
}) => {
	if (path?.startsWith("pdfTools.")) {
		if (
			path === "pdfTools.startOcr" &&
			error.code === "BAD_REQUEST" &&
			issuesIn(error.cause)?.some(
				(issue) =>
					Array.isArray(issue.path) && ["start", "end"].includes(issue.path[0]),
			)
		) {
			const { stack, ...data } = shape.data;
			return { ...shape, message: "OCR_PAGE_LIMIT", data };
		}
		if (
			error.code === "BAD_REQUEST" &&
			issuesIn(error.cause) &&
			(path === "pdfTools.organize" || path === "pdfTools.split")
		) {
			const { stack, ...data } = shape.data;
			return { ...shape, message: "PAGE_PLAN_INVALID", data };
		}
		const invalidField =
			path === "pdfTools.saveEdits" &&
			issuesIn(error.cause)?.some(
				(issue) =>
					Array.isArray(issue.path) &&
					issue.path[0] === "edits" &&
					issue.path[1] === "formValues",
			);
		const message =
			PDF_TOOL_ERROR_CODES.find((code) => code === shape.message) ??
			(error.code === "UNAUTHORIZED" || error.code === "FORBIDDEN"
				? "SOURCE_FORBIDDEN"
				: error.code === "BAD_REQUEST"
					? invalidField
						? "FORM_VALUE_INVALID"
						: path === "pdfTools.signatures.create" ||
								path === "pdfTools.seals.create"
							? "IMAGE_INVALID"
							: "PDF_DAMAGED"
					: "PDF_TOOL_DISABLED");
		const { stack, ...data } = shape.data;
		if (
			message === "REDACTION_SHARED_CONTENT" &&
			error.cause instanceof PdfToolFailure
		)
			return {
				...shape,
				message,
				data: { ...data, relatedPages: error.cause.relatedPages },
			};
		return { ...shape, message, data };
	}
	if (path === "suppliers.save" || path === "shipments.logisticsSave") {
		const first = issuesIn(error.cause)?.[0];
		const key = Array.isArray(first?.path) ? first.path[0] : null;
		if (typeof key === "string") {
			const { stack, ...data } = shape.data;
			return {
				...shape,
				message: "此字段的内容或格式无效，请检查后重试",
				data: { ...data, invalidField: key },
			};
		}
	}
	const readable = readableInputError(shape.message, error.cause);
	const result = readable ? { ...shape, message: readable } : shape;
	if (error.code !== "CONFLICT" || !(error.cause instanceof ConflictException))
		return result;
	const response = error.cause.getResponse();
	if (typeof response !== "object" || !("duplicate" in response)) return result;
	const duplicate = customerDuplicateRejection.safeParse(response.duplicate);
	if (!duplicate.success) return result;
	const importRowId =
		error.cause instanceof CustomerImportDuplicateConflict &&
		/^[a-zA-Z0-9_-]{1,100}$/.test(error.cause.rowId)
			? error.cause.rowId
			: undefined;
	return {
		...result,
		data: {
			...result.data,
			duplicate: duplicate.data,
			...("duplicateTargetId" in response &&
			typeof response.duplicateTargetId === "string" &&
			/^[a-zA-Z0-9_-]{1,100}$/.test(response.duplicateTargetId)
				? { duplicateTargetId: response.duplicateTargetId }
				: {}),
			...(importRowId ? { importRowId } : {}),
		},
	};
};
