import { createHash } from "node:crypto";
import { isWorkspaceAdmin } from "@crm/auth";
import { type Db, Prisma } from "@crm/db";
import {
	mailDocumentAssetIds,
	mailDocumentText,
	readMailDocument,
} from "@crm/db/mail-content";
import {
	type SalesGuideEntry,
	salesGuideLinks,
} from "@crm/db/mail-sales-guide";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	displayGuideLinks,
	guideConfigInput,
	guideLinkInput as guideLink,
	lockGuideConfig,
	readGuideConfig,
	resolveGuideLinks,
} from "./sales-guide-config";
import {
	guideImportInput,
	guideImportStartInput,
	guideImportTemplate,
	inspectGuideImport,
} from "./sales-guide-import";

export const guideListInput = z
	.object({
		page: z.number().int().min(0).max(10000).optional(),
		link: guideLink.optional(),
		unlinked: z.boolean().optional(),
		kind: z.enum(["script", "document", "advice"]).optional(),
		search: z.string().max(200).optional(),
		scope: z.enum(["PERSONAL", "TEAM"]).optional(),
	})
	.optional();

export const guideSaveInput = z.object({
	id: z.string().max(100).optional(),
	expectedVersion: z.number().int().min(0).optional(),
	kind: z.enum(["script", "document", "advice"]),
	stage: z.string().max(50),
	step: z.string().max(50),
	links: z.array(guideLink).max(40).optional(),
	title: z.string().trim().min(1).max(120),
	body: z.string().trim().max(20000),
	document: z.unknown().optional(),
	scope: z.enum(["PERSONAL", "TEAM"]),
	file: z
		.object({
			filename: z.string().min(1).max(200),
			contentBase64: z.string().max(2800000),
		})
		.optional(),
});
export const guideRemoveInput = z.object({
	id: z.string().min(1).max(100),
	expectedVersion: z.number().int().min(0),
});
const select = {
	id: true,
	userId: true,
	scope: true,
	kind: true,
	stage: true,
	step: true,
	links: true,
	title: true,
	body: true,
	document: true,
	filename: true,
	size: true,
	version: true,
	updatedAt: true,
} as const;

@Injectable()
export class SalesGuideService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}
	private async role(userId: string) {
		const role = await requireWorkspaceRole(this.db, userId);
		await this.access.assert(userId, "mail", "read");
		return role;
	}
	async configuration(userId: string) {
		const canManage = isWorkspaceAdmin(await this.role(userId));
		return { ...(await readGuideConfig(this.db)), canManage };
	}
	async saveConfiguration(
		raw: z.infer<typeof guideConfigInput>,
		userId: string,
	) {
		const input = guideConfigInput.parse(raw);
		if (!isWorkspaceAdmin(await this.role(userId)))
			throw new ForbiddenException("仅管理员可管理销售流程。");
		return this.db.$transaction(
			async (tx) => {
				const current = await lockGuideConfig(tx);
				if (current.version !== input.expectedVersion)
					throw new ConflictException("销售流程已更新，请刷新后重新编辑。");
				const flows = [
					current.flows.find((flow) => flow.id === "standard")!,
					...input.flows,
				];
				const oldLinks = new Map(
					current.flows.flatMap((flow) =>
						flow.stages.flatMap((stage) =>
							stage.steps.map(
								(step) => [step.id, `${flow.id}/${stage.id}`] as const,
							),
						),
					),
				);
				for (const flow of input.flows)
					for (const stage of flow.stages)
						for (const step of stage.steps) {
							if (
								oldLinks.has(step.id) &&
								oldLinks.get(step.id) !== `${flow.id}/${stage.id}`
							)
								throw new BadRequestException(
									"不能将已有环节移动到其他流程或阶段。",
								);
						}
				const ids = new Set(
					flows.flatMap((flow) =>
						flow.stages.flatMap((stage) => stage.steps.map((step) => step.id)),
					),
				);
				let detachedItems = 0;
				if (Array.from(oldLinks.keys()).some((id) => !ids.has(id))) {
					const rows = await tx.salesGuideItem.findMany({
						where: { NOT: { links: { equals: [] } } },
						select: { id: true, links: true, stage: true, step: true },
					});
					for (const row of rows) {
						const before = salesGuideLinks(row);
						const links = displayGuideLinks(row, flows);
						if (links.length !== before.length) {
							await tx.salesGuideItem.update({
								where: { id: row.id },
								data: {
									links,
									stage: links[0]?.stage ?? "",
									step: links[0]?.step ?? "",
									version: { increment: 1 },
								},
							});
							detachedItems++;
						}
					}
				}
				await tx.salesGuideConfig.update({
					where: { id: "workspace" },
					data: {
						flows: JSON.parse(JSON.stringify(flows)),
						version: { increment: 1 },
					},
				});
				return { version: current.version + 1, detachedItems };
			},
			{ timeout: 30000 },
		);
	}
	async list(userId: string, input?: z.infer<typeof guideListInput>) {
		const admin = isWorkspaceAdmin(await this.role(userId));
		const configuration = await readGuideConfig(this.db);
		const selectedLink = input?.link
			? resolveGuideLinks([input.link], configuration.flows)[0]
			: undefined;
		const rows = await this.db.salesGuideItem.findMany({
			where: {
				deletedAt: null,
				OR: [{ userId, scope: "PERSONAL" }, { scope: "TEAM" }],
				...(selectedLink
					? { links: { array_contains: [{ stepId: selectedLink.stepId }] } }
					: input?.unlinked
						? { links: { equals: [] } }
						: {}),
				...(input?.kind ? { kind: input.kind } : {}),
				...(input?.scope ? { scope: input.scope } : {}),
				...(input?.search
					? {
							AND: [
								{
									OR: [
										{
											title: {
												contains: input.search,
												mode: "insensitive" as const,
											},
										},
										{
											body: {
												contains: input.search,
												mode: "insensitive" as const,
											},
										},
									],
								},
							],
						}
					: {}),
			},
			select,
			orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
			take: 501,
			skip: (input?.page ?? 0) * 500,
		});
		return {
			canManageTeam: admin,
			truncated: rows.length > 500,
			rows: rows.slice(0, 500).map(
				(row): SalesGuideEntry => ({
					...row,
					links: displayGuideLinks(row, configuration.flows),
					kind: row.kind as SalesGuideEntry["kind"],
					updatedAt: row.updatedAt.toISOString(),
					canEdit: row.scope === "TEAM" ? admin : row.userId === userId,
				}),
			),
		};
	}
	async save(raw: z.infer<typeof guideSaveInput>, userId: string) {
		const input = guideSaveInput.parse(raw);
		const document = input.document ? readMailDocument(input.document) : null;
		if (document && mailDocumentAssetIds(document).length)
			throw new BadRequestException(
				"请将图片作为文档上传，话术中不支持内嵌文件。",
			);
		if (document) input.body = mailDocumentText(document);
		if (input.body.length > 20000)
			throw new BadRequestException("内容超过长度限制。");
		const admin = isWorkspaceAdmin(await this.role(userId));
		if (input.scope === "TEAM" && !admin)
			throw new ForbiddenException("仅管理员可维护公司指南。");
		const old = input.id
			? await this.db.salesGuideItem.findFirst({
					where: { id: input.id, deletedAt: null },
				})
			: null;
		if (
			input.id &&
			(!old || (old.scope === "TEAM" ? !admin : old.userId !== userId))
		)
			throw new NotFoundException();
		if (old && old.version !== input.expectedVersion)
			throw new ConflictException("内容已更新，请刷新后再编辑。");
		if (old && old.kind !== input.kind)
			throw new BadRequestException("不能更改内容类型。");
		let file:
			| { filename: string; content: Uint8Array<ArrayBuffer>; size: number }
			| undefined;
		if (input.file) {
			if (
				input.kind !== "document" ||
				!/\.(pdf|txt|docx|xlsx|png|jpg|jpeg)$/i.test(input.file.filename) ||
				/[\\/\r\n]/.test(input.file.filename) ||
				input.file.filename.includes("\0")
			)
				throw new BadRequestException(
					"仅支持 PDF、TXT、DOCX、XLSX 和图片文档。",
				);
			const content = Buffer.from(input.file.contentBase64, "base64");
			if (
				!content.length ||
				content.length > 2 * 1024 * 1024 ||
				content.toString("base64") !== input.file.contentBase64
			)
				throw new BadRequestException("文件不完整或超过 2 MB。");
			file = {
				filename: input.file.filename,
				content: new Uint8Array(content),
				size: content.length,
			};
		}
		if (!input.body && !file && !old?.content)
			throw new BadRequestException("请填写内容或上传文档。");
		return this.db.$transaction(async (tx) => {
			const configuration = await lockGuideConfig(tx);
			const links = resolveGuideLinks(
				input.links ?? [{ stage: input.stage, step: input.step }],
				configuration.flows,
			);
			const data = {
				kind: input.kind,
				stage: links[0]?.stage ?? "",
				step: links[0]?.step ?? "",
				links,
				title: input.title,
				body: input.body,
				document: document
					? JSON.parse(JSON.stringify(document))
					: Prisma.DbNull,
				scope: input.scope,
				...(file ?? {}),
			};
			if (old) {
				const changed = await tx.salesGuideItem.updateMany({
					where: {
						id: old.id,
						version: input.expectedVersion,
						deletedAt: null,
					},
					data: { ...data, version: { increment: 1 } },
				});
				if (!changed.count)
					throw new ConflictException("内容已更新，请刷新后再编辑。");
				return { id: old.id };
			}
			const row = await tx.salesGuideItem.create({
				data: { ...data, userId },
			});
			return { id: row.id };
		});
	}

	async importTemplate(userId: string) {
		await this.role(userId);
		const content = await guideImportTemplate();
		return {
			filename: "销售话术导入模版.xlsx",
			mimeType:
				"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
			size: content.length,
			content,
		};
	}
	async inspectImport(input: z.infer<typeof guideImportInput>, userId: string) {
		const result = await inspectGuideImport(
			input,
			isWorkspaceAdmin(await this.role(userId)),
			(await readGuideConfig(this.db)).flows,
		);
		return {
			...result,
			rows: result.rows.map(({ body, document, ...row }) => row),
		};
	}
	async importHistory(userId: string) {
		await this.role(userId);
		const rows = await this.db.salesGuideImport.findMany({
			where: { userId },
			orderBy: { createdAt: "desc" },
			take: 100,
			include: { user: { select: { name: true } } },
		});
		return rows.map((row) => ({
			id: row.id,
			filename: row.filename,
			total: row.total,
			succeeded: row.succeeded,
			failed: row.failed,
			user: row.user,
			result: z
				.array(
					z.object({
						row: z.number(),
						title: z.string(),
						error: z.string().nullable(),
						warnings: z.array(z.string()),
					}),
				)
				.parse(row.result),
			createdAt: row.createdAt.toISOString(),
		}));
	}
	async startImport(
		raw: z.infer<typeof guideImportStartInput>,
		userId: string,
	) {
		const input = guideImportStartInput.parse(raw);
		const admin = isWorkspaceAdmin(await this.role(userId));
		const fingerprint = createHash("sha256")
			.update(input.filename)
			.update(input.contentBase64)
			.digest("hex");
		const existing = await this.db.salesGuideImport.findUnique({
			where: { userId_requestId: { userId, requestId: input.requestId } },
		});
		if (existing) {
			if (existing.fingerprint !== fingerprint)
				throw new ConflictException("导入请求已用于其他文件，请重新上传。");
			return {
				id: existing.id,
				succeeded: existing.succeeded,
				failed: existing.failed,
			};
		}
		const parsed = await inspectGuideImport(
			input,
			admin,
			(await readGuideConfig(this.db)).flows,
		);
		await this.role(userId);
		try {
			return await this.db.$transaction(
				async (tx) => {
					const configuration = await lockGuideConfig(tx);
					for (const row of parsed.rows)
						if (!row.error)
							row.links = resolveGuideLinks(row.links, configuration.flows);
					const result = parsed.rows.map(({ row, title, error, warnings }) => ({
						row,
						title,
						error,
						warnings,
					}));
					const history = await tx.salesGuideImport.create({
						data: {
							userId,
							requestId: input.requestId,
							fingerprint,
							filename: input.filename,
							total: parsed.total,
							succeeded: parsed.valid,
							failed: parsed.invalid,
							result,
						},
					});
					await tx.salesGuideItem.createMany({
						data: parsed.rows
							.filter((row) => !row.error)
							.map((row) => ({
								userId,
								kind: "script",
								title: row.title,
								body: row.body,
								scope: row.scope,
								stage: row.links[0]?.stage ?? "",
								step: row.links[0]?.step ?? "",
								links: row.links,
								document: JSON.parse(JSON.stringify(row.document)),
							})),
					});
					return {
						id: history.id,
						succeeded: history.succeeded,
						failed: history.failed,
					};
				},
				{ timeout: 30000 },
			);
		} catch (cause) {
			if (
				cause instanceof Prisma.PrismaClientKnownRequestError &&
				cause.code === "P2002"
			) {
				const retry = await this.db.salesGuideImport.findUnique({
					where: { userId_requestId: { userId, requestId: input.requestId } },
				});
				if (retry?.fingerprint === fingerprint)
					return {
						id: retry.id,
						succeeded: retry.succeeded,
						failed: retry.failed,
					};
			}
			throw cause;
		}
	}
	async remove(input: z.infer<typeof guideRemoveInput>, userId: string) {
		const admin = isWorkspaceAdmin(await this.role(userId));
		const where: Prisma.SalesGuideItemWhereInput = {
			id: input.id,
			version: input.expectedVersion,
			deletedAt: null,
			OR: [
				{ userId, scope: "PERSONAL" },
				...(admin ? [{ scope: "TEAM" as const }] : []),
			],
		};
		const result = await this.db.salesGuideItem.updateMany({
			where,
			data: { deletedAt: new Date(), version: { increment: 1 } },
		});
		if (!result.count)
			throw new ConflictException("内容不存在、无权操作或版本已更新。");
		return { ok: true };
	}
	async download(id: string, userId: string) {
		await this.role(userId);
		const row = await this.db.salesGuideItem.findFirst({
			where: {
				id,
				kind: "document",
				deletedAt: null,
				OR: [{ userId, scope: "PERSONAL" }, { scope: "TEAM" }],
			},
		});
		if (!row) throw new NotFoundException();
		const content = row.content ?? Buffer.from(row.body, "utf8");
		return {
			filename: row.filename ?? `${row.title}.txt`,
			mimeType: row.filename ? "application/octet-stream" : "text/plain",
			size: content.length,
			content,
		};
	}
}
