import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { NotFoundException } from "@nestjs/common";
import type { CompanyDirectoryService } from "../src/companies/company-directory.service";
import { ContactsService } from "../src/contacts/contacts.service";
import { withCustomerDuplicateScopeFixture } from "./support/customer-duplicate-scope-fixture";

test("email-inferred customer is checked inside the contact write transaction before suppression or creation", async () => {
	let writes = 0;
	let suppressionChanges = 0;
	let transactionalChecks = 0;
	const tx = {
		$queryRaw: async (parts: TemplateStringsArray) => {
			const sql = parts.join("");
			if (sql.includes("to_regclass")) return [{ available: true }];
			if (sql.includes("subjects WHERE")) return [{ id: "public-customer" }];
			return [{ recycled: false }];
		},
		$executeRaw: async () => 0,
		member: { findUnique: async () => ({ role: "admin" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessPolicy: { findUnique: async () => ({ enabled: false }) },
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		customerIntakeBlacklist: { findFirst: async () => null },
		company: {
			findUnique: async (args: { where: unknown }) => {
				transactionalChecks += 1;
				expect(args.where).toEqual({
					id: "public-customer",
					poolState: "PRIVATE",
				});
				return null;
			},
		},
		contact: {
			create: async () => {
				writes += 1;
				return { id: "new" };
			},
		},
		suppressedContact: {
			deleteMany: async () => {
				suppressionChanges += 1;
				return { count: 0 };
			},
		},
	};
	const database = {
		customerIntakeBlacklist: { findFirst: async () => null },
		member: { findUnique: async () => ({ role: "admin" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		contact: { findFirst: async () => null },
		company: {
			findUnique: async () => ({ id: "public-customer", ownerId: null }),
		},
		$transaction: async (
			operation: (database: typeof tx) => Promise<unknown>,
		) => operation(withCustomerDuplicateScopeFixture(tx)),
	} as unknown as Db;
	const directory = {
		companyForEmailInTransaction: async () => ({
			companyId: "public-customer",
			createdDomain: null,
		}),
	} as unknown as CompanyDirectoryService;
	const service = new ContactsService(
		database,
		directory,
		null as never,
		null as never,
		null as never,
	);
	await expect(
		service.create({ firstName: "测试", email: "buyer@example.com" }, "actor"),
	).rejects.toBeInstanceOf(NotFoundException);
	expect(transactionalChecks).toBe(1);
	expect(writes).toBe(0);
	expect(suppressionChanges).toBe(0);
});
