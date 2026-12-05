import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import type { AccessGrant } from "@crm/db/access-policy";
import { recordActionAllowed } from "@crm/db/access-runtime";
import { requireCustomerDocumentAccess } from "../src/companies/customer-document-access";
import { CustomerDocumentsService } from "../src/companies/customer-documents.service";

function fixture(options: {
	grants: AccessGrant[];
	disabled?: boolean;
	policyOff?: boolean;
	admin?: boolean;
	outside?: boolean;
	missingDocument?: boolean;
	writeConflict?: boolean;
}) {
	const queries: unknown[] = [];
	const documentQueries: unknown[] = [];
	const documentWrites: unknown[] = [];
	const tx = {
		$queryRaw: async () => [{ available: false }],
		member: {
			findUnique: async () => ({ role: options.admin ? "admin" : "member" }),
		},
		user: {
			findUnique: async () => ({
				disabledAt: options.disabled ? new Date() : null,
			}),
		},
		accessPolicy: { findUnique: async () => ({ enabled: !options.policyOff }) },
		accessMember: {
			findUnique: async () => ({
				roleIds: ["role"],
				teamIds: [],
				managedTeamIds: [],
			}),
		},
		accessRole: { findMany: async () => [{ grants: options.grants }] },
		company: {
			findUnique: async () =>
				options.outside ? { ownerId: "other" } : { ownerId: "actor" },
			findFirst: async (query: unknown) => {
				queries.push(query);
				return options.outside ? null : { id: "customer" };
			},
		},
		customerDocument: {
			updateMany: async (input: unknown) => {
				documentWrites.push(input);
				return { count: options.writeConflict ? 0 : 1 };
			},
			findFirst: async (query: unknown) => {
				documentQueries.push(query);
				return options.missingDocument
					? null
					: {
							id: "document",
							companyId: "customer",
							storageKey: "private-key",
							byteSize: 5n,
						};
			},
		},
		salesOrderDocumentGeneration: { findUnique: async () => null },
	};
	const db = {
		...tx,
		$transaction: async (callback: (value: typeof tx) => Promise<unknown>) =>
			callback(tx),
	} as unknown as Db;
	return { db, queries, documentQueries, documentWrites };
}

test("private document operations intersect read and action scopes including upload through customer editing", async () => {
	for (const action of ["download", "delete_document", "update"] as const) {
		const options = {
			grants: [
				{
					resource: "company" as const,
					action: "read" as const,
					scope: "all" as const,
				},
				{ resource: "company" as const, action, scope: "own" as const },
			],
		};
		const scenario = fixture(options);
		const result = await requireCustomerDocumentAccess(
			scenario.db,
			"actor",
			"customer",
			action,
		);
		expect(result.company.id).toBe("customer");
		expect(result.where).toHaveProperty("poolState", "PRIVATE");
		expect(result.where).toHaveProperty("AND.1.AND.1.OR.0.ownerId.in", [
			"actor",
		]);
		expect(result.where).toHaveProperty("AND");
		options.grants.pop();
		await expect(
			requireCustomerDocumentAccess(scenario.db, "actor", "customer", action),
		).rejects.toThrow();
		expect(scenario.queries).toHaveLength(1);
	}
});

test("document operations reject missing read, disabled accounts and ordinary legacy users before customer lookup", async () => {
	for (const options of [
		{
			grants: [
				{
					resource: "company" as const,
					action: "download" as const,
					scope: "all" as const,
				},
			],
		},
		{ grants: [] },
		{ grants: [], policyOff: true },
		{ grants: [], policyOff: true, admin: true, disabled: true },
	]) {
		const scenario = fixture(options);
		await expect(
			requireCustomerDocumentAccess(
				scenario.db,
				"actor",
				"customer",
				"download",
			),
		).rejects.toThrow();
		expect(scenario.queries).toHaveLength(0);
	}
	const outside = fixture({
		grants: [],
		policyOff: true,
		admin: true,
		outside: true,
	});
	await expect(
		requireCustomerDocumentAccess(outside.db, "actor", "customer", "download"),
	).rejects.toThrow();
});

test("public document access requires both public all grants and never accepts private customer actions", async () => {
	const scenario = fixture({
		grants: [
			{ resource: "customer_pool", action: "read", scope: "all" },
			{ resource: "customer_pool", action: "download", scope: "all" },
		],
	});
	const result = await requireCustomerDocumentAccess(
		scenario.db,
		"actor",
		"customer",
		"download",
		true,
	);
	expect(result.where).toEqual({ id: "customer", poolState: "PUBLIC" });
	await expect(
		requireCustomerDocumentAccess(
			scenario.db,
			"actor",
			"customer",
			"delete_document",
			true,
		),
	).rejects.toThrow();
	await expect(
		requireCustomerDocumentAccess(
			scenario.db,
			"actor",
			"customer",
			"download",
			false,
		),
	).rejects.toThrow();
	expect(scenario.queries).toHaveLength(1);
});

test("document operation metadata requires ready status, matching customer and the authorized company relation", async () => {
	const grants: AccessGrant[] = [
		{ resource: "company", action: "read", scope: "all" },
		{ resource: "company", action: "download", scope: "all" },
	];
	const scenario = fixture({ grants });
	await new CustomerDocumentsService(scenario.db).documentForOperation(
		"actor",
		{ companyId: "customer", documentId: "document" },
		"download",
	);
	expect(scenario.documentQueries[0]).toHaveProperty("where.id", "document");
	expect(scenario.documentQueries[0]).toHaveProperty(
		"where.companyId",
		"customer",
	);
	expect(scenario.documentQueries[0]).toHaveProperty("where.status", "READY");
	expect(scenario.documentQueries[0]).toHaveProperty(
		"where.company.is",
		(scenario.queries[0] as { where: unknown }).where,
	);
	const missing = fixture({ grants, missingDocument: true });
	await expect(
		new CustomerDocumentsService(missing.db).documentForOperation(
			"actor",
			{ companyId: "customer", documentId: "foreign-or-pending" },
			"download",
		),
	).rejects.toThrow();
	const denied = fixture({ grants: [] });
	await expect(
		new CustomerDocumentsService(denied.db).documentForOperation(
			"actor",
			{ companyId: "customer", documentId: "document" },
			"download",
		),
	).rejects.toThrow();
	expect(denied.documentQueries).toHaveLength(0);
});

test("record document capabilities require both readable record and independently scoped action", async () => {
	for (const action of ["download", "delete_document"] as const) {
		const grants: AccessGrant[] = [
			{ resource: "company", action: "read", scope: "all" },
			{ resource: "company", action, scope: "own" },
		];
		expect(
			await recordActionAllowed(
				fixture({ grants }).db,
				"actor",
				"company",
				"customer",
				action,
			),
		).toBe(true);
		expect(
			await recordActionAllowed(
				fixture({ grants, outside: true }).db,
				"actor",
				"company",
				"customer",
				action,
			),
		).toBe(false);
		expect(
			await recordActionAllowed(
				fixture({ grants: grants.slice(1) }).db,
				"actor",
				"company",
				"customer",
				action,
			),
		).toBe(false);
		expect(
			await recordActionAllowed(
				fixture({ grants: [], policyOff: true }).db,
				"actor",
				"company",
				"customer",
				action,
			),
		).toBe(false);
		expect(
			await recordActionAllowed(
				fixture({ grants: [], policyOff: true, admin: true }).db,
				"actor",
				"company",
				"customer",
				action,
			),
		).toBe(true);
		expect(
			await recordActionAllowed(
				fixture({ grants }).db,
				"actor",
				"contact",
				"contact",
				action,
			),
		).toBe(false);
	}
});

test("document deletion reserves only the authorized ready version and never treats customer delete as file delete", async () => {
	const grants: AccessGrant[] = [
		{ resource: "company", action: "read", scope: "all" },
		{ resource: "company", action: "delete_document", scope: "own" },
	];
	const scenario = fixture({ grants });
	const result = await new CustomerDocumentsService(scenario.db).beginDeletion(
		"actor",
		{ companyId: "customer", documentId: "document", version: 3 },
	);
	expect(result.version).toBe(4);
	expect(scenario.documentWrites[0]).toHaveProperty("where.version", 3);
	expect(scenario.documentWrites[0]).toHaveProperty("where.status", "READY");
	expect(scenario.documentWrites[0]).toHaveProperty(
		"where.companyId",
		"customer",
	);
	expect(scenario.documentWrites[0]).toHaveProperty("data", {
		status: "DELETING",
		version: { increment: 1 },
	});
	expect(scenario.documentWrites[0]).toHaveProperty(
		"where",
		(scenario.documentQueries[0] as { where: unknown }).where,
	);
	const denied = fixture({
		grants: [
			grants[0]!,
			{ resource: "company", action: "delete", scope: "all" },
		],
	});
	await expect(
		new CustomerDocumentsService(denied.db).beginDeletion("actor", {
			companyId: "customer",
			documentId: "document",
			version: 3,
		}),
	).rejects.toThrow();
	expect(denied.documentWrites).toHaveLength(0);
	const missing = fixture({ grants, missingDocument: true });
	await expect(
		new CustomerDocumentsService(missing.db).beginDeletion("actor", {
			companyId: "customer",
			documentId: "document",
			version: 3,
		}),
	).rejects.toThrow();
	expect(missing.documentWrites).toHaveLength(0);
});

test("document deletion reservation refuses a concurrent version change and does not return a cleanup target", async () => {
	const scenario = fixture({
		writeConflict: true,
		grants: [
			{ resource: "company", action: "read", scope: "all" },
			{ resource: "company", action: "delete_document", scope: "all" },
		],
	});
	await expect(
		new CustomerDocumentsService(scenario.db).beginDeletion("actor", {
			companyId: "customer",
			documentId: "document",
			version: 3,
		}),
	).rejects.toThrow("文档已变更");
	expect(scenario.documentWrites).toHaveLength(1);
	expect(scenario.documentWrites[0]).toHaveProperty("where.version", 3);
	expect(scenario.documentWrites[0]).toHaveProperty("where.status", "READY");
});
