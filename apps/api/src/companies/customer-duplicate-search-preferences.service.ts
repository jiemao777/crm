import { type Db, Prisma } from "@crm/db";
import { ConflictException, Injectable } from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { InjectDatabase } from "../database/database.constants";
import {
	customerDuplicateSearchColumns,
	customerDuplicateSearchPreference,
	customerDuplicateSearchPreferenceInput,
	normalizeCustomerDuplicateSearchPreference,
} from "./customer-duplicate-search-preferences.contracts";

@Injectable()
export class CustomerDuplicateSearchPreferencesService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	private async authorize(db: Db, userId: string) {
		const access = new AccessService(db);
		await access.assert(userId, "company", "duplicate_search");
		await access.assert(userId, "company", "read");
	}

	async preferences(userId: string) {
		return this.db.$transaction(
			async (tx) => {
				await this.authorize(tx as Db, userId);
				const row = await tx.customerDuplicateSearchPreference.findUnique({
					where: { userId },
				});
				const settings = normalizeCustomerDuplicateSearchPreference(
					row
						? {
								columnOrder: row.columnOrder,
								visibleColumns: row.visibleColumns,
							}
						: {
								columnOrder: [...customerDuplicateSearchColumns],
								visibleColumns: [...customerDuplicateSearchColumns],
							},
				);
				return { ...settings, version: row?.version ?? null };
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}

	async save(
		userId: string,
		raw: z.infer<typeof customerDuplicateSearchPreferenceInput>,
	) {
		const input = customerDuplicateSearchPreferenceInput.parse(raw);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await this.authorize(tx as Db, userId);
					const current = await tx.customerDuplicateSearchPreference.findUnique(
						{ where: { userId } },
					);
					if ((current?.version ?? null) !== input.version)
						throw new ConflictException("查重列设置已变化，请重新读取");
					const settings = customerDuplicateSearchPreference.parse({
						columnOrder: input.columnOrder,
						visibleColumns: input.visibleColumns,
					});
					const data = {
						columnOrder: settings.columnOrder,
						visibleColumns: settings.visibleColumns,
					};
					if (
						current &&
						JSON.stringify(data) ===
							JSON.stringify({
								columnOrder: current.columnOrder,
								visibleColumns: current.visibleColumns,
							})
					)
						return { ...data, version: current.version };
					const saved = current
						? await tx.customerDuplicateSearchPreference.update({
								where: { userId },
								data: { ...data, version: { increment: 1 } },
							})
						: await tx.customerDuplicateSearchPreference.create({
								data: { userId, ...data },
							});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							targetId: userId,
							action: "customer_duplicate_search.preferences_saved",
							before: current
								? {
										columnOrder: current.columnOrder,
										visibleColumns: current.visibleColumns,
										version: current.version,
									}
								: Prisma.JsonNull,
							after: { ...data, version: saved.version },
						},
					});
					return { ...data, version: saved.version };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2002", "P2034"].includes(error.code)
			)
				throw new ConflictException("查重列设置已变化，请重新读取");
			throw error;
		}
	}
}
