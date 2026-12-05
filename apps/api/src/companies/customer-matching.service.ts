import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import {
	ConflictException,
	ForbiddenException,
	Injectable,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { customerMatchingCatalog } from "./customer-matching.catalog";
import {
	customerMatchingSaveInput,
	customerMatchingSection,
} from "./customer-matching.contracts";

@Injectable()
export class CustomerMatchingService {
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
						const access = await new AccessService(tx as Db).effective(userId);
						if (
							!access.enabled ||
							!grantScopes(
								access.grants,
								"settings",
								manage ? "manage_duplicate" : "read",
							).includes("all")
						)
							throw new ForbiddenException("没有访问客户匹配度设置的权限");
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
				throw new ConflictException("匹配度设置已变化，请重新加载");
			throw error;
		}
	}
	read(userId: string) {
		return this.run(userId, false, async (tx) => {
			const rows = await tx.customerMatchingSettings.findMany();
			return customerMatchingSection.options.map(
				(section) =>
					rows.find((row) => row.section === section) ?? {
						section,
						values: [],
						version: 0,
					},
			);
		});
	}
	catalog(userId: string) {
		return this.run(userId, false, async () => customerMatchingCatalog());
	}
	save(userId: string, raw: z.input<typeof customerMatchingSaveInput>) {
		const input = customerMatchingSaveInput.parse(raw);
		const values = [...input.values].sort();
		return this.run(userId, true, async (tx) => {
			const before = await tx.customerMatchingSettings.findUnique({
				where: { section: input.section },
			});
			if ((before?.version ?? 0) !== input.version)
				throw new ConflictException("匹配度设置已变化，请重新加载");
			if (
				before &&
				JSON.stringify([...before.values].sort()) === JSON.stringify(values)
			)
				return before;
			if (before) {
				const changed = await tx.customerMatchingSettings.updateMany({
					where: { section: input.section, version: input.version },
					data: { values, version: { increment: 1 }, updatedById: userId },
				});
				if (changed.count !== 1)
					throw new ConflictException("匹配度设置已变化，请重新加载");
			} else
				await tx.customerMatchingSettings.create({
					data: { section: input.section, values, updatedById: userId },
				});
			const after = await tx.customerMatchingSettings.findUniqueOrThrow({
				where: { section: input.section },
			});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "customer_matching.save",
					targetId: input.section,
					before: before
						? { values: before.values, version: before.version }
						: Prisma.DbNull,
					after: { values: after.values, version: after.version },
				},
			});
			return after;
		});
	}
}
