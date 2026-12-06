import { createHash, randomUUID } from "node:crypto";
import { readdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type Db, Prisma } from "@crm/db";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { quotationMappingSuggestion } from "@crm/db/quotation-extraction";
import { WORKSPACE_ID } from "@crm/db/workspace";
import type { OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import {
	BadRequestException,
	ConflictException,
	Injectable,
	Logger,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common";
import { utils } from "xlsx";
import type { z } from "zod";
import { readArchivableMailAttachment } from "../companies/customer-document-mail-archive.service";
import { persistUploadedCustomerDocument } from "../companies/customer-document-persistence";
import {
	customerDocumentStorageRoot,
	deleteCustomerDocumentStorage,
	readVerifiedCustomerDocument,
	writeCustomerDocument,
} from "../companies/customer-document-storage";
import { assertCompanyAccess } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { convertSalesOrderDocumentPdf } from "../deals/sales-order-document-pdf";
import { quotationMailWorkbook } from "../google/quotation-mail-document";
import { parseExcelQuotation } from "./excel-quotation";
import {
	confirmExcelInput,
	excelBytesLimit,
	excelMapping,
	type Mapping,
} from "./excel-quotation.contracts";
import { exportExcelQuotation } from "./excel-quotation-export";
import { requestQuotationExtraction } from "./quotation-extraction";
import { quotationNumber } from "./quotation-number";
import { lockQuotationExchangeRate } from "./quotation-rate";
import {
	downloadQuotationTemplate,
	quotationTemplateCatalog,
} from "./quotation-template-catalog";
import { quotationLocation } from "./quotations.contracts";
import {
	docxType,
	exportWordQuotation,
	parseWordQuotation,
} from "./word-quotation";

const isWord = (name: string) => /\.docx$/i.test(name);
function parseFile(name: string, bytes: Buffer, mapping?: Mapping) {
	if (/\.doc$/i.test(name))
		throw new BadRequestException(
			"旧版 .doc 不支持原格式回填，请另存为 .docx 后上传",
		);
	return isWord(name)
		? parseWordQuotation(bytes, mapping)
		: parseExcelQuotation(name, bytes, mapping);
}
const day = 24 * 3600 * 1000;
const xlsxType =
	"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export function quotationStorage() {
	const path = customerDocumentStorageRoot();
	if (!path)
		throw new ServiceUnavailableException(
			"客户文档存储尚未配置，无法导入或下载原模板",
		);
	return path;
}
export function staging(root: string) {
	return join(root, "quotation-uploads");
}
type Upload = {
	storageKey: string;
	sha256: string;
	byteSize: number;
	name: string;
	contentType: string;
};
type MailSource = { messageId: string; attachmentId: string };
type Ticket = Upload & { mailSource?: MailSource } & {
	userId: string;
	companyId: string;
	expires: number;
};
const gone = () =>
	new NotFoundException("导入草稿已过期或不可访问，请重新上传");
@Injectable()
export class ExcelQuotationFiles implements OnModuleInit, OnModuleDestroy {
	constructor(@InjectDatabase() private readonly db: Db) {}
	private timer?: ReturnType<typeof setInterval>;
	private readonly logger = new Logger(ExcelQuotationFiles.name);
	onModuleInit() {
		const clean = () =>
			void this.cleanup().catch(() => this.logger.warn("报价临时文件清理失败"));
		clean();
		this.timer = setInterval(clean, 3600000);
		this.timer.unref();
	}
	onModuleDestroy() {
		clearInterval(this.timer);
	}
	async cleanup(now = Date.now()) {
		const root = customerDocumentStorageRoot();
		if (!root) return;
		const tmp = staging(root);
		const names = await readdir(tmp).catch((e) => {
			if (e.code === "ENOENT") return [] as string[];
			throw e;
		});
		for (const name of names) {
			if (!/^[a-f\d-]{36}(?:\.json|\.partial)?$/i.test(name)) continue;
			const path = join(tmp, name);
			const info = await stat(path).catch(() => null);
			if (info && info.mtimeMs + day <= now)
				await unlink(path).catch((e) => {
					if (e.code !== "ENOENT") throw e;
				});
		}
	}
	async writable(
		userId: string,
		companyId: string,
		db: Db = this.db,
		lock = false,
	) {
		await assertCompanyAccess(db, userId, companyId);
		if (!(await customerTaskIsActive(db, { companyId }, lock)))
			throw new ConflictException("回收箱客户不能导入报价");
	}
	async stageMail(userId: string, companyId: string, source: MailSource) {
		await this.writable(userId, companyId);
		const root = quotationStorage();
		const { bytes, name, contentType } = await readArchivableMailAttachment(
			this.db,
			userId,
			source.attachmentId,
			excelBytesLimit,
			source.messageId,
		);
		const file = await writeCustomerDocument(
			staging(root),
			bytes,
			excelBytesLimit,
		);
		return this.stage(
			userId,
			companyId,
			{ ...file, name, contentType },
			source,
		);
	}
	private async verifyMail(db: Db, userId: string, ticket: Ticket) {
		if (!ticket.mailSource) return;
		const fresh = await readArchivableMailAttachment(
			db,
			userId,
			ticket.mailSource.attachmentId,
			excelBytesLimit,
			ticket.mailSource.messageId,
		);
		if (
			fresh.name !== ticket.name ||
			createHash("sha256").update(fresh.bytes).digest("hex") !== ticket.sha256
		)
			throw new ConflictException("邮件附件已变更，请重新解析");
	}
	async stage(
		userId: string,
		companyId: string,
		file: Upload,
		mailSource?: MailSource,
	) {
		const tmp = staging(quotationStorage());
		try {
			if (file.byteSize > excelBytesLimit)
				throw new BadRequestException("Excel 报价文件不得超过 20 MiB");
			await this.writable(userId, companyId);
			const bytes = await readVerifiedCustomerDocument(
				tmp,
				file.storageKey,
				{ ...file, byteSize: BigInt(file.byteSize) },
				excelBytesLimit,
			);
			const parsed = await parseFile(file.name, bytes);
			const token = file.storageKey;
			await writeFile(
				join(tmp, `${token}.json`),
				JSON.stringify({
					...file,
					mailSource,
					userId,
					companyId,
					expires: Date.now() + day,
				} satisfies Ticket),
				{ flag: "wx", mode: 0o600 },
			);
			return { uploadToken: token, draft: parsed };
		} catch (e) {
			await deleteCustomerDocumentStorage(tmp, file.storageKey);
			throw e;
		}
	}
	private async ticket(userId: string, companyId: string, token: string) {
		if (!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(token))
			throw gone();
		const tmp = staging(quotationStorage());
		const data = await readFile(join(tmp, `${token}.json`), "utf8").catch(
			() => {
				throw gone();
			},
		);
		const ticket = JSON.parse(data) as Ticket;
		if (
			ticket.userId !== userId ||
			ticket.companyId !== companyId ||
			ticket.storageKey !== token ||
			ticket.expires <= Date.now()
		)
			throw gone();
		await this.writable(userId, companyId);
		await this.verifyMail(this.db, userId, ticket);
		return {
			ticket,
			bytes: await readVerifiedCustomerDocument(
				tmp,
				token,
				{ ...ticket, byteSize: BigInt(ticket.byteSize) },
				excelBytesLimit,
			),
		};
	}
	async remap(
		userId: string,
		companyId: string,
		token: string,
		mapping: Mapping,
	) {
		const { ticket, bytes } = await this.ticket(userId, companyId, token);
		return parseFile(ticket.name, bytes, mapping);
	}
	async suggest(
		userId: string,
		companyId: string,
		token: string,
		sheetName: string,
	) {
		const { ticket, bytes } = await this.ticket(userId, companyId, token);
		const draft = await parseFile(ticket.name, bytes);
		const preview = draft.previews.find((s) => s.sheetName === sheetName);
		if (!preview) throw new BadRequestException("找不到所选工作表");
		const rows = preview.rows.slice(0, 20);
		const response = await requestQuotationExtraction(
			"table_mapping",
			JSON.stringify(rows).slice(0, 32000),
			userId,
			quotationMappingSuggestion,
		);
		if (!response.result) return { mapping: null, notice: response.notice };
		const { headerRow, columns } = response.result;
		const head = rows.find((r) => r.rowIndex === headerRow);
		const mapping = {
			sheetName,
			headerRow,
			columns: Object.fromEntries(columns.map((c) => [c.field, c.column])),
		};
		if (
			!head ||
			!mapping.columns.quantity ||
			!mapping.columns.unitPrice ||
			!(mapping.columns.sku || mapping.columns.productName) ||
			new Set(columns.map((c) => c.field)).size !== columns.length ||
			new Set(columns.map((c) => c.column)).size !== columns.length ||
			columns.some((c) => !Object.hasOwn(head.values, c.column))
		)
			return { mapping: null, notice: "未找到可靠的表头，请手动指定" };
		return { mapping: excelMapping.parse(mapping), notice: null };
	}
	async confirm(userId: string, input: z.infer<typeof confirmExcelInput>) {
		const root = quotationStorage();
		const { ticket, bytes } = await this.ticket(
			userId,
			input.companyId,
			input.uploadToken,
		);
		const draft = await parseFile(ticket.name, bytes, input.mapping);
		const positions = new Map(
			draft.items.map((item) => [
				JSON.stringify([item.sheetName, item.rowIndex]),
				item,
			]),
		);
		const lines = input.items.map(
			({ sheetName, rowIndex, ...fields }, sortOrder) => {
				const key = JSON.stringify([sheetName, rowIndex]);
				const orig = positions.get(key);
				if (!orig)
					throw new BadRequestException("明细行位置无效或重复，请重新解析");
				positions.delete(key);
				return {
					...fields,
					sortOrder,
					lineTotal: new Prisma.Decimal(fields.quantity)
						.times(fields.unitPrice)
						.toDecimalPlaces(4),
					sourceLocation: {
						rowIndex,
						...(isWord(ticket.name)
							? {
									kind: "word",
									tableIndex: Number(sheetName.slice(2)),
									cells: Object.fromEntries(
										Object.entries(orig.cells).map(([k, col]) => [
											k,
											utils.decode_cell(col).c + 1,
										]),
									),
								}
							: { kind: "excel", sheetName, cells: orig.cells }),
						...(input.mapping ? { mapping: input.mapping } : {}),
					},
				};
			},
		);
		const total = lines.reduce(
			(sum, row) => sum.plus(row.lineTotal),
			new Prisma.Decimal(0),
		);
		if (total.gte("100000000000000"))
			throw new BadRequestException("报价金额超过上限");
		const permanent = await writeCustomerDocument(root, bytes, excelBytesLimit);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await this.writable(userId, input.companyId, tx as Db, true);
					await this.verifyMail(tx as Db, userId, ticket);
					await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${input.companyId}),hashtext(${ticket.sha256}))::text`;
					const existing = await tx.quotation.findFirst({
						where: {
							companyId: input.companyId,
							sourceDocument: { sha256: ticket.sha256 },
						},
						orderBy: { createdAt: "asc" },
						select: { id: true, quoteNumber: true },
					});
					if (existing)
						throw new ConflictException(
							"该文件已导入：" +
								existing.quoteNumber +
								" [" +
								existing.id +
								"]",
						);
					const doc = await persistUploadedCustomerDocument(
						tx,
						{
							...permanent,
							name: ticket.name,
							contentType: isWord(ticket.name)
								? docxType
								: /\.xlsx$/i.test(ticket.name)
									? xlsxType
									: "application/vnd.ms-excel",
							companyId: input.companyId,
							uploadedById: userId,
							folderId: null,
						},
						ticket.mailSource
							? {
									source: "MAIL",
									sourceAttachmentId: ticket.mailSource.attachmentId,
								}
							: undefined,
					);
					const id = randomUUID();
					return tx.quotation.create({
						data: {
							id,
							rootQuotationId: id,
							version: 1,
							sourceType: isWord(ticket.name) ? "WORD" : "EXCEL",
							companyId: input.companyId,
							createdById: userId,
							sourceDocumentId: doc.id,
							sourceEmailMessageId: ticket.mailSource?.messageId,
							sourceSummary: ticket.name,
							quoteNumber: quotationNumber(),
							originalQuoteNumber: input.originalQuoteNumber,
							quotationDate: input.quotationDate
								? new Date(input.quotationDate)
								: null,
							currency: input.currency,
							incoterm: input.incoterm,
							exchangeRate: await lockQuotationExchangeRate(
								tx,
								input.currency,
								input.quotationDate ?? null,
								input.exchangeRate,
							),
							subtotal: total,
							total,
							items: { create: lines },
						},
						select: { id: true, quoteNumber: true, version: true },
					});
				},
				{ isolationLevel: "ReadCommitted" },
			);
		} catch (err) {
			const saved = await this.db.customerDocument.findUnique({
				where: { storageKey: permanent.storageKey },
				select: { id: true },
			});
			if (!saved)
				await deleteCustomerDocumentStorage(root, permanent.storageKey);
			throw err;
		}
	}
	listTemplates() {
		return quotationTemplateCatalog(this.db);
	}
	async download(
		id: string,
		format: "source" | "template" | "xlsx" | "pdf",
		templateId?: string,
	) {
		if (templateId !== undefined) {
			if (format !== "xlsx" && format !== "pdf")
				throw new BadRequestException("请选择 Excel 或 PDF 格式");
			return downloadQuotationTemplate(this.db, id, templateId, format);
		}
		if (format === "xlsx") throw new BadRequestException("请选择报价模板");
		return (await this.prepareDownload(id, format)).generate();
	}
	async prepareDownload(
		id: string,
		format: "source" | "template" | "pdf",
	): Promise<{
		snapshot: unknown;
		generate: () => Promise<{ bytes: Buffer; name: string; type: string }>;
	}> {
		const quote = await this.db.quotation.findUnique({
			where: { id },
			include: {
				company: { select: { name: true } },
				items: { orderBy: { sortOrder: "asc" } },
				sourceDocument: true,
			},
		});
		if (!quote) throw new NotFoundException("报价不存在或无读取权限");
		const items = quote.items.map((i) => ({
			productName: i.productName,
			sku: i.sku,
			specification: i.specification,
			quantity: i.quantity.toString(),
			unit: i.unit,
			unitPrice: i.unitPrice.toString(),
			lineTotal: i.lineTotal.toString(),
			location: quotationLocation.safeParse(i.sourceLocation).data,
		}));
		if (format === "pdf") {
			const workspace = await this.db.organization.findUniqueOrThrow({
				where: { id: WORKSPACE_ID },
				select: { name: true },
			});
			const document = {
				...quote,
				issuer: workspace.name,
				customer: quote.company.name,
				inquiry: quote.originalQuoteNumber ?? quote.quoteNumber,
				validUntil: quote.validUntil?.toISOString().slice(0, 10) ?? null,
				total: quote.total.toString(),
				subtotal: quote.subtotal.toString(),
				items,
			};
			return {
				snapshot: document,
				generate: async () => ({
					bytes: await convertSalesOrderDocumentPdf(
						Buffer.from(await quotationMailWorkbook(document)),
					),
					name: `${quote.quoteNumber}.pdf`,
					type: "application/pdf",
				}),
			};
		}
		const doc = quote.sourceDocument;
		if (
			!doc ||
			doc.companyId !== quote.companyId ||
			doc.status !== "READY" ||
			doc.deletedAt
		)
			throw new NotFoundException("原始报价文件不存在");
		const readSource = () =>
			readVerifiedCustomerDocument(
				quotationStorage(),
				doc.storageKey,
				doc,
				excelBytesLimit,
			);
		if (format === "source")
			return {
				snapshot: doc,
				generate: async () => ({
					bytes: await readSource(),
					name: doc.name,
					type: doc.contentType,
				}),
			};
		const original = await this.db.quotation.findFirst({
			where: {
				companyId: quote.companyId,
				sourceDocumentId: doc.id,
				sourceType: isWord(doc.name) ? "WORD" : "EXCEL",
			},
			select: { items: { select: { sourceLocation: true } } },
		});
		const mapping = original?.items.flatMap((i) => {
			const loc = i.sourceLocation;
			return loc &&
				typeof loc === "object" &&
				!Array.isArray(loc) &&
				"mapping" in loc
				? [excelMapping.parse(loc.mapping)]
				: [];
		})[0];
		const data = {
			items: items.map((i) => ({
				...i,
				location:
					i.location?.kind === "word"
						? {
								sheetName: `表 ${i.location.tableIndex}`,
								rowIndex: i.location.rowIndex,
							}
						: i.location?.kind === "excel"
							? i.location
							: null,
			})),
			mapping,
			currency: quote.currency,
			incoterm: quote.incoterm,
			quotationDate: quote.quotationDate?.toISOString().slice(0, 10) ?? null,
			number: quote.parentQuotationId
				? quote.quoteNumber
				: quote.originalQuoteNumber,
			unsupportedTerms: !!(
				quote.originPort ||
				quote.destinationPort ||
				quote.validUntil
			),
		};
		const word = isWord(doc.name);
		return {
			snapshot: { data, doc },
			generate: async () => {
				const bytes = await readSource();
				return {
					bytes: word
						? await exportWordQuotation(bytes, data)
						: await exportExcelQuotation(doc.name, bytes, data),
					type: word ? docxType : xlsxType,
					name: quote.quoteNumber + (word ? ".docx" : ".xlsx"),
				};
			},
		};
	}
}
