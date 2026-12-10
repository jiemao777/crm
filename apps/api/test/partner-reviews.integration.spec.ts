import { afterAll, beforeAll, expect, test } from "bun:test";
import {
	mkdtemp,
	readFile,
	writeFile,
	unlink,
	rmdir,
	readdir,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { cleanupExpiredPartnerAttachments } from "../src/partner-reviews/partner-attachment";
import { ShipmentsRouter } from "../src/shipments/shipments.router";
import { ShipmentsService } from "../src/shipments/shipments.service";
import { PartnerAttachmentController } from "../src/partner-reviews/partner-attachment.controller";
import { randomUUID } from "node:crypto";
import { auth } from "@crm/auth";
import { db, type Db } from "@crm/db";
import { partnerDocumentLabel } from "@crm/db/partner-field-options";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ExpressAdapter } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { AuthModule as BetterAuthModule } from "@thallesp/nestjs-better-auth";
import { hashPassword } from "better-auth/crypto";
import { TRPCModule } from "nestjs-trpc";
import { z } from "zod";
import { AccessRouter } from "../src/access/access.router";
import { AccessService } from "../src/access/access.service";
import { AccessAccountsService } from "../src/access/access-accounts.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { CustomerFieldAccessService } from "../src/access/customer-field-access.service";
import { DATABASE } from "../src/database/database.constants";
import { PartnerReviewsRouter } from "../src/partner-reviews/partner-reviews.router";
import { PartnerReviewsService } from "../src/partner-reviews/partner-reviews.service";
import { LogisticsService } from "../src/shipments/logistics.service";
import {
	logisticsSaveInput,
	logisticsSaveBankInput,
} from "../src/shipments/shipments.contracts";
import {
	supplierBankInput,
	supplierContactInput,
	supplierSaveInput,
} from "../src/suppliers/suppliers.contracts";
import { SupplierDocumentController } from "../src/suppliers/supplier-document.controller";
import { SuppliersRouter } from "../src/suppliers/suppliers.router";
import { SuppliersService } from "../src/suppliers/suppliers.service";
import { AuthMiddleware } from "../src/trpc/middlewares/auth.middleware";
import { DomainErrorMiddleware } from "../src/trpc/middlewares/domain-error.middleware";
import { TrpcContext } from "../src/trpc/trpc.context";

const target = new URL(process.env.DATABASE_URL ?? "");
if (
	!isOwnedTestDatabase() &&
	(target.hostname !== "127.0.0.1" ||
		!/^\/crm_partner_review_test_[a-z0-9_]+$/.test(target.pathname))
)
	throw new Error(
		"Partner review tests require a dedicated local partner review test database",
	);
const prefix = randomUUID();
const author = `${prefix}-author`,
	reviewer = `${prefix}-reviewer`,
	other = `${prefix}-other`,
	delegate = `${prefix}-delegate`;
const data = accessDatabase(db),
	access = new AccessService(data);
const suppliers = new SuppliersService(data),
	logistics = new LogisticsService(data);
const reviews = new PartnerReviewsService(data, suppliers, logistics);
const list = (actor: string, kind: "supplier" | "logistics") =>
	reviews.list(actor, { kind, status: "pending", page: 1 });
const decide = async (
	actor: string,
	id: string,
	decision: "approved" | "rejected",
) => {
	const context = await access.requestContext(
		actor,
		"partnerReviews.decide",
		true,
	);
	return withAccess(context, () => reviews.decide(actor, { id, decision }));
};
beforeAll(async () => {
	expect(await db.partnerReviewPolicy.count()).toBe(0);
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		update: {},
		create: {
			id: WORKSPACE_ID,
			name: "Approval test",
			slug: "approval-test",
			createdAt: new Date(),
		},
	});
	for (const id of [author, reviewer, other, delegate]) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: id === other ? "admin" : "member",
				createdAt: new Date(),
			},
		});
	}
	for (const id of [author, reviewer]) {
		const grants = ["supplier", "logistics", "supplier_bank_account"].flatMap(
			(resource) =>
				(id === author ? ["read", "create", "update"] : ["read"]).map(
					(action) => ({ resource, action, scope: "all" }),
				),
		);
		if (id === reviewer)
			for (const resource of ["supplier", "logistics"])
				grants.push({ resource, action: "approve", scope: "all" });
		await db.accessRole.create({ data: { id, name: id, grants } });
		await db.accessMember.create({ data: { userId: id, roleIds: [id] } });
	}
	await db.partnerReviewPolicy.create({
		data: { id: WORKSPACE_ID },
	});
});
afterAll(async () => {
	await db.partnerAttachment.deleteMany({ where: { ownerId: author } });
	await db.supplierDocument.deleteMany({
		where: { supplier: { createdById: author } },
	});
	await db.partnerReview.deleteMany({
		where: { applicantId: { in: [author, other] } },
	});
	await db.partnerReviewPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
	await db.supplierBankAccount.deleteMany({
		where: { supplier: { createdById: author } },
	});
	await db.supplier.deleteMany({ where: { createdById: author } });
	await db.logisticsCompany.deleteMany({
		where: { name: { startsWith: prefix } },
	});
	await db.accessAudit.deleteMany({
		where: { actorId: { in: [author, other, reviewer] } },
	});
	await db.accessMember.deleteMany({
		where: { userId: { in: [author, reviewer, delegate] } },
	});
	await db.accessRole.deleteMany({ where: { name: { startsWith: prefix } } });
	await db.member.deleteMany({
		where: { id: { in: [author, reviewer, other, delegate] } },
	});
	await db.user.deleteMany({
		where: { id: { in: [author, reviewer, other, delegate] } },
	});
	await db.$disconnect();
});
test("历史物流公司默认脱敏，具有读取权限可以查看完整账号但不能编辑", async () => {
	const rollback = new Error("回滚只读历史档案样本");
	await expect(
		db.$transaction(async (tx) => {
			const service = new LogisticsService(tx as Db);
			const historical = await tx.logisticsCompany.create({
				data: {
					name: prefix + "历史物流",
					code: prefix,
					normalizedCode: prefix,
					legacySource: "FUMENG",
					legacySourceId: prefix,
					legacyPayload: {},
					bankAccounts: {
						create: {
							legacySourceId: prefix,
							bankName: "银行",
							accountName: "户名",
							accountNo: "1234 0099",
						},
					},
				},
				include: { bankAccounts: true },
			});
			expect(historical.createdById).toBeNull();
			expect(await service.detail(other, historical.id)).toMatchObject({
				createdBy: null,
				canRevealBankNumber: true,
				canUpdate: false,
				bankAccounts: [{ maskedAccountNo: "••••0099" }],
			});
			for (const actor of [author, reviewer, other])
				expect(
					await service.bankNumber(
						actor,
						historical.id,
						historical.bankAccounts[0]!.id,
					),
				).toEqual({ number: "1234 0099" });
			await expect(
				service.bankNumber(
					delegate,
					historical.id,
					historical.bankAccounts[0]!.id,
				),
			).rejects.toMatchObject({ status: 403 });
			throw rollback;
		}),
	).rejects.toBe(rollback);
});

test("物流银行增改删须本人提交，按提交版本核对原账号并切换唯一默认", async () => {
	const company = await db.logisticsCompany.create({
		data: {
			name: prefix + "物流账号",
			code: prefix + "-wl",
			normalizedCode: prefix + "-WL",
			createdById: author,
		},
	});
	const save = (actor: string, input: Record<string, unknown>) =>
		logistics.saveBank(
			actor,
			logisticsSaveBankInput.parse({
				logisticsCompanyId: company.id,
				bankName: "示例银行",
				accountName: "物流",
				...input,
			}),
		);
	const number1 = "9900 1234",
		number2 = "8800 5678";
	const account = () =>
		db.logisticsBankAccount.findMany({
			where: { logisticsCompanyId: company.id },
			orderBy: { createdAt: "asc" },
		});
	await expect(save(other, { number: number1 })).rejects.toMatchObject({
		status: 403,
	});
	const first = await save(author, { number: number1, isDefault: true });
	expect(await account()).toHaveLength(0);
	await decide(reviewer, first.id, "approved");
	const second = await save(author, { number: number2, isDefault: true });
	await decide(reviewer, second.id, "approved");
	const [a, b] = await account();
	expect(a).toMatchObject({ isDefault: false, version: 2 });
	expect(b).toMatchObject({ isDefault: true, version: 1 });
	const revision = { id: b!.id, version: b!.version };
	const change = await save(author, {
		...revision,
		number: "新的 6789",
		isDefault: true,
	});
	const details = (await list(reviewer, "logistics")).rows.find(
		(r) => r.id === change.id,
	)?.details;
	expect(details).toContainEqual({
		key: "number",
		before: number2,
		after: "新的 6789",
	});
	await db.logisticsBankAccount.update({
		where: { id: b!.id },
		data: { version: { increment: 1 } },
	});
	await expect(decide(reviewer, change.id, "approved")).rejects.toMatchObject({
		status: 409,
	});
	await decide(reviewer, change.id, "rejected");
	expect((await account())[1]?.accountNo).toBe(number2);
	const revision2 = {
		...revision,
		version: revision.version + 1,
		logisticsCompanyId: company.id,
	};
	const edit = await save(author, {
		...revision2,
		number: "新的 6789",
		isDefault: true,
	});
	await db.logisticsCompany.update({
		where: { id: company.id },
		data: { createdById: other },
	});
	await expect(decide(reviewer, edit.id, "approved")).rejects.toMatchObject({
		status: 403,
	});
	await db.logisticsCompany.update({
		where: { id: company.id },
		data: { createdById: author },
	});
	await db.logisticsBankAccount.update({
		where: { id: b!.id },
		data: { accountNo: "不同的 5678" },
	});
	await expect(decide(reviewer, edit.id, "approved")).rejects.toMatchObject({
		status: 409,
	});
	await db.logisticsBankAccount.update({
		where: { id: b!.id },
		data: { accountNo: number2 },
	});
	await decide(reviewer, edit.id, "approved");
	expect((await account())[1]?.accountNo).toBe("新的 6789");
	const remove = await logistics.removeBank(author, {
		...revision2,
		version: revision2.version + 1,
	});
	expect(
		(await list(reviewer, "logistics")).rows.find((r) => r.id === remove.id)
			?.details,
	).toContainEqual({ key: "number", before: "新的 6789", after: "" });
	await decide(reviewer, remove.id, "approved");
	expect(await account()).toHaveLength(1);
	for (const row of await db.partnerReview.findMany({
		where: { id: { in: [edit.id, change.id, remove.id] } },
	}))
		for (const value of [number2, "新的 6789"])
			expect(JSON.stringify(row)).not.toContain(value);
});

test("历史供应商本人经审核可修改资料和导入明细，保留来源且防止重新导入", async () => {
	const source = {
		legacySource: "FUMENG" as const,
		legacySourceId: prefix + "-historical",
	};
	const record = await db.supplier.create({
		data: {
			...source,
			name: prefix + "历史",
			code: prefix + "-s",
			normalizedCode: prefix + "-S",
			createdById: author,
			contacts: { create: { ...source, name: "历史联系人" } },
			accounts: {
				create: {
					...source,
					bankName: "历史银行",
					number: "原账号 1100",
					isDefault: true,
				},
			},
		},
		include: { contacts: true, accounts: true },
	});
	const role = await db.accessRole.findUniqueOrThrow({ where: { id: author } });
	const grants = z
		.array(
			z.object({ resource: z.string(), action: z.string(), scope: z.string() }),
		)
		.parse(role.grants);
	const maintenanceGrants = [
		...grants.filter((g) => g.resource !== "supplier_bank_account"),
		{ resource: "supplier", action: "delete", scope: "all" },
		...["read", "update", "delete"].map((action) => ({
			resource: "supplier_contact",
			action,
			scope: "all",
		})),
	];
	await db.accessRole.update({
		where: { id: author },
		data: { grants: maintenanceGrants },
	});
	try {
		await expect(
			Promise.resolve(
				db.supplierBankAccount.create({
					data: {
						supplierId: record.id,
						bankName: "重复默认",
						number: "0999",
						isDefault: true,
					},
				}),
			),
		).rejects.toMatchObject({ code: "P2002" });
		const save = () =>
			suppliers.save(
				author,
				supplierSaveInput.parse({
					id: record.id,
					version: 1,
					name: "修改历史资料",
					notes: "录入人（员工编码，未能映射）：002",
					code: "不能替换",
				}),
			);
		await db.supplier.update({
			where: { id: record.id },
			data: { createdById: null },
		});
		await expect(save()).rejects.toMatchObject({ status: 403 });
		await db.supplier.update({
			where: { id: record.id },
			data: { createdById: author },
		});
		await decide(reviewer, (await save()).id, "approved");
		expect(
			await db.supplier.findUnique({ where: { id: record.id } }),
		).toMatchObject({
			...source,
			name: "修改历史资料",
			code: record.code,
			version: 2,
		});
		if (isOwnedTestDatabase()) {
			const backfill = Bun.spawn(
				[
					process.execPath,
					"../../packages/db/scripts/fumeng-import/backfill-supplier-creators.ts",
					"--apply",
					"--target=" + target.pathname.slice(1),
				],
				{ cwd: join(import.meta.dir, ".."), stdout: "ignore", stderr: "pipe" },
			);
			expect(await backfill.exited).toBe(0);
			expect(
				await db.supplier.findUnique({ where: { id: record.id } }),
			).toMatchObject({
				createdById: author,
				notes: "录入人（员工编码，未能映射）：002",
			});
		}
		await expect(
			suppliers.remove(author, { id: record.id, version: 2 }),
		).rejects.toMatchObject({ status: 403 });
		const contact = {
			id: record.contacts[0]!.id,
			supplierId: record.id,
			version: 1,
		};
		await decide(
			reviewer,
			(
				await suppliers.saveContact(
					author,
					supplierContactInput.parse({ ...contact, name: "修改联系人" }),
				)
			).id,
			"approved",
		);
		expect(
			await db.supplierContact.findUnique({ where: { id: contact.id } }),
		).toMatchObject({ ...source, name: "修改联系人" });
		const bank = {
			id: record.accounts[0]!.id,
			supplierId: record.id,
			version: 1,
		};
		const bankEdit = await suppliers.saveBank(
			author,
			supplierBankInput.parse({
				...bank,
				bankName: "修改银行",
				number: "新账号 2200",
			}),
		);
		await db.accessRole.update({
			where: { id: author },
			data: {
				grants: [{ resource: "supplier", action: "read", scope: "all" }],
			},
		});
		await expect(
			decide(reviewer, bankEdit.id, "approved"),
		).rejects.toMatchObject({ status: 403 });
		await db.accessRole.update({
			where: { id: author },
			data: { grants: maintenanceGrants },
		});
		await decide(reviewer, bankEdit.id, "approved");
		expect(await suppliers.bankNumber(other, record.id, bank.id)).toEqual({
			number: "新账号 2200",
		});
		await decide(
			reviewer,
			(await suppliers.removeBank(author, { ...bank, version: 2 })).id,
			"approved",
		);
		await decide(
			reviewer,
			(await suppliers.removeContact(author, { ...contact, version: 2 })).id,
			"approved",
		);
		expect(await suppliers.detail(author, record.id)).toMatchObject({
			accounts: [],
			contacts: [],
		});
		await expect(
			suppliers.bankNumber(other, record.id, bank.id),
		).rejects.toMatchObject({ status: 404 });
		for (const row of [
			await db.supplierContact.findUnique({ where: { id: contact.id } }),
			await db.supplierBankAccount.findUnique({ where: { id: bank.id } }),
		])
			expect(row).toMatchObject({ ...source, crmDeletedAt: expect.any(Date) });
	} finally {
		await db.accessRole.update({ where: { id: author }, data: { grants } });
		await db.supplierContact.deleteMany({ where: { supplierId: record.id } });
	}
});

test("不同公司的申请可并行提交和批准，批准时才分配编号", async () => {
	const names = [prefix + "并行甲", prefix + "并行乙"];
	const requests = await Promise.all(
		names.map((name) =>
			suppliers.save(author, supplierSaveInput.parse({ name })),
		),
	);
	expect(await db.supplier.count({ where: { name: { in: names } } })).toBe(0);
	await Promise.all(
		requests.map((row) => decide(reviewer, row.id, "approved")),
	);
	const rows = await db.supplier.findMany({ where: { name: { in: names } } });
	expect(new Set(rows.map((row) => row.code)).size).toBe(2);
	for (const row of rows) expect(row.code).toMatch(/^SUP-\d{6}$/);
});

for (const kind of ["supplier", "logistics"] as const) {
	test(
		kind +
			" requires a designated reviewer and preserves the last approved revision",
		async () => {
			const save = (
				actor: string,
				name: string,
				revision?: { id: string; version: number },
			) => {
				const common = { name: prefix + name, ...revision };
				return kind === "supplier"
					? suppliers.save(
							actor,
							supplierSaveInput.parse({ ...common, status: "lead" }),
						)
					: logistics.save(actor, logisticsSaveInput.parse(common));
			};
			const submitted = await save(author, "First edition");
			const current = async () => {
				const { resultId } = await db.partnerReview.findUniqueOrThrow({
					where: { id: submitted.id },
				});
				if (!resultId) return null;
				return kind === "supplier"
					? db.supplier.findUnique({ where: { id: resultId } })
					: db.logisticsCompany.findUnique({ where: { id: resultId } });
			};
			expect(submitted).toHaveProperty("reviewPending", true);
			expect(await current()).toBeNull();
			expect((await save(author, "First edition")).id).toBe(submitted.id);
			expect((await list(other, kind)).rows).toHaveLength(0);
			expect((await list(reviewer, kind)).rows[0]?.canDecide).toBe(true);
			await expect(
				decide(other, submitted.id, "approved"),
			).rejects.toMatchObject({ status: 403 });
			await expect(
				decide(author, submitted.id, "approved"),
			).rejects.toMatchObject({ status: 403 });
			await decide(reviewer, submitted.id, "approved");
			await decide(reviewer, submitted.id, "approved");
			const record = await current();
			expect(record?.name).toBe(prefix + "First edition");
			if (!record) throw new Error("No official record");
			expect(
				await db.accessAudit.count({
					where: {
						actorId: author,
						action: `${kind}.create`,
						targetId: record.id,
					},
				}),
			).toBe(1);
			const rev = { id: record.id, version: record.version };
			if (kind === "logistics")
				await db.logisticsCompany.update({
					where: { id: record.id },
					data: { createdById: null },
				});
			await expect(save(other, "Another author", rev)).rejects.toMatchObject({
				status: 403,
			});
			await expect(save(reviewer, "Reviewer edit", rev)).rejects.toMatchObject({
				status: 403,
			});
			const revision = await save(author, "Second edition", rev);
			expect((await current())?.name).toBe(prefix + "First edition");
			await expect(
				save(author, "Conflicting edition", rev),
			).rejects.toMatchObject({ status: 409 });
			await decide(reviewer, revision.id, "rejected");
			expect((await current())?.name).toBe(prefix + "First edition");
			const retry = await save(author, "Third edition", rev);
			await decide(reviewer, retry.id, "approved");
			expect((await current())?.name).toBe(prefix + "Third edition");
			expect((await current())?.version).toBe(rev.version + 1);
			await expect(save(author, "Stale edition", rev)).rejects.toMatchObject({
				status: 409,
			});
			if (kind === "supplier") {
				const bankInput = supplierBankInput.parse({
					supplierId: rev.id,
					bankName: "Test bank",
					number: "987654321000",
				});
				await expect(
					suppliers.saveBank(other, bankInput),
				).rejects.toMatchObject({ status: 403 });
				const bank = await suppliers.saveBank(author, bankInput);
				expect(
					await db.supplierBankAccount.count({ where: { supplierId: rev.id } }),
				).toBe(0);
				const backlog = await list(reviewer, kind);
				expect(JSON.stringify((await list(other, kind)).rows)).not.toContain(
					"987654321000",
				);
				expect(
					backlog.rows[0]?.details.find((d) => d.key === "number")?.after,
				).toBe("987654321000");
				await decide(reviewer, bank.id, "approved");
				expect(
					await db.supplierBankAccount.count({ where: { supplierId: rev.id } }),
				).toBe(1);
			}
		},
	);
}

test("authenticated tRPC sends the application to the reviewer and publishes their decision", async () => {
	const password = randomUUID(),
		hashed = await hashPassword(password);
	const ids = [author, reviewer, other, delegate];
	await db.user.updateMany({
		where: { id: { in: ids } },
		data: { emailVerified: true },
	});
	await db.account.createMany({
		data: ids.map((userId) => ({
			id: userId,
			accountId: userId,
			userId,
			providerId: "credential",
			password: hashed,
		})),
	});
	const module = await Test.createTestingModule({
		imports: [
			BetterAuthModule.forRoot({ auth }),
			TRPCModule.forRoot({
				basePath: "/api/trpc",
				context: TrpcContext,
				globalMiddlewares: [DomainErrorMiddleware],
			}),
		],
		controllers: [PartnerAttachmentController, SupplierDocumentController],
		providers: [
			AccessRouter,
			AccessAccountsService,
			CustomerFieldAccessService,
			PartnerReviewsRouter,
			SuppliersRouter,
			ShipmentsRouter,
			{ provide: ShipmentsService, useValue: {} },
			PartnerReviewsService,
			SuppliersService,
			LogisticsService,
			TrpcContext,
			AccessService,
			AuthMiddleware,
			DomainErrorMiddleware,
			{ provide: DATABASE, useValue: data },
		],
	}).compile();
	const app = module.createNestApplication(new ExpressAdapter(), {
		logger: false,
		bodyParser: false,
	});
	try {
		await app.listen(0, "127.0.0.1");
		const base = await app.getUrl();
		const login = async (user: string) => {
			const signIn = () =>
				fetch(`${base}/api/auth/sign-in/email`, {
					method: "POST",
					headers: {
						"content-type": "application/json",
						origin: auth.options.baseURL ?? "http://localhost:3001",
					},
					body: JSON.stringify({ email: `${user}@example.test`, password }),
				});
			let res = await signIn();
			if (res.status === 429) {
				await Bun.sleep(
					1000 * (Number(res.headers.get("retry-after") ?? 10) + 1),
				);
				res = await signIn();
			}
			expect(res.status).toBe(200);
			return res.headers
				.getSetCookie()
				.map((header) => header.split(";")[0])
				.join("; ");
		};
		const submit = async (cookie: string, route: string, body: unknown) =>
			fetch(`${base}/api/trpc/${route}`, {
				method: "POST",
				headers: { cookie, "content-type": "application/json" },
				body: JSON.stringify(body),
			});
		const query = (cookie: string) =>
			fetch(
				base +
					"/api/trpc/partnerReviews.list?input=" +
					encodeURIComponent(JSON.stringify({ kind: "supplier" })),
				{ headers: { cookie } },
			);
		const getBank = (
			cookie: string,
			route: string,
			input: Record<string, string>,
		) =>
			fetch(
				base +
					"/api/trpc/" +
					route +
					"?input=" +
					encodeURIComponent(JSON.stringify(input)),
				{ headers: { cookie } },
			);
		const writer = await login(author);
		const reviewerCookie = await login(reviewer);
		const admin = await login(other);
		const previousStorage = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		const directory = await mkdtemp(join(tmpdir(), "partner-create-test-"));
		process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = directory;
		try {
			const upload = async (kind: "supplier" | "logistics", type: string) => {
				const form = new FormData();
				form.append(
					"file",
					new Blob(["供应商,名称\\n示例,甲"], { type: "text/csv" }),
					"样本.csv",
				);
				return fetch(
					base +
						"/api/partner-attachments/" +
						kind +
						"?type=" +
						encodeURIComponent(type),
					{
						method: "POST",
						headers: { cookie: writer, "x-partner-upload": "1" },
						body: form,
					},
				);
			};
			const sendFile = async (
				kind: "supplier" | "logistics" = "supplier",
				type = "business_license",
			) => {
				const res = await upload(kind, type);
				expect(res.status).toBe(201);
				return z.object({ id: z.uuid() }).parse(await res.json()).id;
			};
			const download = (id: string, cookie: string) =>
				fetch(base + "/api/partner-attachments/" + id, { headers: { cookie } });
			const number = " 1234 5678 0099 ";
			const role = await db.accessRole.findUniqueOrThrow({
				where: { id: author },
			});
			const grants = z
				.array(
					z.object({
						resource: z.string(),
						action: z.string(),
						scope: z.string(),
					}),
				)
				.parse(role.grants);
			await db.accessRole.update({
				where: { id: author },
				data: {
					grants: grants.filter(
						(g) =>
							g.resource !== "supplier_bank_account" &&
							!(g.resource === "logistics" && g.action === "update"),
					),
				},
			});
			try {
				for (const type of ["营业执照", "unknown", ""]) {
					expect((await upload("supplier", type)).status).toBe(400);
				}
				const abandoned = await sendFile("supplier", "other");
				await db.partnerAttachment.update({
					where: { id: abandoned },
					data: { expiresAt: new Date(0) },
				});
				await cleanupExpiredPartnerAttachments(db);
				expect(await Bun.file(join(directory, abandoned)).exists()).toBe(false);
				expect(
					await db.partnerAttachment.count({ where: { id: abandoned } }),
				).toBe(0);
				for (const outcome of ["rejected", "approved"] as const) {
					const attachmentId = await sendFile(),
						name = prefix + outcome;
					const input = supplierSaveInput.parse({
						requestId: randomUUID().replaceAll("-", ""),
						name,
						number,
						bankName: "测试银行",
						attachmentId,
						status: "deal",
						code: "伪造",
					});
					const [pending, duplicate] = await Promise.all([
						suppliers.save(author, input),
						suppliers.save(author, input),
					]);
					expect(duplicate.id).toBe(pending.id);
					const own = (await list(author, "supplier")).rows.find(
						(r) => r.id === pending.id,
					);
					expect(own?.details.find((f) => f.key === "number")?.after).toBe(
						number,
					);
					expect(
						(await list(other, "supplier")).rows.some(
							(r) => r.id === pending.id,
						),
					).toBe(false);
					expect(own?.details.some((f) => f.key === "code")).toBe(false);
					expect(
						(await list(reviewer, "supplier")).rows
							.find((r) => r.id === pending.id)
							?.details.find((f) => f.key === "number")?.after,
					).toBe(number);
					expect((await download(attachmentId, writer)).status).toBe(200);
					expect((await download(attachmentId, reviewerCookie)).status).toBe(
						200,
					);
					expect((await download(attachmentId, admin)).status).toBe(403);
					const file = join(directory, attachmentId);
					if (outcome === "approved") {
						const original = await readFile(file);
						await writeFile(file, "已损坏");
						await expect(
							decide(reviewer, pending.id, "approved"),
						).rejects.toThrow();
						expect(await db.supplier.count({ where: { name } })).toBe(0);
						expect(
							await db.partnerReview.findUnique({ where: { id: pending.id } }),
						).toMatchObject({ status: "pending" });
						await writeFile(file, original);
					}
					await decide(reviewer, pending.id, outcome);
					const processed = (
						await reviews.list(author, {
							kind: "supplier",
							status: outcome,
							page: 1,
						})
					).rows.find((r) => r.id === pending.id);
					expect(
						processed?.details.find((f) => f.key === "number")?.after,
					).toBe("••••0099");
					expect(
						(
							await db.partnerReview.findUniqueOrThrow({
								where: { id: pending.id },
							})
						).payload,
					).not.toHaveProperty("number");
					expect((await download(attachmentId, writer)).status).toBe(404);
					if (outcome === "approved") {
						const record = await db.supplier.findFirstOrThrow({
							where: { name },
							include: { accounts: true, documents: true },
						});
						expect(record.status).toBe("lead");
						expect(record.code).toMatch(/^SUP-\d{6}$/);
						expect(record.accounts).toMatchObject([
							{ number, isDefault: true },
						]);
						const archivedDocs = (await suppliers.detail(other, record.id))
							.documents;
						expect(archivedDocs).toMatchObject([
							{ documentType: "business_license" },
						]);
						expect(partnerDocumentLabel(archivedDocs[0]!.documentType)).toBe(
							"营业执照",
						);
						const archive = await fetch(
							base +
								"/api/supplier-documents/" +
								record.id +
								"/" +
								record.documents[0]!.id,
							{ headers: { cookie: admin } },
						);
						expect(archive.status).toBe(200);
						expect(await archive.text()).toContain("示例");
						await expect(
							suppliers.document(author, record.id, record.documents[0]!.id),
						).rejects.toMatchObject({ status: 403 });
						expect(
							(await suppliers.detail(author, record.id)).accounts,
						).toMatchObject([{ number: "••••0099" }]);
						const bank = record.accounts[0]!;
						const input = { supplierId: record.id, id: bank.id };
						expect(
							await getBank(writer, "suppliers.bankNumber", input),
						).toMatchObject({ status: 200 });
						expect(
							await getBank(reviewerCookie, "suppliers.bankNumber", input),
						).toMatchObject({ status: 200 });
						const addition = await suppliers.saveBank(
							author,
							supplierBankInput.parse({
								supplierId: record.id,
								number,
								bankName: "新银行",
							}),
						);
						await decide(reviewer, addition.id, "rejected");
						const edit = await suppliers.saveBank(
							author,
							supplierBankInput.parse({
								...input,
								version: bank.version,
								bankName: "新银行",
								number: "5555 6677",
							}),
						);
						const diff = (await list(reviewer, "supplier")).rows
							.find((r) => r.id === edit.id)
							?.details.find((f) => f.key === "number");
						expect(diff).toMatchObject({ before: number, after: "5555 6677" });
						expect(
							await suppliers.bankNumber(author, record.id, bank.id),
						).toEqual({ number });
						await decide(reviewer, edit.id, "approved");
						expect(
							await suppliers.bankNumber(author, record.id, bank.id),
						).toEqual({ number: "5555 6677" });
						const processedBank = await db.partnerReview.findUniqueOrThrow({
							where: { id: edit.id },
						});
						for (const full of [number, "5555 6677"])
							expect(JSON.stringify(processedBank)).not.toContain(full);
						const deletion = await suppliers.removeBank(author, {
							...input,
							version: bank.version + 1,
						});
						await decide(reviewer, deletion.id, "rejected");
						expect(
							await suppliers.bankNumber(author, record.id, bank.id),
						).toEqual({ number: "5555 6677" });
						await db.supplierDocument.deleteMany({
							where: { supplierId: record.id },
						});
						await unlink(file);
					} else expect(await Bun.file(file).exists()).toBe(false);
				}
				const logisticsFile = await sendFile("logistics", "bank_info");
				const logisticsName = prefix + "随附物流";
				const freight = await logistics.save(
					author,
					logisticsSaveInput.parse({
						name: logisticsName,
						kind: "自定义旧类型",
						number,
						bankName: "某银行",
						attachmentId: logisticsFile,
					}),
				);
				expect(
					(await list(author, "logistics")).rows
						.find((r) => r.id === freight.id)
						?.details.find((f) => f.key === "number")?.after,
				).toBe(number);
				const limited = grants.filter(
					(g) =>
						g.resource !== "supplier_bank_account" &&
						!(g.resource === "logistics" && g.action === "update"),
				);
				await db.accessRole.update({
					where: { id: author },
					data: {
						grants: limited.filter(
							(g) => !(g.resource === "logistics" && g.action === "create"),
						),
					},
				});
				await expect(
					decide(reviewer, freight.id, "approved"),
				).rejects.toMatchObject({ status: 403 });
				expect(
					await db.logisticsCompany.count({ where: { name: logisticsName } }),
				).toBe(0);
				await db.accessRole.update({
					where: { id: author },
					data: { grants: limited },
				});
				await decide(reviewer, freight.id, "approved");
				const logisticsRow = await db.logisticsCompany.findFirstOrThrow({
					where: { name: logisticsName },
					include: { bankAccounts: true },
				});
				expect(logisticsRow.bankAccounts).toMatchObject([
					{ accountNo: number, isDefault: true },
				]);
				const detail = await logistics.detail(author, logisticsRow.id);
				expect(detail.createdBy?.name).toBe(author);
				expect(logisticsRow.createdById).toBe(author);
				expect(logisticsRow.kind).toBe("自定义旧类型");
				expect(detail.bankAccounts).toMatchObject([
					{ maskedAccountNo: "••••0099" },
				]);
				expect(detail.canRevealBankNumber).toBe(true);
				const input = {
					logisticsCompanyId: logisticsRow.id,
					id: logisticsRow.bankAccounts[0]!.id,
				};
				const reveal = (cookie: string) =>
					getBank(cookie, "shipments.logisticsBankNumber", input);
				const revealed = await reveal(writer);
				expect(revealed.status).toBe(200);
				expect(await revealed.json()).toMatchObject({
					result: { data: { number } },
				});
				for (const cookie of [reviewerCookie, admin])
					expect((await reveal(cookie)).status).toBe(200);
				const processed = (
					await reviews.list(author, {
						kind: "logistics",
						status: "approved",
						page: 1,
					})
				).rows.find((r) => r.id === freight.id);
				expect(processed?.details.find((f) => f.key === "number")?.after).toBe(
					"••••0099",
				);
				expect(detail.documents).toMatchObject([
					{ id: logisticsFile, documentType: "bank_info" },
				]);
				expect((await download(logisticsFile, writer)).status).toBe(200);
				expect(
					JSON.stringify(
						await db.accessAudit.findMany({
							where: { actorId: { in: [author, reviewer] } },
						}),
					),
				).not.toContain(number);
				await db.partnerReviewPolicy.delete({ where: { id: WORKSPACE_ID } });
				try {
					const approvedSupplier = await db.supplier.findFirstOrThrow({
						where: { name: prefix + "approved" },
					});
					const directBank = supplierBankInput.parse({
						supplierId: approvedSupplier.id,
						bankName: "直接建账",
						number: "示例 9900",
					});
					await expect(
						suppliers.saveBank(author, directBank),
					).rejects.toMatchObject({ status: 403 });
					await expect(
						suppliers.saveBank(other, directBank),
					).rejects.toMatchObject({ status: 403 });
					await expect(
						logistics.saveBank(
							author,
							logisticsSaveBankInput.parse({
								logisticsCompanyId: logisticsRow.id,
								accountName: "物流",
								bankName: "银行",
								number: "示例 9900",
							}),
						),
					).rejects.toMatchObject({ status: 403 });
					await expect(
						logistics.save(
							other,
							logisticsSaveInput.parse({
								id: logisticsRow.id,
								version: logisticsRow.version,
								name: logisticsName,
							}),
						),
					).rejects.toMatchObject({ status: 403 });
					await db.accessRole.update({
						where: { id: author },
						data: { grants },
					});
					expect(
						await suppliers.saveBank(author, directBank),
					).not.toHaveProperty("reviewPending");
					const edited = await logistics.save(
						author,
						logisticsSaveInput.parse({
							id: logisticsRow.id,
							version: logisticsRow.version,
							name: logisticsName,
							kind: "货运/货代",
						}),
					);
					const editedAgain = await logistics.save(
						author,
						logisticsSaveInput.parse({
							id: edited.id,
							version: edited.version,
							name: logisticsName,
							kind: "freight_forwarder",
						}),
					);
					expect(
						await db.logisticsCompany.findUnique({
							where: { id: editedAgain.id },
						}),
					).toMatchObject({ createdById: author, kind: "freight_forwarder" });
					await db.accessRole.update({
						where: { id: author },
						data: { grants: limited },
					});
					await db.logisticsCompany.create({
						data: {
							name: prefix + "已有物流",
							code: "WL87654",
							normalizedCode: "WL87654",
						},
					});
					await db.supplier.create({
						data: {
							createdById: author,
							name: prefix + "已有供应商",
							code: "杂项" + prefix,
							normalizedCode: "SUP-067891",
						},
					});
					for (const kind of ["logistics", "supplier"] as const) {
						const save = (input: {
							name: string;
							number?: string;
							bankName?: string;
						}) =>
							kind === "logistics"
								? logistics.save(author, logisticsSaveInput.parse(input))
								: suppliers.save(author, supplierSaveInput.parse(input));
						await expect(
							save({ name: prefix + "拒绝", number, bankName: "银行" }),
						).rejects.toMatchObject({ status: 403 });
						const rows = await Promise.all(
							[0, 1, 2, 3].map((i) => save({ name: prefix + kind + i })),
						);
						const where = { id: { in: rows.map((r) => r.id) } };
						const official =
							kind === "logistics"
								? await db.logisticsCompany.findMany({ where })
								: await db.supplier.findMany({ where });
						expect(official.every((row) => row.createdById === author)).toBe(
							true,
						);
						expect(new Set(official.map((r) => r.code)).size).toBe(4);
						expect(
							official.every((r) =>
								kind === "supplier"
									? Number(r.code.slice(4)) > 67891
									: Number(r.code.slice(2)) > 87654,
							),
						).toBe(true);
					}
				} finally {
					await db.partnerReviewPolicy.create({ data: { id: WORKSPACE_ID } });
				}
			} finally {
				await db.accessRole.update({ where: { id: author }, data: { grants } });
			}
		} finally {
			if (previousStorage === undefined)
				delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
			else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previousStorage;
			for (const file of await readdir(directory))
				await unlink(join(directory, file));
			await rmdir(directory);
		}

		const delegated = await login(delegate);
		expect((await query("")).status).toBe(401);
		const code = `${prefix}-http`;
		const send = await submit(writer, "suppliers.save", {
			code,
			name: code,
			status: "lead",
		});
		expect(send.status).toBe(200);
		const { id, reviewPending } = z
			.object({
				result: z.object({
					data: z.object({ id: z.string(), reviewPending: z.boolean() }),
				}),
			})
			.parse(await send.json()).result.data;
		expect(reviewPending).toBe(true);
		const pending = await query(writer);
		expect(pending.status).toBe(200);
		const { rows } = z
			.object({
				result: z.object({
					data: z.object({
						rows: z.array(z.object({ id: z.string(), canDecide: z.boolean() })),
					}),
				}),
			})
			.parse(await pending.json()).result.data;
		expect(rows[0]).toMatchObject({ id, canDecide: false });
		expect(await db.supplier.count({ where: { name: code } })).toBe(0);
		expect(
			(
				await submit(admin, "partnerReviews.decide", {
					id,
					decision: "approved",
				})
			).status,
		).toBe(403);
		const roleInput = {
			name: `${prefix}-delegated`,
			version: 0,
			grants: ["read", "approve"].map((action) => ({
				resource: "supplier",
				action,
				scope: "all",
			})),
		};
		expect((await submit(delegated, "access.saveRole", roleInput)).status).toBe(
			403,
		);
		const saved = await submit(admin, "access.saveRole", roleInput);
		expect(saved.status).toBe(200);
		const { id: roleId } = z
			.object({ result: z.object({ data: z.object({ id: z.string() }) }) })
			.parse(await saved.json()).result.data;
		const assign = (roleIds: string[], version: number) =>
			submit(admin, "access.assign", {
				userId: delegate,
				roleIds,
				teamIds: [],
				version,
			});
		expect((await assign([roleId], 0)).status).toBe(200);
		expect((await list(delegate, "supplier")).reviewer).toBe(true);
		expect((await list(delegate, "logistics")).reviewer).toBe(false);
		const freight = await logistics.save(
			author,
			logisticsSaveInput.parse({
				code: `${prefix}-freight-test`,
				name: prefix + "Delegated review",
			}),
		);
		expect(
			(
				await submit(delegated, "partnerReviews.decide", {
					id: freight.id,
					decision: "approved",
				})
			).status,
		).toBe(403);
		expect((await assign([], 1)).status).toBe(200);
		expect(
			(
				await submit(delegated, "partnerReviews.decide", {
					id,
					decision: "approved",
				})
			).status,
		).toBe(403);
		expect((await assign([roleId], 2)).status).toBe(200);
		const writerAccess = await db.accessMember.findUniqueOrThrow({
			where: { userId: author },
		});
		expect(
			(
				await submit(admin, "access.assign", {
					userId: author,
					roleIds: [...writerAccess.roleIds, roleId],
					teamIds: [],
					version: writerAccess.version,
				})
			).status,
		).toBe(200);
		expect(
			(
				await submit(writer, "partnerReviews.decide", {
					id,
					decision: "approved",
				})
			).status,
		).toBe(403);
		expect(
			(
				await submit(delegated, "partnerReviews.decide", {
					id,
					decision: "approved",
				})
			).status,
		).toBe(200);
		await expect(decide(reviewer, id, "rejected")).rejects.toMatchObject({
			status: 409,
		});
		await decide(reviewer, freight.id, "approved");
		expect(await db.supplier.count({ where: { name: code } })).toBe(1);
	} finally {
		await app.close();
	}
}, 30000);
