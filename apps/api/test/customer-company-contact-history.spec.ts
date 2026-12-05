import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { CompaniesService } from "../src/companies/companies.service";

import { activeCustomerLifecycleFixture } from "./support/customer-active-lifecycle-fixture";

test("creating a customer with a new contact appends its creation snapshot before agent work", async () => {
	let fail = false;
	let inside = false;
	let history: unknown;
	let triggers = 0;
	const tx = {
		...activeCustomerLifecycleFixture(["company"]),
		customerCapacityLimit: { findUnique: async () => null },
		member: { findUnique: async () => ({ role: "admin" }) },
		user: {
			findUnique: async () => ({ disabledAt: null, name: "Actor snapshot" }),
		},
		accessPolicy: { findUnique: async () => ({ enabled: false }) },
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		company: {
			create: async () => ({ id: "company", name: "Customer", domain: null }),
			update: async () => ({ id: "company" }),
		},
		contact: { create: async () => ({ id: "contact" }) },
		customerHistoryEvent: {
			create: async (args: unknown) => {
				expect(inside).toBe(true);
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
			inside = true;
			try {
				return await operation(tx);
			} finally {
				inside = false;
			}
		},
	} as unknown as Db;
	const agent = {
		contactCreated: async () => {
			expect(inside).toBe(false);
			triggers += 1;
		},
		companyCreated: async () => {
			expect(inside).toBe(false);
			triggers += 1;
		},
	};
	const service = new CompaniesService(
		db,
		agent as never,
		null as never,
		{ backfill: async () => undefined } as never,
		null as never,
		null as never,
	);
	const input = {
		name: "Customer",
		domain: "",
		contact: { firstName: " Eric ", lastName: " ", phone: " 123 " },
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
				{ field: "email", before: null, after: null },
				{ field: "phone", before: null, after: "123" },
			],
		},
		select: { id: true },
	});
	const before = triggers;
	fail = true;
	await expect(service.create(input, "actor")).rejects.toThrow(
		"history unavailable",
	);
	expect(triggers).toBe(before);
});
