import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { AccessService } from "../src/access/access.service";
import { CustomerDocumentsService } from "../src/companies/customer-documents.service";

function fixture(
	options: {
		disabled?: boolean;
		allowed?: boolean;
		missing?: boolean;
		poolRead?: boolean;
		policyOff?: boolean;
		admin?: boolean;
		missingFolder?: boolean;
		folderParents?: Array<{
			id: string;
			name: string;
			parentId: string | null;
		}>;
	} = {},
) {
	const reads: unknown[] = [];
	const companyQueries: unknown[] = [];
	const folderQueries: unknown[] = [];
	const folderReads: unknown[] = [];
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
		accessRole: {
			findMany: async () => [
				{
					grants: [
						...(options.allowed
							? [{ resource: "company", action: "read", scope: "all" }]
							: []),
						...(options.poolRead
							? [{ resource: "customer_pool", action: "read", scope: "all" }]
							: []),
					],
				},
			],
		},
		company: {
			findFirst: async (args: unknown) => {
				companyQueries.push(args);
				return options.missing ? null : { id: "customer" };
			},
		},
		customerDocumentFolder: {
			findMany: async (args: unknown) => {
				folderReads.push(args);
				return [{ id: "empty-folder", name: "空目录", parentId: "folder" }];
			},
			count: async (args: unknown) => {
				folderReads.push(args);
				return 101;
			},
			findFirst: async (args: unknown) => {
				folderQueries.push(args);
				if (options.folderParents)
					return (
						options.folderParents.find(
							(item) =>
								item.id === (args as { where: { id: string } }).where.id,
						) ?? null
					);
				return options.missingFolder
					? null
					: { id: "folder", name: "报价资料", parentId: null };
			},
		},
		customerDocument: {
			findMany: async (args: unknown) => {
				reads.push(args);
				return [
					{
						id: "file",
						name: "报价.pdf",
						folder: { id: "folder", name: "报价资料" },
						contentType: "application/pdf",
						byteSize: 9007199254740993n,
						version: 1,
						createdAt: new Date("2026-10-09T00:00:00Z"),
						updatedAt: new Date("2026-10-09T00:00:00Z"),
					},
				];
			},
			count: async (args: unknown) => {
				reads.push(args);
				return 1;
			},
		},
	};
	const db = {
		...tx,
		$transaction: async (callback: (value: typeof tx) => Promise<unknown>) =>
			callback(tx),
	} as unknown as Db;
	return {
		service: new CustomerDocumentsService(db),
		access: new AccessService(db),
		reads,
		companyQueries,
		folderQueries,
		folderReads,
	};
}

test("document listing checks fresh grants, suspension and customer existence before file reads", async () => {
	for (const options of [
		{},
		{ allowed: true, disabled: true },
		{ allowed: true, missing: true },
	]) {
		const scenario = fixture(options);
		await expect(
			scenario.service.list("actor", { companyId: "customer" }),
		).rejects.toThrow();
		expect(scenario.reads).toHaveLength(0);
		expect(scenario.folderReads).toHaveLength(0);
	}
});

test("document paths preserve authorized ancestry and reject missing or cyclic parents before file reads", async () => {
	const child = { id: "child", name: "报价", parentId: "root" };
	const root = { id: "root", name: "资料", parentId: null };
	const scenario = fixture({ allowed: true, folderParents: [child, root] });
	const result = await scenario.service.list("actor", {
		companyId: "customer",
		folderId: "child",
	});
	expect(result.folderPath).toEqual([root, child]);
	for (const query of scenario.folderQueries)
		expect(query).toMatchObject({
			where: { companyId: "customer", company: { is: { id: "customer" } } },
		});
	for (const folders of [
		[child],
		[{ ...child, parentId: "child" }],
		[child, { ...root, parentId: "child" }],
	]) {
		const failed = fixture({ allowed: true, folderParents: folders });
		await expect(
			failed.service.list("actor", {
				companyId: "customer",
				folderId: "child",
			}),
		).rejects.toThrow();
		expect(failed.reads).toHaveLength(0);
		expect(failed.folderReads).toHaveLength(0);
	}
});

test("document route authorization assigns public boundaries without requiring private read grants", async () => {
	const scenario = fixture({ poolRead: true });
	const context = await scenario.access.requestContext(
		"actor",
		"customerPool.documentList",
		false,
	);
	expect(context?.resource).toBe("customer_pool");
	expect(context?.action).toBe("read");
	expect(context?.scopes.Company).toEqual({ poolState: "PUBLIC" });
	expect(context?.writeScopes?.Company).toEqual({ id: { in: [] } });
	await expect(
		scenario.access.requestContext("actor", "companies.documentList", false),
	).rejects.toThrow();
	const denied = fixture();
	await expect(
		denied.access.requestContext("actor", "customerPool.documentList", false),
	).rejects.toThrow();
	expect(scenario.reads).toHaveLength(0);
	expect(denied.reads).toHaveLength(0);
});

test("public-pool document permission does not add private customer scopes and is reread after revocation", async () => {
	const options = { poolRead: true };
	const scenario = fixture(options);
	await scenario.service.list("actor", { companyId: "customer" }, true);
	expect(scenario.companyQueries[0]).toHaveProperty("where.OR", [
		{ poolState: "PUBLIC" },
	]);
	expect(scenario.reads[0]).toHaveProperty("where.company.is.OR", [
		{ poolState: "PUBLIC" },
	]);
	options.poolRead = false;
	await expect(
		scenario.service.list("actor", { companyId: "customer" }, true),
	).rejects.toThrow();
	expect(scenario.companyQueries).toHaveLength(1);
	expect(scenario.reads).toHaveLength(2);
});

test("legacy ordinary users retain private boundaries while public access requires administrator role", async () => {
	for (const admin of [false, true]) {
		const scenario = fixture({ policyOff: true, admin });
		await scenario.service.list("actor", { companyId: "customer" });
		const query = scenario.companyQueries[0] as { where: { OR: unknown[] } };
		expect(
			query.where.OR.some(
				(scope) =>
					JSON.stringify(scope) === JSON.stringify({ poolState: "PUBLIC" }),
			),
		).toBe(false);
		if (admin) {
			await scenario.service.list("actor", { companyId: "customer" }, true);
			expect(scenario.companyQueries[1]).toHaveProperty("where.OR", [
				{ poolState: "PUBLIC" },
			]);
		} else
			await expect(
				scenario.service.list("actor", { companyId: "customer" }, true),
			).rejects.toThrow();
	}
});

test("document metadata retains exact byte size and uses one scoped ready-only search for rows and count", async () => {
	const scenario = fixture({ allowed: true });
	const result = await scenario.service.list("actor", {
		companyId: "customer",
		q: " 报价 ",
		page: 2,
		pageSize: 10,
	});
	expect(result.rows[0]?.byteSize).toBe("9007199254740993");
	expect(result.rows[0]?.folder).toEqual({ id: "folder", name: "报价资料" });
	expect(scenario.reads[0]).toHaveProperty("select.folder", {
		select: { id: true, name: true },
	});
	expect(JSON.stringify(result)).not.toContain("storageKey");
	expect(JSON.stringify(result)).not.toContain("uploadedById");
	expect(scenario.reads[0]).toHaveProperty("where.companyId", "customer");
	expect(scenario.reads[0]).toHaveProperty("where.status", "READY");
	expect(scenario.reads[0]).toHaveProperty("where.name", {
		contains: "报价",
		mode: "insensitive",
	});
	expect(scenario.reads[0]).toHaveProperty("skip", 10);
	expect(scenario.reads[0]).toHaveProperty("take", 10);
	expect(scenario.reads[1]).toHaveProperty(
		"where",
		(scenario.reads[0] as { where: unknown }).where,
	);
});

test("folder filters require a folder in the authorized customer and keep root distinct from all documents", async () => {
	const scenario = fixture({ allowed: true });
	const result = await scenario.service.list("actor", {
		companyId: "customer",
		folderId: "folder",
	});
	expect(result.folder?.name).toBe("报价资料");
	expect(scenario.folderQueries[0]).toHaveProperty(
		"where.companyId",
		"customer",
	);
	expect(scenario.folderQueries[0]).toHaveProperty(
		"where.company.is",
		(scenario.companyQueries[0] as { where: unknown }).where,
	);
	expect(scenario.reads[0]).toHaveProperty("where.folderId", "folder");
	const missing = fixture({ allowed: true, missingFolder: true });
	await expect(
		missing.service.list("actor", {
			companyId: "customer",
			folderId: "foreign-folder",
		}),
	).rejects.toThrow();
	expect(missing.reads).toHaveLength(0);
	await scenario.service.list("actor", {
		companyId: "customer",
		folderId: null,
	});
	expect(scenario.reads[2]).toHaveProperty("where.folderId", null);
	await scenario.service.list("actor", { companyId: "customer" });
	expect((scenario.reads[4] as { where: object }).where).not.toHaveProperty(
		"folderId",
	);
});

test("child folder pages include empty directories and enforce the same customer boundary for rows and count", async () => {
	const scenario = fixture({ poolRead: true });
	const result = await scenario.service.list(
		"actor",
		{ companyId: "customer", folderId: "folder", folderPage: 2 },
		true,
	);
	expect(result.folders).toEqual([
		{ id: "empty-folder", name: "空目录", parentId: "folder" },
	]);
	expect(result.folderTotal).toBe(101);
	expect(result.folderPage).toBe(2);
	expect(result.folderPageSize).toBe(100);
	expect(scenario.folderReads[0]).toHaveProperty("where.parentId", "folder");
	expect(scenario.folderReads[0]).toHaveProperty("where.companyId", "customer");
	expect(scenario.folderReads[0]).toHaveProperty("where.company.is.OR", [
		{ poolState: "PUBLIC" },
	]);
	expect(scenario.folderReads[0]).toHaveProperty("skip", 100);
	expect(scenario.folderReads[0]).toHaveProperty("take", 100);
	expect(scenario.folderReads[1]).toHaveProperty(
		"where",
		(scenario.folderReads[0] as { where: unknown }).where,
	);
	await scenario.service.list("actor", { companyId: "customer" }, true);
	expect(scenario.folderReads[2]).toHaveProperty("where.parentId", null);
});
