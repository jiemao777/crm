import { expect } from "bun:test";
import { randomUUID } from "node:crypto";
import { db, Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ExpressAdapter } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { AuthModule as BetterAuthModule } from "@thallesp/nestjs-better-auth";
import { hashPassword } from "better-auth/crypto";
import { TRPCModule } from "nestjs-trpc";
import { AccessService } from "../../src/access/access.service";
import { CustomerExportArtifactService } from "../../src/companies/customer-export-artifact.service";
import { CustomerExportDownloadController } from "../../src/companies/customer-export-download.controller";
import { CustomerExportJobsRouter } from "../../src/companies/customer-export-jobs.router";
import { CustomerExportJobsService } from "../../src/companies/customer-export-jobs.service";
import { DATABASE } from "../../src/database/database.constants";
import { AuthMiddleware } from "../../src/trpc/middlewares/auth.middleware";
import { DomainErrorMiddleware } from "../../src/trpc/middlewares/domain-error.middleware";
import { TrpcContext } from "../../src/trpc/trpc.context";
import {
	customerScheduleHttpProviders,
	verifyAuthenticatedCustomerSchedules,
} from "./customer-schedules-http";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./owned-mail-database";

export async function verifyAuthenticatedCustomerExportDownload(
	actor: string,
	root: string,
	jobId: string,
	csv: string,
) {
	const database = new URL(process.env.DATABASE_URL ?? "");
	requireOwnedCustomerDatabase();
	const { auth } = await import("@crm/auth");
	const password = randomUUID();
	const previousRoot = process.env.CUSTOMER_EXPORT_STORAGE_DIR;
	const workspace = await db.organization.findUniqueOrThrow({
		where: { id: WORKSPACE_ID },
		select: { slug: true },
	});
	const originalRole = await db.accessRole.findUniqueOrThrow({
		where: { id: actor },
		select: { grants: true },
	});
	const originalGrants =
		originalRole.grants === null ? Prisma.JsonNull : originalRole.grants;
	await db.account.create({
		data: {
			id: `${actor}-credential`,
			accountId: actor,
			userId: actor,
			providerId: "credential",
			password: await hashPassword(password),
		},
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
		controllers: [CustomerExportDownloadController],
		providers: [
			...customerScheduleHttpProviders,
			CustomerExportJobsRouter,
			CustomerExportJobsService,
			TrpcContext,
			AuthMiddleware,
			DomainErrorMiddleware,
			AccessService,
			{ provide: DATABASE, useValue: db },
			{
				provide: CustomerExportArtifactService,
				useValue: new CustomerExportArtifactService(db),
			},
		],
	}).compile();
	const app = module.createNestApplication(new ExpressAdapter(), {
		logger: false,
	});
	process.env.CUSTOMER_EXPORT_STORAGE_DIR = root;
	try {
		await app.listen(0, "127.0.0.1");
		const url = `${await app.getUrl()}/api/customer-exports/${jobId}/download`;
		expect((await fetch(url)).status).toBe(401);
		const user = await db.user.findUniqueOrThrow({
			where: { id: actor },
			select: { email: true },
		});
		const login = await auth.api.signInEmail({
			body: { email: user.email, password },
			asResponse: true,
		});
		expect(login.status).toBe(200);
		const cookie = login.headers
			.getSetCookie()
			.map((value) => value.split(";")[0])
			.filter((value) => value?.includes("session_token="))
			.join("; ");
		expect(cookie.length).toBeGreaterThan(0);
		const fullCookie = login.headers
			.getSetCookie()
			.map((value) => value.split(";")[0])
			.join("; ");
		expect(fullCookie).toContain("session_data=");
		await verifyAuthenticatedCustomerSchedules(
			await app.getUrl(),
			fullCookie,
			actor,
		);
		const rpc = async (
			name: string,
			input: unknown,
			mutation = false,
			authenticated = true,
		) => {
			const endpoint = `${await app.getUrl()}/api/trpc/customerExportJobs.${name}?batch=1`;
			const payload = JSON.stringify({ "0": input });
			const response = await fetch(
				mutation
					? endpoint
					: `${endpoint}&input=${encodeURIComponent(payload)}`,
				{
					method: mutation ? "POST" : "GET",
					headers: {
						"content-type": "application/json",
						...(authenticated ? { cookie: fullCookie } : {}),
					},
					...(mutation ? { body: payload } : {}),
				},
			);
			const result: unknown = await response.json();
			if (!Array.isArray(result) || !result[0]?.result || !response.ok)
				throw new Error(`Export RPC ${name} failed: ${JSON.stringify(result)}`);
			return result[0].result.data as Record<string, unknown>;
		};
		await expect(
			rpc("capabilities", undefined, false, false),
		).rejects.toThrow();
		expect((await rpc("capabilities", undefined)).storageConfigured).toBe(true);
		const typedCustomer = await db.company.findFirstOrThrow({
			where: { ownerId: actor, name: { contains: "客户" } },
			select: {
				id: true,
				customerType: true,
				businessTypeId: true,
				updatedAt: true,
				country: true,
				countryCode: true,
			},
		});
		const businessType = await db.customerBusinessType.create({
			data: { name: "Export integration business" },
		});
		await db.company.update({
			where: { id: typedCustomer.id },
			data: {
				customerType: "DISTRIBUTOR",
				businessTypeId: businessType.id,
				updatedAt: new Date("2020-01-01T00:00:00Z"),
				country: "China",
				countryCode: "CN",
			},
		});
		try {
			for (const country of ["China", "cn", "CHN", "156", "\u4e2d\u56fd"])
				expect(
					(
						await rpc("previewFiltered", {
							filters: { q: "客户", ownerIds: [actor], country },
						})
					).count,
				).toBe(1);
			expect(
				(
					await rpc("previewFiltered", {
						filters: { q: "客户", ownerIds: [actor], country: "JP" },
					})
				).count,
			).toBe(0);
			expect(
				(
					await rpc("previewFiltered", {
						filters: {
							q: "客户",
							ownerIds: [actor],
							updatedAt: {
								from: "2020-01-01T00:00:00Z",
								before: "2020-01-02T00:00:00Z",
							},
						},
					})
				).count,
			).toBe(1);
			const datedSubmission = {
				requestId: "authenticated-updated-range",
				name: "Updated date snapshot",
				filters: {
					q: "客户",
					ownerIds: [actor],
					updatedAt: {
						from: "2020-01-01T00:00:00Z",
						before: "2020-01-02T00:00:00Z",
					},
				},
				expectedCount: 1,
				columns: ["name"],
			};
			const datedJob = await rpc("startFiltered", datedSubmission, true);
			if (typeof datedJob.id !== "string")
				throw new Error("Missing date export job id");
			expect(
				await db.customerExportJobItem.findMany({
					where: { jobId: datedJob.id },
					select: { companyId: true, ordinal: true },
				}),
			).toEqual([{ companyId: typedCustomer.id, ordinal: 0 }]);
			await db.company.update({
				where: { id: typedCustomer.id },
				data: { updatedAt: new Date("2020-01-03T00:00:00Z") },
			});
			expect(
				(await rpc("previewFiltered", { filters: datedSubmission.filters }))
					.count,
			).toBe(0);
			expect((await rpc("startFiltered", datedSubmission, true)).id).toBe(
				datedJob.id,
			);
			expect((await rpc("cancel", { jobId: datedJob.id }, true)).status).toBe(
				"CANCELED",
			);
			expect(
				(
					await rpc("previewFiltered", {
						filters: {
							q: "客户",
							ownerIds: [actor],
							updatedAt: { before: "2020-01-01T00:00:00Z" },
						},
					})
				).count,
			).toBe(0);
			expect(
				(
					await rpc("previewFiltered", {
						filters: {
							q: "客户",
							ownerIds: [actor],
							businessType: businessType.id,
						},
					})
				).count,
			).toBe(1);
			expect(
				(
					await rpc("previewFiltered", {
						filters: {
							q: "客户",
							ownerIds: [actor],
							businessType: "unassigned",
						},
					})
				).count,
			).toBe(1000);
			expect(
				(
					await rpc("previewFiltered", {
						filters: {
							q: "客户",
							ownerIds: [actor],
							customerType: "DISTRIBUTOR",
						},
					})
				).count,
			).toBe(1);
		} finally {
			await db.company.update({
				where: { id: typedCustomer.id },
				data: {
					customerType: typedCustomer.customerType,
					businessTypeId: typedCustomer.businessTypeId,
					updatedAt: typedCustomer.updatedAt,
					country: typedCustomer.country,
					countryCode: typedCustomer.countryCode,
				},
			});
			await db.customerBusinessType.delete({ where: { id: businessType.id } });
		}
		expect(
			(
				await rpc("previewFiltered", {
					filters: { q: "\u5ba2\u6237", ownerIds: [actor] },
				})
			).count,
		).toBe(1001);
		const submission = {
			requestId: "authenticated-filtered",
			name: "Authenticated export",
			filters: { q: "\u5ba2\u6237", ownerIds: [actor] },
			expectedCount: 1001,
			columns: ["name"],
		};
		const created = await rpc("startFiltered", submission, true);
		expect(created.status).toBe("QUEUED");
		await db.user.create({
			data: {
				id: `${actor}-other`,
				name: "Other export owner",
				email: `${actor}-other@example.invalid`,
			},
		});
		const foreign = await db.customerExportJob.create({
			data: {
				createdById: `${actor}-other`,
				requestId: "foreign-export",
				inputHash: "a".repeat(64),
				name: "Other member export",
				configuration: { columns: ["name"], language: "en" },
				total: 1,
			},
		});
		await expect(rpc("job", { jobId: foreign.id })).rejects.toThrow(
			"NOT_FOUND",
		);
		await expect(rpc("cancel", { jobId: foreign.id }, true)).rejects.toThrow(
			"NOT_FOUND",
		);
		expect(
			(
				await fetch(
					`${await app.getUrl()}/api/customer-exports/${foreign.id}/download`,
					{
						headers: { cookie: fullCookie },
					},
				)
			).status,
		).toBe(404);
		expect(
			(
				await db.customerExportJob.findUniqueOrThrow({
					where: { id: foreign.id },
				})
			).status,
		).toBe("QUEUED");
		expect(typeof created.id).toBe("string");
		expect((await rpc("startFiltered", submission, true)).id).toBe(created.id);
		const history = await rpc("history", { page: 1, limit: 25 });
		expect(
			Array.isArray(history.rows) &&
				history.rows.every((job) => job.id !== foreign.id),
		).toBe(true);
		expect(
			Array.isArray(history.rows) &&
				history.rows.some((job) => job.id === created.id),
		).toBe(true);
		expect((await rpc("job", { jobId: created.id })).total).toBe(1001);
		expect((await rpc("cancel", { jobId: created.id }, true)).status).toBe(
			"CANCELED",
		);
		expect((await rpc("cancel", { jobId: created.id }, true)).status).toBe(
			"CANCELED",
		);
		expect((await fetch(url, { headers: { cookie: fullCookie } })).status).toBe(
			200,
		);
		const download = await fetch(url, { headers: { cookie } });
		expect(download.status).toBe(200);
		expect(download.headers.get("content-type")).toContain("text/csv");
		expect(download.headers.get("cache-control")).toBe("private, no-store");
		expect(download.headers.get("content-disposition")).toContain(
			"customers.csv",
		);
		expect(Buffer.from(await download.arrayBuffer()).toString("utf8")).toBe(
			csv,
		);
		expect(download.headers.get("content-length")).toBe(
			String(Buffer.byteLength(csv)),
		);
		expect(
			(await fetch(url, { headers: { cookie: `${cookie}broken` } })).status,
		).toBe(401);
		const pending = await rpc(
			"startFiltered",
			{ ...submission, requestId: "authenticated-revoked" },
			true,
		);
		expect(pending.status).toBe("QUEUED");
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: [{ resource: "company", action: "read", scope: "own" }] },
		});
		expect((await fetch(url, { headers: { cookie } })).status).toBe(403);
		await expect(rpc("startFiltered", submission, true)).rejects.toThrow(
			"FORBIDDEN",
		);
		await expect(
			rpc("previewFiltered", { filters: submission.filters }),
		).rejects.toThrow("FORBIDDEN");
		expect((await rpc("cancel", { jobId: pending.id }, true)).status).toBe(
			"CANCELED",
		);
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: originalGrants },
		});
		await db.session.deleteMany({ where: { userId: actor } });
		const scheduleBase = `${await app.getUrl()}/api/trpc/companies`;
		expect(
			(
				await fetch(
					`${scheduleBase}.myScheduleReminders?batch=1&input=${encodeURIComponent(JSON.stringify({ "0": {} }))}`,
					{ headers: { cookie: fullCookie } },
				)
			).status,
		).toBe(401);
		expect(
			(
				await fetch(`${scheduleBase}.markScheduleReminderRead?batch=1`, {
					method: "POST",
					headers: { cookie: fullCookie, "content-type": "application/json" },
					body: JSON.stringify({ "0": { id: randomUUID() } }),
				})
			).status,
		).toBe(401);
		await expect(
			rpc(
				"startFiltered",
				{ ...submission, requestId: "revoked-session" },
				true,
			),
		).rejects.toThrow("UNAUTHORIZED");
		await expect(rpc("history", { page: 1, limit: 25 })).rejects.toThrow(
			"UNAUTHORIZED",
		);
		await expect(rpc("cancel", { jobId: created.id }, true)).rejects.toThrow(
			"UNAUTHORIZED",
		);
		expect(
			await db.customerExportJob.count({
				where: { createdById: actor, requestId: "revoked-session" },
			}),
		).toBe(0);
		await expect(rpc("capabilities", undefined)).rejects.toThrow(
			"UNAUTHORIZED",
		);
		expect((await fetch(url, { headers: { cookie: fullCookie } })).status).toBe(
			401,
		);
		expect((await fetch(url, { headers: { cookie } })).status).toBe(401);
	} finally {
		await app.close();
		await db.user.deleteMany({ where: { id: `${actor}-other` } });
		if (previousRoot === undefined)
			delete process.env.CUSTOMER_EXPORT_STORAGE_DIR;
		else process.env.CUSTOMER_EXPORT_STORAGE_DIR = previousRoot;
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: originalGrants },
		});
		await db.account.deleteMany({ where: { id: `${actor}-credential` } });
		await db.session.deleteMany({ where: { userId: actor } });
		await db.organization.update({
			where: { id: WORKSPACE_ID },
			data: { slug: workspace.slug },
		});
	}
}
