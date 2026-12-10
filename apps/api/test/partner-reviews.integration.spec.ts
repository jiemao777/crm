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
import { logisticsSaveInput } from "../src/shipments/shipments.contracts";
import {
	supplierBankInput,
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
test("历史物流公司没有创建人，读取及更新权限均不能揭示账号", async () => {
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
				canRevealBankNumber: false,
				bankAccounts: [{ maskedAccountNo: "••••0099" }],
			});
			for (const actor of [author, reviewer, other])
				await expect(
					service.bankNumber(
						actor,
						historical.id,
						historical.bankAccounts[0]!.id,
					),
				).rejects.toMatchObject({ status: 403 });
			throw rollback;
		}),
	).rejects.toBe(rollback);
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
				expect(JSON.stringify(backlog)).not.toContain("987654321000");
				expect(
					backlog.rows[0]?.details.find((d) => d.key === "number")?.after,
				).toBe("••••1000");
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
						).toMatchObject({ status: 403 });
						await expect(
							suppliers.saveBank(
								author,
								supplierBankInput.parse({
									supplierId: record.id,
									number,
									bankName: "新银行",
								}),
							),
						).rejects.toMatchObject({ status: 403 });
						await expect(
							suppliers.saveBank(
								author,
								supplierBankInput.parse({
									...input,
									version: bank.version,
									bankName: "新银行",
								}),
							),
						).rejects.toMatchObject({ status: 403 });
						await expect(
							suppliers.removeBank(author, { ...input, version: bank.version }),
						).rejects.toMatchObject({ status: 403 });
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
					expect((await reveal(cookie)).status).toBe(403);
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
					const edited = await logistics.save(
						other,
						logisticsSaveInput.parse({
							id: logisticsRow.id,
							version: logisticsRow.version,
							name: logisticsName,
							kind: "货运/货代",
						}),
					);
					const editedAgain = await logistics.save(
						other,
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
