import { expect, test } from "bun:test";
import { type Db, RecordSource } from "@crm/db";
import { GoogleMatchService } from "../src/google/google-match.service";

test("Google mail and calendar sync skip blocked new contacts without creating companies or dispatching tasks", async () => {
	for (const source of [RecordSource.EMAIL, RecordSource.CALENDAR]) {
		for (const knownCompany of [false, true]) {
			let writes = 0;
			const forbiddenWrite = async () => {
				writes++;
				throw new Error("Unexpected write or dispatch");
			};
			const fixture = {
				$executeRaw: async () => 0,
				$queryRaw: async () => [],
				customerIntakeBlacklist: {
					findFirst: async () => ({ id: "blocked-rule" }),
				},
				contact: {
					findMany: async () => [],
					findFirst: async () => null,
					findUnique: async () => null,
					upsert: forbiddenWrite,
					create: forbiddenWrite,
				},
				company: {
					findMany: async () =>
						knownCompany ? [{ id: "known", domain: "supplier.test" }] : [],
					findFirst: async ({ where }: { where: { id: string } }) =>
						knownCompany && where.id === "known" ? { id: "known" } : null,
					update: forbiddenWrite,
				},
				$transaction: async (operation: (tx: Db) => Promise<unknown>) =>
					operation(fixture as unknown as Db),
			};
			const service = new GoogleMatchService(
				fixture as unknown as Db,
				{
					companyForEmailInTransaction: forbiddenWrite,
					notifyInferredCompany: forbiddenWrite,
				} as never,
				{ contactCreated: forbiddenWrite } as never,
				{ record: forbiddenWrite } as never,
			);
			const result = await service.resolve(
				{
					participants: [{ email: "buyer@supplier.test", name: "Buyer" }],
					allowCreate: true,
					source,
					ownerId: "actor",
				},
				{
					ourAddresses: new Set(),
					ourDomains: new Set(),
					suppressedDomains: new Set(),
					suppressedEmails: new Set(),
				},
			);
			expect(result.companyId).toBe(knownCompany ? "known" : null);
			expect(result.contactId).toBeNull();
			expect(writes).toBe(0);
		}
	}
});
