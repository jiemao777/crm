import { createHash, randomUUID } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import {
	BadRequestException,
	ConflictException,
	Inject,
	Injectable,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common";
import { requireCustomerDocumentAccess } from "../companies/customer-document-access";
import { persistUploadedCustomerDocument } from "../companies/customer-document-persistence";
import {
	customerDocumentStorageRoot,
	deleteCustomerDocumentStorage,
	writeCustomerDocument,
} from "../companies/customer-document-storage";
import {
	CustomerDocumentUploadRejectedException,
	customerDocumentUploadTransaction,
} from "../companies/customer-document-upload-transaction";
import { InjectDatabase } from "../database/database.constants";
import { ShipmentsService } from "../shipments/shipments.service";
import { renderSalesOrderDocumentExport } from "./sales-order-document-export";
import { reserveSalesOrderDocumentNumber } from "./sales-order-document-number";
import {
	convertSalesOrderDocumentPdf,
	salesOrderPdfConversionReady,
} from "./sales-order-document-pdf";
import {
	documentSnapshotWithHash,
	maskDocumentFundAccount,
	type OrderDocumentSnapshot,
	salesOrderDocumentSnapshot,
} from "./sales-order-document-snapshot";
import {
	salesOrderDocumentGenerateInput,
	salesOrderDocumentPreviewInput,
} from "./sales-order-document-template.contracts";
import { SalesOrderDocumentTemplatesService } from "./sales-order-document-templates.service";

type Input = ReturnType<typeof salesOrderDocumentGenerateInput.parse>;

@Injectable()
export class SalesOrderDocumentGenerationService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(ShipmentsService)
		private readonly shipments: ShipmentsService = new ShipmentsService(db),
	) {}
	async capabilities(userId: string, companyId: string) {
		await this.db.$transaction((tx) =>
			requireCustomerDocumentAccess(tx as Db, userId, companyId, "update"),
		);
		return { pdf: await salesOrderPdfConversionReady() };
	}

	async preview(
		userId: string,
		companyId: string,
		orderId: string,
		shipmentId?: string,
	) {
		return this.db.$transaction(
			async (tx) => {
				await requireCustomerDocumentAccess(
					tx as Db,
					userId,
					companyId,
					"update",
				);
				const result = await this.snapshot(
					tx,
					userId,
					{ companyId, orderId, shipmentId },
					Boolean(shipmentId),
				);
				const numbered = shipmentId
					? result
					: await this.snapshot(tx, userId, { companyId, orderId }, true);
				return {
					...result,
					numberedSha256: numbered.sha256,
					snapshot: maskDocumentFundAccount(result.snapshot),
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	private async snapshot(
		tx: Prisma.TransactionClient,
		userId: string,
		input: Pick<Input, "companyId" | "orderId" | "shipmentId">,
		numbered: boolean,
	) {
		const order = await salesOrderDocumentSnapshot(
			tx as Db,
			userId,
			input.orderId,
			numbered,
		);
		if (order.snapshot.customer.id !== input.companyId)
			throw new NotFoundException("订单与归档客户不匹配");
		if (!input.shipmentId) return order;
		const shipment = await this.shipments.documentSource(
			tx,
			userId,
			input.shipmentId,
		);
		const shipmentItems = shipment.items.filter(
			(item) => item.orderId === input.orderId,
		);
		if (shipment.companyId !== input.companyId || !shipmentItems.length)
			throw new NotFoundException("出运安排与销售订单不匹配");
		const orderItems = new Map(
			order.snapshot.items.map((item) => [item.id, item]),
		);
		const items = shipmentItems
			.map((line) => {
				const item = line.salesOrderItemId
					? orderItems.get(line.salesOrderItemId)
					: undefined;
				if (!item)
					throw new ConflictException("出运明细找不到对应的销售订单行");
				return {
					...item,
					quantity: line.quantity.toFixed(4),
					totalPrice: line.quantity.equals(item.quantity)
						? item.totalPrice
						: line.quantity.mul(item.unitPrice).toFixed(2),
					cartonCount: line.cartonCount?.toString() ?? null,
					netWeight: line.netWeight?.toString() ?? null,
					grossWeight: line.grossWeight?.toString() ?? null,
					volume: line.volume?.toString() ?? null,
				};
			})
			.sort((left, right) => left.id.localeCompare(right.id));
		const subtotal = items.reduce(
			(sum, item) => sum.plus(item.totalPrice),
			new Prisma.Decimal(0),
		);
		const day = (value: Date | null) =>
			value?.toISOString().slice(0, 10) ?? null;
		const snapshot: OrderDocumentSnapshot = {
			...order.snapshot,
			order: { ...order.snapshot.order, totalAmount: subtotal.toFixed(2) },
			shipment: {
				id: shipment.id,
				number: shipment.shipmentNumber,
				date: day(shipment.shipmentDate),
				etd: day(shipment.etd),
				eta: day(shipment.eta),
				portOfLoading: shipment.portOfLoading,
				portOfDischarge: shipment.portOfDischarge,
				vessel: shipment.vessel,
				voyage: shipment.voyage,
				containerNo: shipment.containerNo,
				billOfLadingNo: shipment.billOfLadingNo,
			},
			items,
		};
		return documentSnapshotWithHash(snapshot);
	}

	private async source(
		tx: Prisma.TransactionClient,
		userId: string,
		input: Input,
	) {
		await requireCustomerDocumentAccess(
			tx as Db,
			userId,
			input.companyId,
			"update",
		);
		if (
			input.folderId &&
			!(await tx.customerDocumentFolder.findFirst({
				where: { id: input.folderId, companyId: input.companyId },
				select: { id: true },
			}))
		)
			throw new NotFoundException("客户目录不存在");
		const template = await new SalesOrderDocumentTemplatesService(
			tx as Db,
		).asset(userId, input.templateId, input.templateVersion);
		if (template.template.kind === "PI" && input.shipmentId)
			throw new BadRequestException(
				"出运单证请选择商业发票、装箱单或销售合同模板",
			);
		if (
			template.template.kind !== "PI" &&
			(input.edits || input.structureOperations || input.exportSteps)
		)
			throw new BadRequestException(
				"请通过模板版本修改单证版式，生成时使用已确认的模板与源数据",
			);
		const order = await this.snapshot(
			tx,
			userId,
			input,
			template.template.kind !== "PI",
		);
		if (
			input.expectedSnapshotSha256 &&
			input.expectedSnapshotSha256 !== order.sha256
		)
			throw new ConflictException("订单已变更，请刷新后重新生成");
		const orderName = order.snapshot.order.number
			.replace(/[^\p{L}\p{N}._-]/gu, "_")
			.slice(0, 100);
		return {
			order,
			template,
			name: `${orderName || "order"}-${template.filename.slice(0, -5).slice(0, 100)}.${input.format === "PDF" ? "pdf" : "xlsx"}`,
		};
	}

	private documentName(source: { name: string }, number: string | null) {
		return number ? `${number}-${source.name}` : source.name;
	}

	private async receipt(
		tx: Prisma.TransactionClient,
		userId: string,
		input: Input,
		source: Awaited<ReturnType<SalesOrderDocumentGenerationService["source"]>>,
	) {
		const generation = await tx.salesOrderDocumentGeneration.findUnique({
			where: { requestId: input.requestId },
			include: { document: true },
		});
		if (!generation) return null;
		const document = generation.document;
		const audit = document
			? await tx.accessAudit.findFirst({
					where: {
						actorId: userId,
						targetId: document.id,
						action: "customer_document.generate_order",
					},
					select: { after: true },
				})
			: null;
		const savedEditsHash =
			audit?.after &&
			typeof audit.after === "object" &&
			!Array.isArray(audit.after)
				? (audit.after.exportEditsSha256 ?? null)
				: null;
		const editsHash = input.edits
			? createHash("sha256").update(JSON.stringify(input.edits)).digest("hex")
			: null;
		const savedPrintHash =
			audit?.after &&
			typeof audit.after === "object" &&
			!Array.isArray(audit.after)
				? (audit.after.printSettingsSha256 ?? null)
				: null;
		const printHash = input.printSettings
			? createHash("sha256")
					.update(JSON.stringify(input.printSettings))
					.digest("hex")
			: null;
		const savedStructureHash =
			audit?.after &&
			typeof audit.after === "object" &&
			!Array.isArray(audit.after)
				? (audit.after.exportStructureSha256 ?? null)
				: null;
		const structureHash = input.structureOperations
			? createHash("sha256")
					.update(JSON.stringify(input.structureOperations))
					.digest("hex")
			: null;
		const savedStepsHash =
			audit?.after &&
			typeof audit.after === "object" &&
			!Array.isArray(audit.after)
				? (audit.after.exportStepsSha256 ?? null)
				: null;
		const stepsHash = input.exportSteps
			? createHash("sha256")
					.update(JSON.stringify(input.exportSteps))
					.digest("hex")
			: null;
		if (
			savedStepsHash !== stepsHash ||
			savedStructureHash !== structureHash ||
			savedPrintHash !== printHash ||
			savedEditsHash !== editsHash ||
			generation.generatedById !== userId ||
			generation.companyId !== input.companyId ||
			generation.orderId !== input.orderId ||
			generation.shipmentId !== (input.shipmentId ?? null) ||
			generation.kind !== source.template.template.kind ||
			generation.templateVersionId !== source.template.id ||
			generation.snapshotSha256 !==
				(generation.number
					? documentSnapshotWithHash({
							...source.order.snapshot,
							document: { number: generation.number },
						}).sha256
					: source.order.sha256) ||
			generation.format !== input.format ||
			!document ||
			document.companyId !== input.companyId ||
			document.folderId !== input.folderId ||
			document.uploadedById !== userId ||
			document.status !== "READY" ||
			document.source !== "SALES_ORDER" ||
			document.sourceOrderId !== input.orderId ||
			document.name !== this.documentName(source, generation.number)
		)
			throw new ConflictException("单据生成请求与原结果不一致，请重新确认");
		return document;
	}

	async previewFile(userId: string, raw: unknown, masked = false) {
		const input = {
			...salesOrderDocumentPreviewInput.parse(raw),
			requestId: randomUUID(),
			folderId: null,
		};
		const source = await this.db.$transaction(
			(tx) => this.source(tx, userId, input),
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
		const previewSnapshot =
			source.template.template.kind === "PI"
				? source.order.snapshot
				: { ...source.order.snapshot, document: { number: "PREVIEW" } };
		const xlsx = await renderSalesOrderDocumentExport(
			source.template.content,
			source.template.bindings,
			masked ? maskDocumentFundAccount(previewSnapshot) : previewSnapshot,
			input,
		);
		const content =
			input.format === "PDF" ? await convertSalesOrderDocumentPdf(xlsx) : xlsx;
		await this.db.$transaction(
			async (tx) => {
				const current = await this.source(tx, userId, input);
				if (
					current.order.sha256 !== source.order.sha256 ||
					current.template.sha256 !== source.template.sha256 ||
					current.name !== source.name
				)
					throw new ConflictException("订单或模板已变更，请重新预览");
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
		return {
			content,
			filename: source.name,
			contentType:
				input.format === "PDF"
					? "application/pdf"
					: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		};
	}

	async generate(userId: string, raw: unknown) {
		const input = salesOrderDocumentGenerateInput.parse(raw);
		const root = customerDocumentStorageRoot();
		if (!root) throw new ServiceUnavailableException("客户文档存储尚未配置");
		const preparation = await this.db.$transaction(
			async (tx) => {
				const source = await this.source(tx, userId, input);
				return {
					source,
					receipt: await this.receipt(tx, userId, input, source),
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
		const result = (document: {
			id: string;
			name: string;
			version: number;
		}) => ({ id: document.id, name: document.name, version: document.version });
		if (preparation.receipt) return result(preparation.receipt);
		const source = preparation.source;
		const kind = source.template.template.kind;
		const number =
			kind === "PI"
				? null
				: await reserveSalesOrderDocumentNumber(
						this.db,
						input.requestId,
						kind,
						documentSnapshotWithHash({
							userId,
							input,
							sourceHash: source.order.sha256,
							template: source.template.sha256,
						}).sha256,
					);
		const output = number
			? documentSnapshotWithHash({
					...source.order.snapshot,
					document: { number },
				})
			: source.order;
		const xlsx = await renderSalesOrderDocumentExport(
			source.template.content,
			source.template.bindings,
			output.snapshot,
			input,
		);
		const bytes =
			input.format === "PDF" ? await convertSalesOrderDocumentPdf(xlsx) : xlsx;
		const stored = await writeCustomerDocument(root, bytes, 64 * 1024 * 1024);
		const revalidate = async (tx: Prisma.TransactionClient) => {
			const current = await this.source(tx, userId, input);
			if (
				current.order.sha256 !== source.order.sha256 ||
				current.template.sha256 !== source.template.sha256 ||
				current.name !== source.name
			)
				throw new ConflictException("订单或模板已变更，请重新生成");
			return current;
		};
		try {
			const committed = await customerDocumentUploadTransaction(
				this.db,
				async (tx) => {
					await revalidate(tx);
					const previous = await this.receipt(tx, userId, input, source);
					if (previous) return { document: previous, created: false };
					const document = await persistUploadedCustomerDocument(
						tx,
						{
							...stored,
							companyId: input.companyId,
							folderId: input.folderId,
							uploadedById: userId,
							name: this.documentName(source, number),
							contentType:
								input.format === "PDF"
									? "application/pdf"
									: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
						},
						{ source: "SALES_ORDER", sourceOrderId: input.orderId },
					);
					await tx.salesOrderDocumentGeneration.create({
						data: {
							requestId: input.requestId,
							orderId: input.orderId,
							companyId: input.companyId,
							generatedById: userId,
							templateVersionId: source.template.id,
							snapshot: output.snapshot,
							snapshotSha256: output.sha256,
							format: input.format,
							kind,
							number,
							shipmentId: input.shipmentId,
							documentId: document.id,
						},
					});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "customer_document.generate_order",
							targetId: document.id,
							after: {
								requestId: input.requestId,
								exportStepsSha256: input.exportSteps
									? createHash("sha256")
											.update(JSON.stringify(input.exportSteps))
											.digest("hex")
									: null,
								exportStructureSha256: input.structureOperations
									? createHash("sha256")
											.update(JSON.stringify(input.structureOperations))
											.digest("hex")
									: null,
								companyId: input.companyId,
								folderId: input.folderId,
								orderId: input.orderId,
								...(number
									? { number, kind, shipmentId: input.shipmentId ?? null }
									: {}),
								templateVersionId: source.template.id,
								snapshotSha256: output.sha256,
								printSettingsSha256: input.printSettings
									? createHash("sha256")
											.update(JSON.stringify(input.printSettings))
											.digest("hex")
									: null,
								exportEditsSha256: input.edits
									? createHash("sha256")
											.update(JSON.stringify(input.edits))
											.digest("hex")
									: null,
								sha256: stored.sha256,
								byteSize: stored.byteSize,
								version: document.version,
							},
						},
					});
					return { document, created: true };
				},
			);
			if (!committed.created)
				await deleteCustomerDocumentStorage(root, stored.storageKey);
			return result(committed.document);
		} catch (error) {
			let recovered: Awaited<
				ReturnType<SalesOrderDocumentGenerationService["receipt"]>
			>;
			try {
				recovered = await this.db.$transaction(
					async (tx) => {
						await revalidate(tx);
						return this.receipt(tx, userId, input, source);
					},
					{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
				);
			} catch (recoveryError) {
				if (error instanceof CustomerDocumentUploadRejectedException)
					await deleteCustomerDocumentStorage(root, stored.storageKey);
				throw recoveryError;
			}
			if (recovered) {
				if (recovered.storageKey !== stored.storageKey)
					await deleteCustomerDocumentStorage(root, stored.storageKey);
				return result(recovered);
			}
			if (error instanceof CustomerDocumentUploadRejectedException)
				await deleteCustomerDocumentStorage(root, stored.storageKey);
			throw error;
		}
	}
}
