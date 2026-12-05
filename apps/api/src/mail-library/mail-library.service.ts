import { isWorkspaceAdmin } from "@crm/auth";
import { type Db, Prisma } from "@crm/db";
import {
	applyMailPlaceholders,
	type MailDocument,
	mailDocumentAssetIds,
	mailPlaceholderNames,
	readMailDocument,
	remapMailAssets,
	renderMailDocument,
} from "@crm/db/mail-content";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { assertInlineImage, decodeMailAsset } from "../mail/mail-inline-image";
import type {
	LibraryAssetInput,
	SignatureSaveInput,
	TemplatePreviewInput,
	TemplateSaveInput,
} from "./mail-library.contracts";

type Client = Prisma.TransactionClient;
type Scope = "PERSONAL" | "TEAM";
const MAX_LIBRARY_ASSET_BYTES = 2 * 1024 * 1024;
const MAX_LIBRARY_BYTES = 20 * 1024 * 1024;

@Injectable()
export class MailLibraryService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async settings(userId: string) {
		const role = await requireWorkspaceRole(this.db, userId);
		const signature = await this.db.mailSignature.findUnique({
			where: { userId },
		});
		return {
			canManageTeam: isWorkspaceAdmin(role),
			signature: signature ? presentSignature(signature) : null,
		};
	}
	async list(input: { cursor?: string; scope?: Scope }, userId: string) {
		await requireWorkspaceRole(this.db, userId);
		const rows = await this.db.mailTemplate.findMany({
			where: {
				OR: [{ userId, scope: "PERSONAL" }, { scope: "TEAM" }],
				...(input.scope ? { scope: input.scope } : {}),
			},
			select: {
				id: true,
				scope: true,
				userId: true,
				name: true,
				subject: true,
				version: true,
				updatedAt: true,
			},
			orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
			take: 51,
			...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
		});
		return {
			rows: rows
				.slice(0, 50)
				.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() })),
			nextCursor: rows.length > 50 ? rows[49]?.id : undefined,
		};
	}
	async images(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		return this.db.mailLibraryAsset.findMany({
			where: { userId },
			select: { id: true, filename: true, scope: true },
			orderBy: { createdAt: "desc" },
			take: 100,
		});
	}
	async template(id: string, userId: string) {
		const selected = await this.templateForUse(id, userId);
		const document: unknown = selected.document;
		return {
			id: selected.row.id,
			scope: selected.row.scope,
			name: selected.row.name,
			subject: selected.row.subject,
			version: selected.row.version,
			document,
			placeholders: mailPlaceholderNames(
				selected.document,
				selected.row.subject,
			),
		};
	}
	async signatureForUse(userId: string, client: Client = this.db) {
		await requireWorkspaceRole(client, userId);
		const row = await client.mailSignature.findUnique({ where: { userId } });
		if (!row) return null;
		const document = documentOf(row.document);
		const assets = await this.assetsFor(document, userId, client);
		return { row, document, assets };
	}
	async templateForUse(id: string, userId: string, client: Client = this.db) {
		await requireWorkspaceRole(client, userId);
		const row = await client.mailTemplate.findUnique({ where: { id } });
		if (!row || (row.scope === "PERSONAL" && row.userId !== userId))
			throw new NotFoundException("Template not found.");
		const document = documentOf(row.document);
		const assets = await this.assetsFor(document, userId, client);
		return { row, document, assets };
	}
	async preview(input: TemplatePreviewInput, userId: string) {
		const template = await this.templateForUse(input.id, userId);
		const sender = await this.db.user.findUniqueOrThrow({
			where: { id: userId },
			select: { name: true },
		});
		try {
			const filled = applyMailPlaceholders(
				template.document,
				template.row.subject,
				{ ...input.values, senderName: sender.name },
			);
			const rendered = renderMailDocument(
				filled.document,
				template.assets.map((asset) => ({
					id: asset.id,
					cid: `${asset.id}@crm.local`,
					mimeType: asset.mimeType,
				})),
			);
			const document: unknown = rendered.document;
			return {
				subject: filled.subject,
				document,
				text: rendered.text,
				html: rendered.html,
				templateVersion: template.row.version,
			};
		} catch (error) {
			throw contentError(error);
		}
	}
	async saveSignature(input: SignatureSaveInput, userId: string) {
		return this.db.$transaction(async (tx) => {
			await this.lockOwner(tx, userId);
			const existing = await tx.mailSignature.findUnique({ where: { userId } });
			if (
				existing
					? input.expectedVersion !== existing.version
					: input.expectedVersion != null
			)
				throw new ConflictException(
					"The signature changed. Reopen it before saving.",
				);
			const document = documentOf(input.document);
			const assets = await this.assetsFor(document, userId, tx);
			if (mailPlaceholderNames(document).some((name) => name !== "senderName"))
				throw new BadRequestException(
					"Signatures support only the senderName placeholder.",
				);
			validateLibraryDocument(document, assets);
			const row = existing
				? await tx.mailSignature.update({
						where: { id: existing.id },
						data: {
							document: jsonDocument(document),
							version: { increment: 1 },
						},
					})
				: await tx.mailSignature.create({
						data: { userId, document: jsonDocument(document) },
					});
			return presentSignature(row);
		});
	}
	async removeSignature(expectedVersion: number, userId: string) {
		await requireWorkspaceRole(this.db, userId);
		const result = await this.db.mailSignature.deleteMany({
			where: { userId, version: expectedVersion },
		});
		if (!result.count)
			throw new ConflictException(
				"The signature changed. Refresh before removing it.",
			);
		return { removed: true };
	}
	async saveTemplate(input: TemplateSaveInput, userId: string) {
		return this.db.$transaction(
			async (tx) => {
				const role = await this.lockOwner(tx, userId);
				const existing = input.id
					? await tx.mailTemplate.findUnique({ where: { id: input.id } })
					: null;
				if (
					input.id &&
					(!existing ||
						(existing.scope === "PERSONAL" && existing.userId !== userId))
				)
					throw new NotFoundException("Template not found.");
				const scope = input.scope ?? existing?.scope ?? "PERSONAL";
				if (
					(scope === "TEAM" || existing?.scope === "TEAM") &&
					!isWorkspaceAdmin(role)
				)
					throw new ForbiddenException(
						"Only an owner or admin can maintain team templates.",
					);
				if (scope === "TEAM" && !input.confirmTeamSharing)
					throw new BadRequestException(
						"Confirm that this template and its images will be readable by all workspace members.",
					);
				if (existing && input.expectedVersion !== existing.version)
					throw new ConflictException(
						"The template changed. Reopen it before saving.",
					);
				let document = documentOf(input.document);
				let assets = await this.assetsFor(document, userId, tx);
				validateLibraryDocument(document, assets, input.subject);
				if (scope === "TEAM") {
					const privateAssets = assets.filter(
						(asset) => asset.scope === "PERSONAL",
					);
					await this.assertQuota(
						tx,
						userId,
						privateAssets.reduce((sum, asset) => sum + asset.size, 0),
						privateAssets.length,
					);
					const mapping = new Map<string, string>();
					for (const asset of privateAssets) {
						const copied = await tx.mailLibraryAsset.create({
							data: {
								userId,
								scope: "TEAM",
								filename: asset.filename,
								mimeType: asset.mimeType,
								size: asset.size,
								content: asset.content,
							},
						});
						mapping.set(asset.id, copied.id);
					}
					document = remapMailAssets(document, mapping);
					assets = await this.assetsFor(document, userId, tx);
					validateLibraryDocument(document, assets, input.subject);
				}
				const data = {
					scope,
					name: input.name,
					subject: input.subject,
					document: jsonDocument(document),
				};
				if (existing) {
					const updated = await tx.mailTemplate.updateMany({
						where: { id: existing.id, version: existing.version },
						data: { ...data, version: { increment: 1 } },
					});
					if (!updated.count)
						throw new ConflictException(
							"The template changed. Reopen it before saving.",
						);
				}
				const row = existing
					? await tx.mailTemplate.findUniqueOrThrow({
							where: { id: existing.id },
						})
					: await tx.mailTemplate.create({ data: { userId, ...data } });
				return {
					id: row.id,
					name: row.name,
					scope: row.scope,
					version: row.version,
				};
			},
			{ timeout: 15000, maxWait: 10000 },
		);
	}
	async removeTemplate(id: string, expectedVersion: number, userId: string) {
		return this.db.$transaction(async (tx) => {
			const role = await this.lockOwner(tx, userId);
			const row = await tx.mailTemplate.findUnique({ where: { id } });
			if (!row || (row.scope === "PERSONAL" && row.userId !== userId))
				throw new NotFoundException("Template not found.");
			if (row.scope === "TEAM" && !isWorkspaceAdmin(role))
				throw new ForbiddenException(
					"Only an owner or admin can remove team templates.",
				);
			if (row.version !== expectedVersion)
				throw new ConflictException(
					"The template changed. Refresh before removing it.",
				);
			const removed = await tx.mailTemplate.deleteMany({
				where: { id, version: expectedVersion },
			});
			if (!removed.count)
				throw new ConflictException(
					"The template changed. Refresh before removing it.",
				);
			return { removed: true };
		});
	}
	async uploadAsset(input: LibraryAssetInput, userId: string) {
		const content = decodeMailAsset(input.contentBase64);
		if (content.byteLength > MAX_LIBRARY_ASSET_BYTES)
			throw new BadRequestException(
				"Signature and template images must be 2 MiB or smaller.",
			);
		assertInlineImage(content, input.mimeType);
		return this.db.$transaction(async (tx) => {
			const role = await this.lockOwner(tx, userId);
			const scope = input.scope ?? "PERSONAL";
			if (
				scope === "TEAM" &&
				(!isWorkspaceAdmin(role) || !input.confirmTeamSharing)
			)
				throw new ForbiddenException(
					"Team images require admin permission and explicit sharing confirmation.",
				);
			await this.assertQuota(tx, userId, content.byteLength, 1);
			return tx.mailLibraryAsset.create({
				data: {
					userId,
					scope,
					filename: input.filename,
					mimeType: input.mimeType,
					size: content.byteLength,
					content: new Uint8Array(content),
				},
				select: {
					id: true,
					filename: true,
					mimeType: true,
					size: true,
					scope: true,
				},
			});
		});
	}
	async asset(id: string, userId: string) {
		await requireWorkspaceRole(this.db, userId);
		const row = await this.db.mailLibraryAsset.findFirst({
			where: { id, OR: [{ userId }, { scope: "TEAM" }] },
			select: { filename: true, mimeType: true, size: true, content: true },
		});
		if (!row) throw new NotFoundException("Library image not found.");
		assertInlineImage(row.content, row.mimeType);
		return row;
	}
	async removeAsset(id: string, userId: string) {
		return this.db.$transaction(async (tx) => {
			const role = await this.lockOwner(tx, userId);
			const locked = await tx.$queryRaw<
				{ id: string }[]
			>`SELECT "id" FROM "mailLibraryAsset" WHERE "id" = ${id} FOR UPDATE`;
			const asset = locked.length
				? await tx.mailLibraryAsset.findUnique({ where: { id } })
				: null;
			if (!asset || (asset.scope === "PERSONAL" && asset.userId !== userId))
				throw new NotFoundException("Library image not found.");
			if (asset.scope === "TEAM" && !isWorkspaceAdmin(role))
				throw new ForbiddenException(
					"Only an owner or admin can remove team images.",
				);
			const used = await tx.$queryRaw<
				{ used: boolean }[]
			>`SELECT EXISTS (SELECT 1 FROM "mailSignature" WHERE jsonb_path_exists("document", '$.**.assetId ? (@ == $id)', jsonb_build_object('id', CAST(${id} AS TEXT))) UNION ALL SELECT 1 FROM "mailTemplate" WHERE jsonb_path_exists("document", '$.**.assetId ? (@ == $id)', jsonb_build_object('id', CAST(${id} AS TEXT)))) AS "used"`;
			if (used[0]?.used)
				throw new ConflictException(
					"This image is still used by a saved signature or template.",
				);
			await tx.mailLibraryAsset.delete({ where: { id } });
			return { removed: true };
		});
	}
	private async assetsFor(
		document: MailDocument,
		userId: string,
		client: Client,
	) {
		const ids = mailDocumentAssetIds(document);
		if (ids.length > 100)
			throw new BadRequestException(
				"Signatures and templates may reference at most 100 images.",
			);
		if (ids.length) {
			const locked = await client.$queryRaw<{ id: string }[]>(
				Prisma.sql`SELECT "id" FROM "mailLibraryAsset" WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR KEY SHARE`,
			);
			if (locked.length !== ids.length)
				throw new BadRequestException(
					"A template or signature image is unavailable.",
				);
		}
		const assets = ids.length
			? await client.mailLibraryAsset.findMany({
					where: { id: { in: ids }, OR: [{ userId }, { scope: "TEAM" }] },
				})
			: [];
		if (assets.length !== ids.length)
			throw new BadRequestException(
				"A template or signature image is unavailable or not readable.",
			);
		return assets;
	}
	private async lockOwner(client: Client, userId: string) {
		await client.$queryRaw`SELECT "id" FROM "user" WHERE "id" = ${userId} FOR UPDATE`;
		return requireWorkspaceRole(client, userId);
	}
	private async assertQuota(
		client: Client,
		userId: string,
		bytes: number,
		count: number,
	) {
		const total = await client.mailLibraryAsset.aggregate({
			where: { userId },
			_sum: { size: true },
			_count: { _all: true },
		});
		if (
			(total._sum.size ?? 0) + bytes > MAX_LIBRARY_BYTES ||
			total._count._all + count > 100
		)
			throw new BadRequestException(
				"Mail library image storage exceeds 20 MiB or 100 images. Remove unused images before uploading more.",
			);
	}
}
function documentOf(value: unknown) {
	try {
		return readMailDocument(value);
	} catch (error) {
		throw contentError(error);
	}
}
function jsonDocument(document: MailDocument) {
	return document as unknown as Prisma.InputJsonValue;
}
function contentError(error: unknown) {
	return new BadRequestException(
		error instanceof Error ? error.message : "Invalid mail library content.",
	);
}
function validateLibraryDocument(
	document: MailDocument,
	assets: { id: string; mimeType: string }[],
	subject = "",
) {
	try {
		mailPlaceholderNames(document, subject);
		renderMailDocument(
			document,
			assets.map((asset) => ({
				id: asset.id,
				cid: `${asset.id}@crm.local`,
				mimeType: asset.mimeType,
			})),
		);
	} catch (error) {
		throw contentError(error);
	}
}
function presentSignature(row: Prisma.MailSignatureGetPayload<object>) {
	const document: unknown = row.document;
	return { id: row.id, version: row.version, document };
}
