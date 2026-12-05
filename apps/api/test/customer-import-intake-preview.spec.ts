import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import type { AccessService } from "../src/access/access.service";
import { CustomerImportService } from "../src/companies/customer-import.service";
import { withCustomerDuplicateScopeFixture } from "./support/customer-duplicate-scope-fixture";

test("import preview reports blacklist rows and reloads rules without writing", async () => {
	let blocked = true;
	let reads = 0;
	const transaction = withCustomerDuplicateScopeFixture({
		member: { findUnique: async () => ({ role: "owner" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		customerSource: { findMany: async () => [] },
		customerFieldDefinition: { findMany: async () => [] },
		customerIntakeBlacklist: {
			findMany: async (input: { where: { OR: unknown[] } }) => {
				reads++;
				expect(input.where.OR).toHaveLength(2);
				return blocked
					? [{ kind: "EMAIL_SUFFIX", value: "@blocked.test" }]
					: [];
			},
		},
	});
	const database = {
		...transaction,
		$transaction: async (
			operation: (tx: typeof transaction) => Promise<unknown>,
		) => operation(transaction),
	} as unknown as Db;
	const access = {
		requestContext: async () => null,
		assert: async () => {},
	} as unknown as AccessService;
	const service = new CustomerImportService(database, access);
	const input = {
		csv: "Company,First name,Email\nBlocked,Buyer,buyer@blocked.test\nAllowed,Buyer,buyer@allowed.test\nSubdomain,Buyer,buyer@sub.blocked.test\n",
		mapping: [
			{ column: 0, field: "name" as const },
			{ column: 1, field: "contactFirstName" as const },
			{ column: 2, field: "contactEmail" as const },
		],
	};
	const preview = await service.preview("actor", input);
	expect(preview.total).toBe(3);
	expect(preview.valid).toBe(2);
	expect(preview.rows[0]).toMatchObject({
		recordNumber: 2,
		valid: false,
		data: null,
		errors: ["此邮箱已被设置为建档黑名单，不能创建联系人"],
	});
	expect(preview.rows.slice(1).every((row) => row.valid)).toBe(true);
	expect(reads).toBe(1);
	blocked = false;
	expect((await service.preview("actor", input)).valid).toBe(3);
	expect(reads).toBe(2);
});
