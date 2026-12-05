import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { readCustomerDuplicatePolicy } from "@crm/db/customer-duplicate-check";
import {
	type CustomerDuplicatePolicy,
	customerDuplicatePolicy,
} from "@crm/db/customer-duplicate-policy";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import {
	ConflictException,
	ForbiddenException,
	Injectable,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";

@Injectable()
export class CustomerDuplicateSettingsService {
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
							throw new ForbiddenException("没有访问判重设置的权限");
					}
					return operation(tx);
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (error instanceof Prisma.PrismaClientKnownRequestError) {
				if (
					["P2002", "P2025"].includes(error.code) ||
					isTransactionWriteConflict(error)
				)
					throw new ConflictException("判重设置已变化，请重新加载");
			}
			throw error;
		}
	}

	read(userId: string) {
		return this.run(userId, false, async (tx) => {
			const result: CustomerDuplicatePolicy[] = [];
			for (const scenario of ["CUSTOMER", "LEAD"] as const)
				result.push(await readCustomerDuplicatePolicy(tx, scenario));
			return result;
		});
	}

	save(userId: string, raw: z.input<typeof customerDuplicatePolicy>) {
		const input = customerDuplicatePolicy.parse(raw);
		return this.run(userId, true, async (tx) => {
			await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`customer-duplicate-policy:${input.scenario}`}))`;
			const before = await readCustomerDuplicatePolicy(tx, input.scenario);
			if (input.version !== before.version)
				throw new ConflictException("判重设置已变化，请重新加载");
			if (
				before.version > 0 &&
				before.emailMode === input.emailMode &&
				JSON.stringify(before.rules) === JSON.stringify(input.rules)
			)
				return before;
			const version = before.version + 1;
			if (before.version === 0)
				await tx.customerDuplicateSettings.create({
					data: {
						scenario: input.scenario,
						rules: input.rules,
						emailMode: input.emailMode,
						version,
						updatedById: userId,
					},
				});
			else {
				const updated = await tx.customerDuplicateSettings.updateMany({
					where: { scenario: input.scenario, version: before.version },
					data: {
						rules: input.rules,
						emailMode: input.emailMode,
						version,
						updatedById: userId,
					},
				});
				if (updated.count !== 1)
					throw new ConflictException("判重设置已变化，请重新加载");
			}
			const after = customerDuplicatePolicy.parse({ ...input, version });
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "customer_duplicate.save",
					targetId: input.scenario,
					before: {
						rules: before.rules,
						emailMode: before.emailMode,
						version: before.version,
					},
					after: {
						rules: after.rules,
						emailMode: after.emailMode,
						version: after.version,
					},
				},
			});
			return after;
		});
	}
}
