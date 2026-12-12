import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { type Db, Prisma } from "@crm/db";
import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { InjectDatabase } from "../database/database.constants";
import { restructureSalesOrderDocumentTemplate } from "./sales-order-document-structure";
import { salesOrderDocumentTemplateStructureInput } from "./sales-order-document-structure.contracts";
import {
	salesOrderDocumentTemplateDeleteInput,
	salesOrderDocumentTemplateSaveInput,
} from "./sales-order-document-template.contracts";
import {
	editSalesOrderDocumentTemplate,
	salesOrderDocumentTemplateEditInput,
} from "./sales-order-document-template-edit";
import { readSalesOrderDocumentTemplate } from "./sales-order-document-xlsx";

type SaveInput = ReturnType<typeof salesOrderDocumentTemplateSaveInput.parse>;

@Injectable()
export class SalesOrderDocumentTemplatesService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async list(userId: string) {
		await new AccessService(this.db).effective(userId);
		return this.db.salesOrderDocumentTemplate.findMany({
			where: { OR: [{ ownerId: userId }, { builtIn: true }], deletedAt: null },
			orderBy: [{ builtIn: "desc" }, { updatedAt: "desc" }, { id: "asc" }],
			select: {
				id: true,
				name: true,
				version: true,
				updatedAt: true,
				kind: true,
				builtIn: true,
			},
		});
	}

	private async receipt(
		tx: Prisma.TransactionClient,
		userId: string,
		input: SaveInput,
		sha256: string,
	) {
		await new AccessService(tx as Db).effective(userId);
		const revision = await tx.salesOrderDocumentTemplateVersion.findUnique({
			where: { id: input.requestId },
			select: {
				id: true,
				templateId: true,
				version: true,
				filename: true,
				sha256: true,
				bindings: true,
				template: { select: { ownerId: true, kind: true, deletedAt: true } },
			},
		});
		if (!revision) return null;
		const audit = await tx.accessAudit.findFirst({
			where: {
				actorId: userId,
				action: "sales_order_document_template.save",
				targetId: revision.id,
			},
			select: { after: true },
		});
		const metadata = audit?.after;
		if (
			revision.template.ownerId !== userId ||
			revision.template.kind !== input.kind ||
			revision.template.deletedAt ||
			revision.sha256 !== sha256 ||
			revision.filename !== input.filename ||
			revision.version !== input.expectedVersion + 1 ||
			(input.templateId !== null && revision.templateId !== input.templateId) ||
			!isDeepStrictEqual(revision.bindings, input.bindings) ||
			!metadata ||
			typeof metadata !== "object" ||
			Array.isArray(metadata) ||
			metadata.name !== input.name
		)
			throw new ConflictException("模板保存请求与原结果不一致");
		return {
			id: revision.templateId,
			revisionId: revision.id,
			version: revision.version,
		};
	}

	async save(userId: string, raw: unknown, bytes: Buffer) {
		return this.saveRevision(userId, raw, { upload: bytes });
	}

	private async saveRevision(
		userId: string,
		raw: unknown,
		source: { upload: Buffer } | { validatedEdit: Buffer },
	) {
		const input = salesOrderDocumentTemplateSaveInput.parse(raw);
		const content = Buffer.from(
			"upload" in source ? source.upload : source.validatedEdit,
		);
		const sha256 = createHash("sha256").update(content).digest("hex");
		const previous = await this.db.$transaction(
			(tx) => this.receipt(tx, userId, input, sha256),
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
		if (previous) return previous;
		if (
			input.templateId &&
			!(await this.db.salesOrderDocumentTemplate.findFirst({
				where: {
					id: input.templateId,
					ownerId: userId,
					kind: input.kind,
					deletedAt: null,
					version: input.expectedVersion,
				},
				select: { id: true },
			}))
		)
			throw new ConflictException("模板已变更或没有编辑权限，请刷新后重试");
		if ("upload" in source)
			await readSalesOrderDocumentTemplate(content, input.bindings);
		try {
			return await this.db.$transaction(
				async (tx) => {
					const existing = await this.receipt(tx, userId, input, sha256);
					if (existing) return existing;
					let templateId: string;
					if (input.templateId) {
						const changed = await tx.salesOrderDocumentTemplate.updateMany({
							where: {
								id: input.templateId,
								ownerId: userId,
								kind: input.kind,
								deletedAt: null,
								version: input.expectedVersion,
							},
							data: { version: { increment: 1 }, name: input.name },
						});
						if (changed.count !== 1)
							throw new ConflictException(
								"模板已变更或没有编辑权限，请刷新后重试",
							);
						templateId = input.templateId;
					} else {
						templateId = (
							await tx.salesOrderDocumentTemplate.create({
								data: { name: input.name, ownerId: userId, kind: input.kind },
								select: { id: true },
							})
						).id;
					}
					const revision = await tx.salesOrderDocumentTemplateVersion.create({
						data: {
							id: input.requestId,
							templateId,
							version: input.expectedVersion + 1,
							filename: input.filename,
							content,
							sha256,
							byteSize: content.length,
							bindings: input.bindings,
							createdById: userId,
						},
						select: { id: true, version: true },
					});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "sales_order_document_template.save",
							targetId: revision.id,
							after: {
								templateId,
								name: input.name,
								version: revision.version,
								sha256,
								byteSize: content.length,
							},
						},
					});
					return {
						id: templateId,
						revisionId: revision.id,
						version: revision.version,
					};
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			const existing = await this.db.$transaction(
				(tx) => this.receipt(tx, userId, input, sha256),
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
			if (existing) return existing;
			throw error;
		}
	}

	async asset(userId: string, templateId: string, version: number) {
		await new AccessService(this.db).effective(userId);
		const revision = await this.db.salesOrderDocumentTemplateVersion.findFirst({
			where: {
				templateId,
				version,
				template: {
					is: { OR: [{ ownerId: userId }, { builtIn: true }], deletedAt: null },
				},
			},
			include: { template: { select: { kind: true } } },
		});
		if (!revision) throw new NotFoundException("订单模板不存在或没有读取权限");
		const content = Buffer.from(revision.content);
		if (
			content.length !== revision.byteSize ||
			createHash("sha256").update(content).digest("hex") !== revision.sha256
		)
			throw new ConflictException("订单模板内容校验失败");
		return { ...revision, content };
	}

	async editStructure(userId: string, raw: unknown) {
		const input = salesOrderDocumentTemplateStructureInput.parse(raw);
		const source = await this.asset(
			userId,
			input.templateId,
			input.expectedVersion,
		);
		const result = await restructureSalesOrderDocumentTemplate(
			source.content,
			source.bindings,
			input.operations,
		);
		if (result.removed.length && !input.confirmRemovedBindings)
			throw new BadRequestException({
				message: "结构修改将删除字段映射，需要确认",
				removedBindings: result.removed,
			});
		const saved = await this.saveRevision(
			userId,
			{
				requestId: input.requestId,
				templateId: input.templateId,
				expectedVersion: input.expectedVersion,
				name: input.name,
				kind: salesOrderDocumentTemplateSaveInput.shape.kind.parse(
					source.template.kind,
				),
				filename: source.filename,
				bindings: result.bindings,
			},
			{ validatedEdit: result.content },
		);
		return { ...saved, removedBindings: result.removed };
	}

	async editCells(userId: string, raw: unknown) {
		const input = salesOrderDocumentTemplateEditInput.parse(raw);
		const source = await this.asset(
			userId,
			input.templateId,
			input.expectedVersion,
		);
		const bindings = salesOrderDocumentTemplateSaveInput.shape.bindings.parse(
			source.bindings,
		);
		const content = await editSalesOrderDocumentTemplate(
			source.content,
			bindings,
			input.edits,
		);
		return this.saveRevision(
			userId,
			{
				requestId: input.requestId,
				templateId: input.templateId,
				expectedVersion: input.expectedVersion,
				name: input.name,
				kind: salesOrderDocumentTemplateSaveInput.shape.kind.parse(
					source.template.kind,
				),
				filename: source.filename,
				bindings,
			},
			{ validatedEdit: content },
		);
	}

	async remove(userId: string, raw: unknown) {
		const input = salesOrderDocumentTemplateDeleteInput.parse(raw);
		const receipt = async (tx: Prisma.TransactionClient) => {
			await new AccessService(tx as Db).effective(userId);
			const deleted = await tx.salesOrderDocumentTemplate.findFirst({
				where: {
					id: input.templateId,
					ownerId: userId,
					deletedAt: { not: null },
					version: input.expectedVersion + 1,
				},
			});
			if (!deleted) return null;
			const audit = await tx.accessAudit.findFirst({
				where: {
					actorId: userId,
					targetId: deleted.id,
					action: "sales_order_document_template.delete",
					before: { path: ["version"], equals: input.expectedVersion },
					after: { path: ["version"], equals: deleted.version },
				},
				select: { id: true },
			});
			return audit ? { id: deleted.id, version: deleted.version } : null;
		};
		try {
			return await this.db.$transaction(
				async (tx) => {
					const existing = await receipt(tx);
					if (existing) return existing;
					const current = await tx.salesOrderDocumentTemplate.findFirst({
						where: { id: input.templateId, ownerId: userId },
					});
					if (!current)
						throw new NotFoundException("订单模板不存在或没有编辑权限");
					if (current.deletedAt || current.version !== input.expectedVersion)
						throw new ConflictException("模板已变更，请刷新后重试");
					const deletedAt = new Date();
					const changed = await tx.salesOrderDocumentTemplate.updateMany({
						where: {
							id: current.id,
							ownerId: userId,
							version: input.expectedVersion,
							deletedAt: null,
						},
						data: { deletedAt, version: { increment: 1 } },
					});
					if (changed.count !== 1)
						throw new ConflictException("模板已变更，请刷新后重试");
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							targetId: current.id,
							action: "sales_order_document_template.delete",
							before: { name: current.name, version: current.version },
							after: {
								version: current.version + 1,
								deletedAt: deletedAt.toISOString(),
							},
						},
					});
					return { id: current.id, version: current.version + 1 };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			const recovered = await this.db.$transaction(receipt, {
				isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
			});
			if (recovered) return recovered;
			throw error;
		}
	}
}
