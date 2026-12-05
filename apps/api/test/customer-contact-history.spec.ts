import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { ContactsService } from "../src/contacts/contacts.service";

import { activeCustomerLifecycleFixture } from "./support/customer-active-lifecycle-fixture";

test("contact creation saves normalized snapshots in its transaction and history failure prevents the agent trigger", async () => {
	let fail = false;
	let history: unknown;
	let triggers = 0;
	let inTransaction = false;
	const tx = {
		...activeCustomerLifecycleFixture(["company"]),
		customerIntakeBlacklist: { findFirst: async () => null },
		accessPolicy: { findUnique: async () => ({ enabled: false }) },
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		member: { findUnique: async () => ({ role: "admin" }) },
		user: {
			findUnique: async () => ({ name: "Actor snapshot", disabledAt: null }),
		},
		company: {
			findUnique: async (args: unknown) => {
				expect(args).toHaveProperty("where.poolState", "PRIVATE");
				return { id: "company", ownerId: null };
			},
		},
		contact: {
			findFirst: async () => null,
			findUniqueOrThrow: async () => ({
				email: "eric@example.test",
				phone: "123",
				facebookUrl: null,
				linkedinUrl: null,
				twitterUrl: null,
				companyId: "company",
				company: { customerType: "CUSTOMER" },
			}),
			create: async (args: {
				data: {
					firstName: string;
					lastName: string | null;
					nickname?: string | null;
				};
			}) => {
				expect(inTransaction).toBe(true);
				return {
					id: "contact",
					firstName: args.data.firstName,
					lastName: args.data.lastName,
					nickname: args.data.nickname ?? null,
				};
			},
		},
		suppressedContact: { deleteMany: async () => ({ count: 0 }) },
		customerHistoryEvent: {
			create: async (args: unknown) => {
				expect(inTransaction).toBe(true);
				history = args;
				if (fail) throw new Error("history unavailable");
				return { id: "history" };
			},
		},
	};
	const db = {
		...tx,
		$transaction: async (
			operation: (client: typeof tx) => Promise<unknown>,
		) => {
			inTransaction = true;
			try {
				return await operation(tx);
			} finally {
				inTransaction = false;
			}
		},
	} as unknown as Db;
	const service = new ContactsService(
		db,
		{} as never,
		{
			contactCreated: async () => {
				expect(inTransaction).toBe(false);
				triggers += 1;
			},
		} as never,
		{} as never,
		{} as never,
	);
	const input = {
		firstName: " Eric ",
		lastName: " ",
		email: "ERIC@example.test",
		phone: " 123 ",
		title: " Sales ",
		companyId: "company",
	};
	await service.create(input, "actor");
	expect(history).toEqual({
		data: {
			companyId: "company",
			actorId: "actor",
			actorName: "Actor snapshot",
			kind: "CONTACT_CREATE",
			contactId: "contact",
			changes: [
				{ field: "firstName", before: null, after: "Eric" },
				{ field: "lastName", before: null, after: null },
				{ field: "nickname", before: null, after: null },
				{ field: "email", before: null, after: "eric@example.test" },
				{ field: "phone", before: null, after: "123" },
				{ field: "title", before: null, after: "Sales" },
			],
		},
		select: { id: true },
	});
	expect(triggers).toBe(1);
	fail = true;
	await expect(service.create(input, "actor")).rejects.toThrow(
		"history unavailable",
	);
	expect(triggers).toBe(1);
	history = undefined;
	await service.create(input);
	expect(history).toBeUndefined();
	expect(triggers).toBe(2);
});
