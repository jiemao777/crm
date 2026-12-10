import { randomUUID } from "node:crypto";
import { auth, WORKSPACE_ID } from "@crm/auth";
import { type Db, Prisma } from "@crm/db";
import { lockAssignmentRoles } from "@crm/db/access-role-lifecycle";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	Logger,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { requireWorkspaceAdmin } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import type {
	accessCreateAccountInput,
	accessResetPasswordInput,
} from "./access.contracts";
import { accessRenameAccountInput } from "./access.contracts";
import { checkApprovalHandoff } from "./account-approval-handoff";

const TRANSFER_BATCH = 200;

async function hashPassword(password: string) {
	return (await auth.$context).password.hash(password);
}

@Injectable()
export class AccessAccountsService {
	private readonly logger = new Logger(AccessAccountsService.name);

	constructor(@InjectDatabase() private readonly db: Db) {}

	async create(
		actorId: string,
		input: z.infer<typeof accessCreateAccountInput>,
	) {
		await requireWorkspaceAdmin(this.db, actorId);
		const email = input.email.trim().toLowerCase();
		const name = input.name.trim();
		const password = await hashPassword(input.password);
		const userId = await this.db.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
			await requireWorkspaceAdmin(tx as Db, actorId);
			const policy = await tx.accessPolicy.findUnique({
				where: { id: WORKSPACE_ID },
				select: { id: true },
			});
			if (policy && !input.roleIds.length)
				throw new BadRequestException("请至少选择一个角色");
			if (
				(await lockAssignmentRoles(tx, input.roleIds)).filter(
					(role) => !role.hidden,
				).length !== new Set(input.roleIds).size ||
				(await tx.accessTeam.count({
					where: { id: { in: input.teamIds } },
				})) !== new Set(input.teamIds).size
			)
				throw new BadRequestException("角色已隐藏，或角色、团队不存在");
			if (
				await tx.user.findFirst({
					where: { email: { equals: email, mode: "insensitive" } },
					select: { id: true },
				})
			)
				throw new ConflictException("该邮箱已有账号");
			const id = randomUUID();
			const now = new Date();
			await tx.user.create({
				data: { id, name, email, emailVerified: true },
			});
			await tx.account.create({
				data: {
					id: randomUUID(),
					accountId: id,
					providerId: "credential",
					userId: id,
					password,
					updatedAt: now,
				},
			});
			await tx.member.create({
				data: {
					id: randomUUID(),
					organizationId: WORKSPACE_ID,
					userId: id,
					role: "member",
					createdAt: now,
				},
			});
			await tx.accessMember.create({
				data: { userId: id, roleIds: input.roleIds, teamIds: input.teamIds },
			});
			await tx.accessInvitation.updateMany({
				where: { email, acceptedAt: null },
				data: { acceptedAt: now },
			});
			await tx.accessPolicy.updateMany({
				where: { id: WORKSPACE_ID },
				data: { version: { increment: 1 } },
			});
			await tx.accessAudit.create({
				data: {
					actorId,
					action: "user.create",
					targetId: id,
					after: {
						email,
						name,
						roleIds: input.roleIds,
						teamIds: input.teamIds,
					},
				},
			});
			return id;
		});
		this.logger.log({ message: "Account created", actorId, userId });
		return { userId, email, name };
	}

	async rename(actorId: string, raw: z.infer<typeof accessRenameAccountInput>) {
		const { userId, name } = accessRenameAccountInput.parse(raw);
		return this.db.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
			await tx.$queryRaw`SELECT id FROM "member" WHERE "organizationId" = ${WORKSPACE_ID} AND "userId" = ANY(${[actorId, userId]}::text[]) ORDER BY id FOR UPDATE`;
			const role = await requireWorkspaceAdmin(tx, actorId);
			await tx.$queryRaw`SELECT u.id FROM "user" u JOIN "member" m ON m."userId" = u.id WHERE m."organizationId" = ${WORKSPACE_ID} AND u.id = ${userId} FOR UPDATE OF u`;
			const target = await tx.member.findFirst({
				where: { organizationId: WORKSPACE_ID, userId },
				select: { role: true, user: { select: { name: true } } },
			});
			if (!target) throw new NotFoundException("成员不存在");
			if (target.role !== "member" && role !== "owner")
				throw new ForbiddenException("只有所有者可以修改管理员或所有者的姓名");
			await tx.user.update({ where: { id: userId }, data: { name } });
			await tx.accessAudit.create({
				data: {
					actorId,
					action: "user.rename",
					targetId: userId,
					before: { name: target.user.name },
					after: { name },
				},
			});
			return { userId, name };
		});
	}

	async resetPassword(
		actorId: string,
		input: z.infer<typeof accessResetPasswordInput>,
	) {
		const role = await requireWorkspaceAdmin(this.db, actorId);
		if (actorId === input.userId)
			throw new ForbiddenException("请在“修改密码”中修改自己的密码");
		const password = await hashPassword(input.password);
		await this.db.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
			await requireWorkspaceAdmin(tx as Db, actorId);
			const target = await tx.member.findFirst({
				where: { organizationId: WORKSPACE_ID, userId: input.userId },
				select: { role: true },
			});
			if (!target) throw new NotFoundException("成员不存在");
			if (target.role !== "member" && role !== "owner")
				throw new ForbiddenException("只有所有者可以重置管理员或所有者的密码");
			const credential = await tx.account.findFirst({
				where: { userId: input.userId, providerId: "credential" },
				select: { id: true },
			});
			if (credential)
				await tx.account.update({
					where: { id: credential.id },
					data: { password, updatedAt: new Date() },
				});
			else
				await tx.account.create({
					data: {
						id: randomUUID(),
						accountId: input.userId,
						providerId: "credential",
						userId: input.userId,
						password,
						updatedAt: new Date(),
					},
				});
			await tx.session.deleteMany({ where: { userId: input.userId } });
			await tx.accessAudit.create({
				data: {
					actorId,
					action: "user.password",
					targetId: input.userId,
					after: { reset: true },
				},
			});
		});
		this.logger.log({
			message: "Account password reset",
			actorId,
			userId: input.userId,
		});
		return { userId: input.userId };
	}

	async ownedCustomers(actorId: string, userId: string) {
		await requireWorkspaceAdmin(this.db, actorId);
		const where = {
			ownerId: userId,
			poolState: "PRIVATE" as const,
			recycleEntry: { is: null },
		};
		const [total, companies] = await Promise.all([
			this.db.company.count({ where }),
			this.db.company.findMany({
				where,
				orderBy: { id: "asc" },
				take: TRANSFER_BATCH,
				select: { id: true },
			}),
		]);
		return { total, companyIds: companies.map((company) => company.id) };
	}

	async remove(actorId: string, userId: string) {
		await requireWorkspaceAdmin(this.db, actorId);
		if (actorId === userId) throw new ForbiddenException("不能删除自己的账号");
		return this.db.$transaction(
			async (tx) => {
				await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
				await tx.$queryRaw`SELECT id FROM "member" WHERE "organizationId" = ${WORKSPACE_ID} ORDER BY id FOR UPDATE`;
				const role = await requireWorkspaceAdmin(tx as Db, actorId);
				const target = await tx.member.findFirst({
					where: { organizationId: WORKSPACE_ID, userId },
					select: { id: true, role: true, user: { select: { email: true } } },
				});
				if (!target) throw new NotFoundException("成员不存在");
				if (target.role !== "member" && role !== "owner")
					throw new ForbiddenException("只有所有者可以删除管理员或所有者");
				if (
					await tx.member.count({
						where: { userId, organizationId: { not: WORKSPACE_ID } },
					})
				)
					throw new ConflictException("账号仍属于其他工作区，不能删除登录身份");
				if (
					await tx.company.count({
						where: {
							ownerId: userId,
							poolState: "PRIVATE",
							recycleEntry: { is: null },
						},
					})
				)
					throw new ConflictException("请先移交该成员名下的私海客户");
				await checkApprovalHandoff(tx, userId);
				await tx.approverRestriction.deleteMany({
					where: { approverId: userId },
				});
				await tx.$executeRaw`UPDATE "approverRestriction" SET "submitterIds"=array_remove("submitterIds", ${userId}), version=version+1, "updatedAt"=now() WHERE ${userId}=ANY("submitterIds")`;
				await tx.partnerReviewPolicy.updateMany({
					where: { reviewerId: userId },
					data: { reviewerId: null },
				});
				const now = new Date();
				await tx.user.update({
					where: { id: userId },
					data: {
						disabledAt: now,
						email: `removed-${userId}@accounts.invalid`,
						emailVerified: false,
					},
				});
				await tx.session.deleteMany({ where: { userId } });
				await tx.account.deleteMany({ where: { userId } });
				await tx.member.delete({ where: { id: target.id } });
				await tx.accessMember.deleteMany({ where: { userId } });
				await tx.accessMailboxGrant.deleteMany({
					where: { recipientId: userId },
				});
				await tx.accessRecordShare.deleteMany({ where: { userId } });
				await tx.accessInvitation.updateMany({
					where: { email: target.user.email, acceptedAt: null },
					data: { acceptedAt: now },
				});
				await tx.agentTask.updateMany({
					where: { userId, finishedAt: null },
					data: { finishedAt: now, outcome: "Cancelled: account removed." },
				});
				await tx.accessPolicy.updateMany({
					where: { id: WORKSPACE_ID },
					data: { version: { increment: 1 } },
				});
				await tx.accessAudit.create({
					data: {
						actorId,
						action: "user.delete",
						targetId: userId,
						before: { email: target.user.email, role: target.role },
						after: { loginRemoved: true, historyRetained: true },
					},
				});
				return { userId, removed: true };
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}
}
