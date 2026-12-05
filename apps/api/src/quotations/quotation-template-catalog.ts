import { createHash } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { NotFoundException } from "@nestjs/common";
import { customerDocumentStorageRoot } from "../companies/customer-document-storage";
import {
	convertSalesOrderDocumentPdf,
	salesOrderPdfConversionReady,
} from "../deals/sales-order-document-pdf";
import { shanghaiDay } from "./quotation-rate";
import { renderDoubleGQuotation } from "./templates/double-g";

const doubleG = {
	id: "double-g",
	name: "Double G",
	workspace: "ingcho",
	size: 82877,
	sha256: "810376c219f680a8e7277a71c5c27a225390e57f90bb6ecdf6aeb4a2279e05b2",
};

async function readQuotationTemplate(db: Db, id: string) {
	const root = customerDocumentStorageRoot();
	if (!root || id !== doubleG.id) return null;
	const workspace = await db.organization.findUnique({
		where: { id: WORKSPACE_ID },
		select: { slug: true },
	});
	if (workspace?.slug !== doubleG.workspace) return null;
	const path = join(
		root,
		"quotation-templates",
		doubleG.workspace,
		"double-g.xlsx",
	);
	try {
		const info = await lstat(path);
		if (!info.isFile() || info.size !== doubleG.size) return null;
		const bytes = await readFile(path);
		if (createHash("sha256").update(bytes).digest("hex") !== doubleG.sha256)
			return null;
		return bytes;
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code && ["ENOENT", "ENOTDIR", "EACCES", "EPERM"].includes(code))
			return null;
		throw error;
	}
}

export async function quotationTemplateCatalog(db: Db) {
	if (!(await readQuotationTemplate(db, doubleG.id))) return [];
	const formats: ("xlsx" | "pdf")[] = ["xlsx"];
	if (await salesOrderPdfConversionReady()) formats.push("pdf");
	return [{ id: doubleG.id, name: doubleG.name, formats }];
}

export async function downloadQuotationTemplate(
	db: Db,
	id: string,
	templateId: string,
	format: "xlsx" | "pdf",
) {
	const quote = await db.quotation.findUnique({
		where: { id },
		select: {
			quoteNumber: true,
			originalQuoteNumber: true,
			parentQuotationId: true,
			quotationDate: true,
			createdAt: true,
			company: { select: { name: true } },
			currency: true,
			total: true,
			incoterm: true,
			originPort: true,
			destinationPort: true,
			validUntil: true,
			packingRequirements: true,
			leadTimeDays: true,
			paymentTerms: true,
			paymentNetDays: true,
			customerReference: true,
			deliveryTerms: true,
			notes: true,
			items: {
				orderBy: { sortOrder: "asc" },
				select: {
					productName: true,
					sku: true,
					specification: true,
					unit: true,
					quantity: true,
					unitPrice: true,
					lineTotal: true,
				},
			},
		},
	});
	if (!quote) throw new NotFoundException("报价不存在或无读取权限");
	const template = await readQuotationTemplate(db, templateId);
	if (!template) throw new NotFoundException("当前工作区没有此报价模板");
	const bytes = await renderDoubleGQuotation(
		{
			number: quote.parentQuotationId
				? quote.quoteNumber
				: (quote.originalQuoteNumber ?? quote.quoteNumber),
			quotationDate:
				quote.quotationDate?.toISOString().slice(0, 10) ??
				shanghaiDay(quote.createdAt),
			customer: quote.company.name,
			currency: quote.currency,
			items: quote.items.map((item) => ({
				...item,
				quantity: item.quantity.toString(),
				unitPrice: item.unitPrice.toString(),
				lineTotal: item.lineTotal.toString(),
			})),
			total: quote.total.toString(),
			incoterm: quote.incoterm,
			originPort: quote.originPort,
			destinationPort: quote.destinationPort,
			validUntil: quote.validUntil?.toISOString().slice(0, 10) ?? null,
			packing: quote.packingRequirements,
			leadTime:
				quote.leadTimeDays !== null ? `${quote.leadTimeDays} days` : null,
			paymentTerm: [
				quote.paymentTerms,
				quote.paymentNetDays !== null
					? `Net ${quote.paymentNetDays} days`
					: null,
			]
				.filter(Boolean)
				.join(" · "),
			remarks: [
				quote.customerReference &&
					`Customer reference: ${quote.customerReference}`,
				quote.deliveryTerms && `Delivery: ${quote.deliveryTerms}`,
				quote.notes,
			].filter((line): line is string => !!line),
		},
		template,
	);
	return {
		bytes: format === "pdf" ? await convertSalesOrderDocumentPdf(bytes) : bytes,
		type:
			format === "pdf"
				? "application/pdf"
				: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		name: `${quote.quoteNumber}-${templateId}.${format}`,
	};
}
