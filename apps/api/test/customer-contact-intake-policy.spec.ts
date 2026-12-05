import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { BadRequestException } from "@nestjs/common";
import { ContactsService } from "../src/contacts/contacts.service";
import { withCustomerDuplicateScopeFixture } from "./support/customer-duplicate-scope-fixture";

test("manual intake refuses an existing blacklist before company inference and rechecks before suppression changes", async () => {
	for (const blockedInitially of [true, false]) {
		let inference = 0;
		let suppressionChanges = 0;
		let contactWrites = 0;
		const tx = {
			customerIntakeBlacklist: { findFirst: async () => ({ id: "blocked" }) },
			suppressedContact: {
				deleteMany: async () => {
					suppressionChanges++;
				},
			},
			contact: {
				create: async () => {
					contactWrites++;
				},
			},
		};
		const database = {
			customerIntakeBlacklist: {
				findFirst: async () => (blockedInitially ? { id: "blocked" } : null),
			},
			contact: { findFirst: async () => null },
			$transaction: (operation: (value: typeof tx) => Promise<unknown>) =>
				operation(withCustomerDuplicateScopeFixture(tx)),
		} as unknown as Db;
		const directory = {
			companyForEmailInTransaction: async () => {
				inference++;
				return { companyId: "company", createdDomain: null };
			},
		};
		const service = new ContactsService(
			database,
			directory as never,
			null as never,
			null as never,
			null as never,
		);
		await expect(
			service.create({ firstName: "Buyer", email: "buyer@example.test" }),
		).rejects.toBeInstanceOf(BadRequestException);
		expect(inference).toBe(0);
		expect(suppressionChanges).toBe(0);
		expect(contactWrites).toBe(0);
	}
});
