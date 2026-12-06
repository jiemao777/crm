import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import {
	customerCapacityUsage,
	lockCustomerCapacityOwners,
} from "@crm/db/customer-capacity";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	ConflictException,
	ForbiddenException,
	Injectable,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	customerCapacityLimitSaveInput,
	customerCapacityListInput,
	customerCapacitySettingsSaveInput,
} from "./customer-capacity.contracts";

@Injectable()
export class CustomerCapacityService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	private async run<T>(
		userId: string,
		manage: boolean,
		operation: (tx: Prisma.TransactionClient) => Promise<T>,
	) {
		try {
			return await this.db.$transaction(
				async (tx) => {
					const role = await requireWorkspaceRole(tx as Db, userId);
					const permission = await new AccessService(tx as Db).effective(
						userId,
					);
					if (
						permission.enabled
							? !grantScopes(
									permission.grants,
									"settings",
									manage ? "manage_customer" : "read",
								).includes("all")
							: role !== "owner" && role !== "admin"
					)
						throw new ForbiddenException("没有读取或管理客户上限的权限");
					return operation(tx);
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2002", "P2025", "P2034"].includes(error.code)
			)
				throw new ConflictException("客户上限配置已更新，请刷新后重试");
			throw error;
		}
	}

	settings(userId: string) {
		return this.run(userId, false, async (tx) => {
			const settings = await tx.customerCapacitySettings.findUnique({
				where: { id: WORKSPACE_ID },
			});
			if (!settings) return null;
			const fallbackMember = settings.fallbackUserId
				? await tx.user.findFirst({
						where: {
							id: settings.fallbackUserId,
							disabledAt: null,
							members: { some: { organizationId: WORKSPACE_ID } },
						},
						select: { id: true, name: true },
					})
				: null;
			return { ...settings, fallbackMember };
		});
	}

	saveSettings(
		userId: string,
		raw: z.infer<typeof customerCapacitySettingsSaveInput>,
	) {
		const input = customerCapacitySettingsSaveInput.parse(raw);
		return this.run(userId, true, async (tx) => {
			if (input.fallbackUserId)
				await requireWorkspaceRole(tx as Db, input.fallbackUserId);
			const before = await tx.customerCapacitySettings.findUnique({
				where: { id: WORKSPACE_ID },
			});
			if ((before?.version ?? null) !== input.version)
				throw new ConflictException("客户上限配置已更新，请刷新后重试");
			const data = {
				overflow: input.overflow,
				fallbackUserId: input.fallbackUserId,
			};
			const after = before
				? await tx.customerCapacitySettings.update({
						where: { id: WORKSPACE_ID, version: before.version },
						data: { ...data, version: { increment: 1 } },
					})
				: await tx.customerCapacitySettings.create({
						data: { id: WORKSPACE_ID, ...data },
					});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "customer.capacity.settings.save",
					targetId: WORKSPACE_ID,
					before: before
						? {
								overflow: before.overflow,
								fallbackUserId: before.fallbackUserId,
								version: before.version,
							}
						: Prisma.JsonNull,
					after: { ...data, version: after.version },
				},
			});
			return after;
		});
	}

	list(userId: string, raw: z.infer<typeof customerCapacityListInput>) {
		const input = customerCapacityListInput.parse(raw);
		return this.run(userId, false, async (tx) => {
			const where: Prisma.MemberWhereInput = {
				organizationId: WORKSPACE_ID,
				user: {
					is: {
						disabledAt: null,
						...(input.q
							? { name: { contains: input.q, mode: "insensitive" } }
							: {}),
					},
				},
			};
			const members = await tx.member.findMany({
				where,
				orderBy: { userId: "asc" },
				skip: (input.page - 1) * input.pageSize,
				take: input.pageSize,
				select: {
					user: {
						select: {
							id: true,
							name: true,
							customerCapacityLimit: {
								select: { quantity: true, version: true },
							},
						},
					},
				},
			});
			const counts = await customerCapacityUsage(
				tx,
				members.map((member) => member.user.id),
			);
			const usage = new Map(
				counts.map((row) => [row.ownerId, row.count.toString()]),
			);
			const assignments = await tx.accessMember.findMany({
				where: { userId: { in: members.map((member) => member.user.id) } },
				select: { userId: true, teamIds: true },
			});
			const teamIds = [
				...new Set(assignments.flatMap((member) => member.teamIds)),
			];
			const teams = teamIds.length
				? await tx.accessTeam.findMany({
						where: { id: { in: teamIds } },
						select: { id: true, name: true },
					})
				: [];
			const teamNames = new Map(teams.map((team) => [team.id, team.name]));
			return {
				rows: members.map(({ user }) => ({
					userId: user.id,
					name: user.name,
					used: usage.get(user.id) ?? "0",
					departments: (
						assignments.find((member) => member.userId === user.id)?.teamIds ??
						[]
					)
						.map((id) => teamNames.get(id))
						.filter((name) => name !== undefined),
					quantity: user.customerCapacityLimit?.quantity ?? null,
					version: user.customerCapacityLimit?.version ?? null,
				})),
				total: await tx.member.count({ where }),
			};
		});
	}

	saveLimits(
		userId: string,
		raw: z.infer<typeof customerCapacityLimitSaveInput>,
	) {
		const input = customerCapacityLimitSaveInput.parse(raw);
		return this.run(userId, true, async (tx) => {
			await lockCustomerCapacityOwners(
				tx,
				input.members.map((member) => member.userId),
			);
			const result: {
				userId: string;
				quantity: number | null;
				version: number;
			}[] = [];
			for (const member of input.members) {
				await requireWorkspaceRole(tx as Db, member.userId);
				const before = await tx.customerCapacityLimit.findUnique({
					where: { userId: member.userId },
				});
				if ((before?.version ?? null) !== member.version)
					throw new ConflictException("成员客户上限已更新，请刷新后重试");
				const after = before
					? await tx.customerCapacityLimit.update({
							where: { userId: member.userId, version: before.version },
							data: { quantity: input.quantity, version: { increment: 1 } },
						})
					: await tx.customerCapacityLimit.create({
							data: { userId: member.userId, quantity: input.quantity },
						});
				await tx.accessAudit.create({
					data: {
						actorId: userId,
						action: "customer.capacity.limit.save",
						targetId: member.userId,
						before: before
							? { quantity: before.quantity, version: before.version }
							: Prisma.JsonNull,
						after: { quantity: after.quantity, version: after.version },
					},
				});
				result.push({
					userId: member.userId,
					quantity: after.quantity,
					version: after.version,
				});
			}
			return { members: result };
		});
	}
}
