import { type Db, Prisma } from "@crm/db";
import {
	ConflictException,
	ForbiddenException,
	Injectable,
} from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";

export const customerResourceRevokeInput = z
	.object({
		shareId: z.string().min(1).max(100),
		companyId: z.string().min(1).max(100),
		recipientId: z.string().min(1).max(100),
		kind: z.enum(["ORDERS", "MAIL", "CALENDAR"]),
		version: z.number().int().positive(),
	})
	.strict();

export const customerResourceShareListInput = z
	.object({ companyId: z.string().min(1).max(100) })
	.strict();

@Injectable()
export class CustomerResourceSharingService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async list(
		userId: string,
		raw: z.input<typeof customerResourceShareListInput>,
	) {
		const input = customerResourceShareListInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const role = await requireWorkspaceRole(tx as Db, userId);
				const access = new AccessService(tx as Db);
				const permission = await access.assert(userId, "company", "share");
				if (!permission.enabled && role !== "owner" && role !== "admin")
					throw new ForbiddenException("需要配置客户共享权限");
				await access.assert(userId, "company", "read");
				const company = await tx.company.findFirst({
					where: {
						id: input.companyId,
						poolState: "PRIVATE",
						AND: [
							await access.scope(userId, "company", "read"),
							await access.scope(userId, "company", "share"),
						],
					},
					select: { id: true },
				});
				if (!company) throw new ForbiddenException("没有该客户的共享管理权限");
				return tx.customerResourceShare.findMany({
					where: { companyId: input.companyId },
					orderBy: [{ recipientId: "asc" }, { kind: "asc" }],
					select: {
						id: true,
						companyId: true,
						recipientId: true,
						kind: true,
						version: true,
						recipient: { select: { name: true, disabledAt: true } },
						updatedAt: true,
					},
				});
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	async revoke(
		userId: string,
		raw: z.input<typeof customerResourceRevokeInput>,
	) {
		const input = customerResourceRevokeInput.parse(raw);
		try {
			return await this.db.$transaction(
				async (tx) => {
					const role = await requireWorkspaceRole(tx as Db, userId);
					const access = new AccessService(tx as Db);
					const permission = await access.assert(userId, "company", "share");
					if (!permission.enabled && role !== "owner" && role !== "admin")
						throw new ForbiddenException("需要配置客户共享权限");
					await access.assert(userId, "company", "read");
					const company = await tx.company.findFirst({
						where: {
							id: input.companyId,
							poolState: "PRIVATE",
							AND: [
								await access.scope(userId, "company", "read"),
								await access.scope(userId, "company", "share"),
							],
						},
						select: { id: true },
					});
					if (!company)
						throw new ForbiddenException("没有该客户的共享管理权限");
					const share = await tx.customerResourceShare.findUnique({
						where: {
							companyId_recipientId_kind: {
								companyId: input.companyId,
								recipientId: input.recipientId,
								kind: input.kind,
							},
						},
					});
					if (
						!share ||
						share.id !== input.shareId ||
						share.version !== input.version
					)
						throw new ConflictException("共享授权已变化，请重新加载");
					const deleted = await tx.customerResourceShare.deleteMany({
						where: { id: share.id, version: input.version },
					});
					if (deleted.count !== 1)
						throw new ConflictException("共享授权已变化，请重新加载");
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "customer.resource_share.revoke",
							targetId: share.id,
							before: {
								companyId: share.companyId,
								recipientId: share.recipientId,
								kind: share.kind,
								version: share.version,
							},
						},
					});
					return { revoked: true as const };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2025", "P2034"].includes(error.code)
			)
				throw new ConflictException("共享授权已变化，请重新加载");
			throw error;
		}
	}
}
