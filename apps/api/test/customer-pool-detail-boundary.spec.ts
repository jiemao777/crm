import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { NotFoundException } from "@nestjs/common";
import { CompaniesService } from "../src/companies/companies.service";

test("ordinary detail and customer options retain private-state checks without request scopes", async () => {
	const database = {
		company: {
			findUnique: async (args: {
				where: unknown;
				select: Record<string, unknown>;
			}) => {
				expect(args.where).toEqual({ id: "public", poolState: "PRIVATE" });
				expect(args.select.poolVersion).toBe(true);
				expect(args.select.poolState).toBe(true);
				return null;
			},
			findMany: async (args: { where: { AND: unknown[] } }) => {
				expect(args.where.AND).toContainEqual({ poolState: "PRIVATE" });
				return [];
			},
		},
	} as unknown as Db;
	const service = new CompaniesService(
		database,
		null as never,
		null as never,
		null as never,
		null as never,
		null as never,
	);
	await expect(service.byId("public", "actor")).rejects.toBeInstanceOf(
		NotFoundException,
	);
	expect(await service.options("customer")).toEqual([]);
});
