import { BadRequestException } from "@nestjs/common";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { Open } from "unzipper";
import { preserveSalesOrderDocumentColumnBreaks } from "./sales-order-document-column-breaks";
import { restoreSalesOrderDocumentConditionalFormulas } from "./sales-order-document-conditional-formulas";
import { preserveSalesOrderDocumentDefinedNames } from "./sales-order-document-defined-names";
import {
	preserveSalesOrderDocumentExternalLinks,
	validateSalesOrderDocumentExternalLinks,
} from "./sales-order-document-external-links";
import { invalidateSalesOrderDocumentFormulas } from "./sales-order-document-formulas";
import { restoreSalesOrderDocumentRowBreaks } from "./sales-order-document-row-breaks";
import type { OrderDocumentSnapshot } from "./sales-order-document-snapshot";
import { prepareSalesOrderDocumentTableReader } from "./sales-order-document-structure-table-metadata";
import { preserveSalesOrderDocumentTableMetadata } from "./sales-order-document-table-metadata";
import { salesOrderDocumentBindings } from "./sales-order-document-template.contracts";

export async function readSalesOrderDocumentTemplate(
	bytes: Buffer,
	rawBindings: unknown,
) {
	const parsed = salesOrderDocumentBindings.safeParse(rawBindings);
	if (!parsed.success) throw new BadRequestException("订单模板字段映射无效");
	const bindings = parsed.data;
	if (!bytes.length || bytes.length > 10 * 1024 * 1024)
		throw new BadRequestException("订单模板不得超过10MB");
	try {
		const archive = await Open.buffer(bytes);
		if (
			archive.files.length > 1000 ||
			!archive.files.some((file) => file.path === "xl/workbook.xml")
		)
			throw new Error("Invalid workbook package");
		let expanded = 0;
		const names = new Set<string>();
		for (const file of archive.files) {
			if (file.type === "Directory") continue;
			if (
				names.has(file.path) ||
				file.path.includes("..") ||
				file.path.startsWith("/") ||
				file.path.includes("\\") ||
				file.path.includes(":") ||
				/vbaProject/i.test(file.path)
			)
				throw new Error("Unsupported workbook package");
			names.add(file.path);
			if (file.uncompressedSize > 64 * 1024 * 1024)
				throw new Error("Workbook content too large");
			for await (const chunk of file.stream()) {
				expanded += chunk.length;
				if (expanded > 64 * 1024 * 1024)
					throw new Error("Workbook content too large");
			}
		}
		await validateSalesOrderDocumentExternalLinks(bytes);
		const workbook = new ExcelJS.Workbook();
		const readable = await prepareSalesOrderDocumentTableReader(bytes);
		await workbook.xlsx.load(Uint8Array.from(readable).buffer);
		await restoreSalesOrderDocumentRowBreaks(workbook, bytes);
		await restoreSalesOrderDocumentConditionalFormulas(workbook, bytes);
		const sheet = workbook.getWorksheet(bindings.sheet);
		if (!sheet) throw new Error("Template worksheet missing");
		const address = (target: string) => {
			const cell = sheet.getCell(target);
			if (
				Number(cell.col) > 16384 ||
				Number(cell.row) > 1048576 ||
				cell.master.address !== cell.address
			)
				throw new Error("Invalid template cell");
			return cell;
		};
		for (const target of Object.keys(bindings.cells)) address(target);
		if (bindings.items) {
			for (const column of Object.keys(bindings.items.columns)) {
				for (let offset = 0; offset < bindings.items.capacity; offset++) {
					const target = `${column}${bindings.items.startRow + offset}`;
					address(target);
					if (Object.hasOwn(bindings.cells, target))
						throw new Error("Overlapping template bindings");
				}
			}
		}
		return { workbook, sheet, bindings };
	} catch (error) {
		if (error instanceof BadRequestException) throw error;
		throw new BadRequestException(
			"订单模板无效，或包含不支持的文件内容/单元格映射",
		);
	}
}

export async function renderSalesOrderDocumentXlsx(
	bytes: Buffer,
	rawBindings: unknown,
	snapshot: OrderDocumentSnapshot,
) {
	const { workbook, sheet, bindings } = await readSalesOrderDocumentTemplate(
		bytes,
		rawBindings,
	);
	invalidateSalesOrderDocumentFormulas(workbook);
	const text = (value: string | null) => {
		if (value && value.length > 32767)
			throw new BadRequestException("订单字段超出Excel单元格文本长度");
		return value ?? "";
	};
	const decimal = (value: string, scale: number) => {
		const number = Number(value);
		if (!Number.isFinite(number) || number.toFixed(scale) !== value) {
			if (snapshot.document) return text(value);
			throw new BadRequestException("订单数值无法无损写入Excel");
		}
		return number;
	};
	for (const [target, field] of Object.entries(bindings.cells)) {
		const [group, name] = field.split(".");
		const groups = {
			order: snapshot.order,
			customer: snapshot.customer,
			fundAccount: snapshot.fundAccount,
			seller: snapshot.seller,
			shipment: snapshot.shipment,
			document: snapshot.document,
		};
		const record = groups[group as keyof typeof groups];
		const value = record?.[name as keyof typeof record];
		sheet.getCell(target).value =
			typeof value === "string" &&
			[
				"order.totalAmount",
				"order.sampleFeeApplied",
				"order.outstandingAmount",
			].includes(field)
				? decimal(value, 2)
				: text(typeof value === "string" ? value : null);
	}
	if (bindings.items) {
		if (snapshot.items.length > bindings.items.capacity)
			throw new BadRequestException("订单明细超出模板预留行数");
		for (let offset = 0; offset < bindings.items.capacity; offset++) {
			const item = snapshot.items[offset];
			for (const [column, field] of Object.entries(bindings.items.columns)) {
				const cell = sheet.getCell(
					`${column}${bindings.items.startRow + offset}`,
				);
				const value = item?.[field];
				cell.value =
					!item && snapshot.document
						? null
						: typeof value === "string" &&
								[
									"quantity",
									"unitPrice",
									"totalPrice",
									"cartonCount",
									"netWeight",
									"grossWeight",
									"volume",
								].includes(field)
							? decimal(value, value.split(".")[1]?.length ?? 0)
							: text(value ?? null);
			}
		}
	} else if (snapshot.items.length)
		throw new BadRequestException("模板未配置订单明细映射");
	workbook.calcProperties.fullCalcOnLoad = true;
	const archive = await JSZip.loadAsync(await workbook.xlsx.writeBuffer());
	await preserveSalesOrderDocumentColumnBreaks(archive, bytes);
	await preserveSalesOrderDocumentDefinedNames(archive, bytes);
	await preserveSalesOrderDocumentTableMetadata(archive, bytes);
	await preserveSalesOrderDocumentExternalLinks(archive, bytes);
	const output = await archive.generateAsync({
		type: "nodebuffer",
		compression: "DEFLATE",
	});
	if (output.length > 64 * 1024 * 1024)
		throw new BadRequestException("生成单据超过64MB");
	return output;
}
