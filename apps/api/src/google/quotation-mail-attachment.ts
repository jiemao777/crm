import { createHash } from "node:crypto";
import type { Db } from "@crm/db";
import type { MailNode } from "@crm/db/mail-content";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	ConflictException,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { requireWorkspaceRole } from "../crm/access";
import {
	convertSalesOrderDocumentPdf,
	salesOrderPdfConversionReady,
} from "../deals/sales-order-document-pdf";
import { ExcelQuotationFiles } from "../quotations/excel-quotation-files.service";
import { assertAttachmentSize } from "./email-draft.service";
import { saveDraftInput } from "./google.contracts";
import { quotationMailWorkbook } from "./quotation-mail-document";

export const quotationMailAttachmentInput = z.object({
	id: z.string().min(1).max(100),
	version: z.number().int().min(1),
	updatedAt: z.string().datetime(),
});

export const quotationPrefillInput = z
	.object({
		quotationId: z.string().min(1).max(100),
		includeBodyTable: z.boolean(),
		attachmentMode: z.enum(["none", "template", "pdf"]),
		version: z.number().int().positive().optional(),
		updatedAt: z.iso.datetime().optional(),
	})
	.refine((v) => v.includeBodyTable || v.attachmentMode !== "none", {
		message: "请选择报价表或附件",
	});
type QuoteRef = { id: string; version?: number; updatedAt?: string };
type Prefill = z.infer<typeof quotationPrefillInput>;
export async function readQuotationMailSnapshot(
	db: Db,
	userId: string,
	input: QuoteRef,
	prefill?: Prefill,
) {
	await requireWorkspaceRole(db, userId);
	const context = await new AccessService(db).requestContext(
		userId,
		prefill ? "quotations.detail" : "deals.byId",
		false,
	);
	const read = async () => {
		const quote = await db.quotation.findFirst({
			where: {
				id: input.id,
				company: { poolState: "PRIVATE" },
			},
			include: {
				company: { select: { name: true } },
				items: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
				deal: {
					select: {
						name: true,
						productSummary: true,
						contacts: {
							orderBy: { contactId: "asc" },
							select: {
								contact: {
									select: { email: true, firstName: true, lastName: true },
								},
							},
						},
					},
				},
			},
		});
		if (!quote) throw new NotFoundException("报价不存在或无读取权限");
		if (
			(input.version !== undefined && quote.version !== input.version) ||
			(input.updatedAt !== undefined &&
				quote.updatedAt.toISOString() !== input.updatedAt)
		)
			throw new ConflictException("报价已被修改，请刷新后重新创建邮件");
		const workspace = await db.organization.findUniqueOrThrow({
			where: { id: WORKSPACE_ID },
			select: { name: true },
		});
		const contacts = quote.deal?.contacts.map(({ contact }) => contact) ?? [];
		const document = {
			quoteNumber: quote.quoteNumber,
			version: quote.version,
			issuer: workspace.name,
			customer: quote.company.name,
			inquiry:
				quote.deal?.productSummary ?? quote.deal?.name ?? quote.quoteNumber,
			currency: quote.currency,
			incoterm: quote.incoterm,
			originPort: quote.originPort,
			destinationPort: quote.destinationPort,
			paymentTerms: quote.paymentTerms,
			leadTimeDays: quote.leadTimeDays,
			validUntil: quote.validUntil?.toISOString().slice(0, 10) ?? null,
			notes: quote.notes,
			subtotal: quote.subtotal.toFixed(2),
			total: quote.total.toFixed(
				prefill ? Math.max(2, quote.total.decimalPlaces()) : 2,
			),
			items: quote.items.map((item) => ({
				productName: item.productName,
				sku: item.sku,
				specification: item.specification,
				quantity: item.quantity.toString(),
				unit: item.unit,
				unitPrice: item.unitPrice.toFixed(
					prefill ? Math.max(2, item.unitPrice.decimalPlaces()) : 2,
				),
				lineTotal: item.lineTotal.toFixed(
					prefill ? Math.max(2, item.lineTotal.decimalPlaces()) : 2,
				),
			})),
		};
		const money = (amount: string) => `${document.currency} ${amount}`;
		const initialMessage = saveDraftInput
			.pick({ to: true, subject: true, body: true })
			.parse({
				to: contacts.flatMap((contact) =>
					contact.email
						? [
								{
									email: contact.email,
									name: [contact.firstName, contact.lastName]
										.filter(Boolean)
										.join(" "),
								},
							]
						: [],
				),
				subject: `Quotation ${document.quoteNumber} — ${document.inquiry}`,
				body: prefill
					? ""
					: [
							contacts.find((contact) => contact.email)?.firstName
								? `Dear ${contacts.find((contact) => contact.email)?.firstName},`
								: "Hello,",
							"",
							"Thank you for your inquiry. Please find our offer attached and below.",
							`Quotation No.: ${document.quoteNumber} (v${document.version})`,
							...document.items.map(
								(item) =>
									`${item.productName}${item.specification ? ` (${item.specification})` : ""}\n  ${item.quantity}${item.unit ? ` ${item.unit}` : ""} × ${money(item.unitPrice)} = ${money(item.lineTotal)}`,
							),
							`Total: ${money(document.total)}`,
							...[
								document.incoterm
									? `Terms: ${[document.incoterm, document.originPort, document.destinationPort].filter(Boolean).join(" ")}`
									: null,
								document.paymentTerms
									? `Payment: ${document.paymentTerms}`
									: null,
								document.leadTimeDays !== null
									? `Lead time: ${document.leadTimeDays} days`
									: null,
								document.validUntil
									? `Valid until: ${document.validUntil}`
									: null,
								document.notes ? `Notes: ${document.notes}` : null,
							].filter(Boolean),
							"",
							"Please let us know if you have any questions or need any adjustments.",
							"",
							"Best regards,",
							document.issuer,
						].join("\n"),
			});
		const file =
			prefill && prefill.attachmentMode !== "none"
				? await new ExcelQuotationFiles(db).prepareDownload(
						quote.id,
						prefill.attachmentMode,
					)
				: null;
		return {
			file,
			document,
			companyId: quote.companyId,
			initialMessage,
			fingerprint: createHash("sha256")
				.update(
					JSON.stringify(
						{ quote, document, initialMessage, source: file?.snapshot },
						(_key, value) =>
							typeof value === "bigint" ? value.toString() : value,
					),
				)
				.digest("hex"),
		};
	};
	return withAccess(context, read);
}

export async function prepareQuotationMailAttachment(
	db: Db,
	userId: string,
	input: z.infer<typeof quotationMailAttachmentInput>,
) {
	const snapshot = await db.$transaction(
		(tx) => readQuotationMailSnapshot(tx as Db, userId, input),
		{ isolationLevel: "RepeatableRead" },
	);
	if (!(await salesOrderPdfConversionReady()))
		throw new ServiceUnavailableException("报价 PDF 生成功能当前不可用");
	const content = await convertSalesOrderDocumentPdf(
		await quotationMailWorkbook(snapshot.document),
	);
	assertAttachmentSize(content.length, 0);
	const name =
		Array.from(snapshot.document.quoteNumber.replace(/[^\p{L}\p{N}._-]/gu, "_"))
			.slice(0, 80)
			.join("") || "quotation";
	return {
		...snapshot,
		content,
		mimeType: "application/pdf",
		bodyTable: [] as MailNode[],
		ref: input,
		filename: `${name}-v${snapshot.document.version}.pdf`,
	};
}

export async function prepareQuotationPrefill(
	db: Db,
	userId: string,
	input: Prefill,
) {
	const ref = {
		id: input.quotationId,
		version: input.version,
		updatedAt: input.updatedAt,
	};
	const snapshot = await db.$transaction(
		(tx) => readQuotationMailSnapshot(tx as Db, userId, ref, input),
		{ isolationLevel: "RepeatableRead" },
	);
	const file = await snapshot.file?.generate();
	if (file) assertAttachmentSize(file.bytes.length, 0);
	const doc = snapshot.document;
	const bodyTable: MailNode[] = [];
	if (input.includeBodyTable) {
		const row = (values: string[], header = false): MailNode => ({
			type: "tableRow",
			content: values.map((value) => ({
				type: header ? "tableHeader" : "tableCell",
				content: [
					{
						type: "paragraph",
						content: value ? [{ type: "text", text: value }] : [],
					},
				],
			})),
		});
		bodyTable.push({
			type: "paragraph",
			content: [
				{
					type: "text",
					text: "Quotation " + doc.quoteNumber + " (v" + doc.version + ")",
				},
			],
		});
		const rows = doc.items.map((i) =>
			row([
				i.sku ?? "",
				[i.productName, i.specification].filter(Boolean).join(" · "),
				[i.quantity, i.unit].filter(Boolean).join(" "),
				i.unitPrice,
				i.lineTotal,
			]),
		);
		rows.push(row(["", "Total", "", "", doc.currency + " " + doc.total]));
		for (let index = 0; index < rows.length; index += 99) {
			bodyTable.push({
				type: "table",
				content: [
					row(
						[
							"SKU",
							"Description",
							"Qty",
							"Unit price (" + doc.currency + ")",
							"Amount (" + doc.currency + ")",
						],
						true,
					),
					...rows.slice(index, index + 99),
				],
			});
		}
	}
	return {
		...snapshot,
		ref,
		content: file?.bytes ?? null,
		filename: file?.name ?? "",
		mimeType: file?.type ?? "",
		bodyTable,
	};
}
