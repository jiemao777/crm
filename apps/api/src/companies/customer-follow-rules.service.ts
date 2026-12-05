import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import {
	CUSTOMER_CONTACT_EVENTS,
	CUSTOMER_FOLLOW_UP_EVENTS,
} from "@crm/db/customer-follow-rules";
import {
	ConflictException,
	ForbiddenException,
	Injectable,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { customerFollowRulesSaveInput } from "./customer-follow-rules.contracts";

@Injectable()
export class CustomerFollowRulesService {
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
							throw new ForbiddenException("没有访问客户跟进规则配置的权限");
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
				throw new ConflictException("客户跟进规则已变更，请重新加载");
			throw error;
		}
	}
	read(userId: string) {
		return this.run(userId, false, async (tx) => {
			const rows = await tx.customerFollowRuleSettings.findMany();
			return {
				contact: rows.find((row) => row.section === "CONTACT") ?? null,
				followUp: rows.find((row) => row.section === "FOLLOW_UP") ?? null,
			};
		});
	}
	save(userId: string, raw: z.input<typeof customerFollowRulesSaveInput>) {
		const input = customerFollowRulesSaveInput.parse(raw);
		const order: readonly string[] =
			input.section === "CONTACT"
				? CUSTOMER_CONTACT_EVENTS
				: CUSTOMER_FOLLOW_UP_EVENTS;
		const events = order.filter((event) =>
			(input.events as readonly string[]).includes(event),
		);
		return this.run(userId, true, async (tx) => {
			const before = await tx.customerFollowRuleSettings.findUnique({
				where: { section: input.section },
			});
			if (before ? before.version !== input.version : input.version !== 1)
				throw new ConflictException("客户跟进规则已变更，请重新加载");
			if (before) {
				const changed = await tx.customerFollowRuleSettings.updateMany({
					where: { section: input.section, version: input.version },
					data: { events, version: { increment: 1 }, updatedById: userId },
				});
				if (changed.count !== 1)
					throw new ConflictException("客户跟进规则已变更，请重新加载");
			} else
				await tx.customerFollowRuleSettings.create({
					data: { section: input.section, events, updatedById: userId },
				});
			const after = await tx.customerFollowRuleSettings.findUniqueOrThrow({
				where: { section: input.section },
			});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "customer_follow_rules.save",
					targetId: input.section,
					before: before
						? { events: before.events, version: before.version }
						: Prisma.DbNull,
					after: { events: after.events, version: after.version },
				},
			});
			return after;
		});
	}
}
