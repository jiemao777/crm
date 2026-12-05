import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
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
import { customerActivitySettingsSaveInput } from "./customer-activity-settings.contracts";

@Injectable()
export class CustomerActivitySettingsService {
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
					if (role !== "owner" && role !== "admin") {
						const permission = await new AccessService(tx as Db).effective(
							userId,
						);
						if (
							!permission.enabled ||
							!grantScopes(
								permission.grants,
								"settings",
								manage ? "manage_customer" : "read",
							).includes("all")
						)
							throw new ForbiddenException("没有访问客户动态设置的权限");
					}
					return operation(tx);
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2002", "P2025", "P2034"].includes(error.code)
			)
				throw new ConflictException("客户动态设置已变更，请重新加载");
			throw error;
		}
	}
	read(userId: string) {
		return this.run(userId, false, async (tx) => {
			const row = await tx.customerActivitySettings.findUnique({
				where: { id: WORKSPACE_ID },
			});
			return {
				nonFollowerMail: row?.nonFollowerMail ?? false,
				version: row?.version ?? 1,
			};
		});
	}
	save(userId: string, raw: z.input<typeof customerActivitySettingsSaveInput>) {
		const input = customerActivitySettingsSaveInput.parse(raw);
		return this.run(userId, true, async (tx) => {
			const before = await tx.customerActivitySettings.findUnique({
				where: { id: WORKSPACE_ID },
			});
			if (before ? before.version !== input.version : input.version !== 1)
				throw new ConflictException("客户动态设置已变更，请重新加载");
			if (before) {
				const changed = await tx.customerActivitySettings.updateMany({
					where: { id: WORKSPACE_ID, version: input.version },
					data: {
						nonFollowerMail: input.nonFollowerMail,
						version: { increment: 1 },
						updatedById: userId,
					},
				});
				if (changed.count !== 1)
					throw new ConflictException("客户动态设置已变更，请重新加载");
			} else
				await tx.customerActivitySettings.create({
					data: {
						id: WORKSPACE_ID,
						nonFollowerMail: input.nonFollowerMail,
						version: 2,
						updatedById: userId,
					},
				});
			const after = await tx.customerActivitySettings.findUniqueOrThrow({
				where: { id: WORKSPACE_ID },
			});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "customer_activity_settings.save",
					targetId: WORKSPACE_ID,
					before: before
						? {
								nonFollowerMail: before.nonFollowerMail,
								version: before.version,
							}
						: Prisma.DbNull,
					after: {
						nonFollowerMail: after.nonFollowerMail,
						version: after.version,
					},
				},
			});
			return { nonFollowerMail: after.nonFollowerMail, version: after.version };
		});
	}
}
