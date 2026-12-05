import { auth } from "@crm/auth";
import { db } from "@crm/db";
import { markOnboarded, WORKSPACE_ID, workspaceSlug } from "@crm/db/workspace";
import { z } from "zod";

const input = z
	.object({
		ownerId: z.string().uuid(),
		name: z.string().trim().min(1).max(100),
		email: z
			.string()
			.trim()
			.email()
			.transform((value) => value.toLowerCase()),
		password: z.string().min(12).max(128),
	})
	.parse(await Bun.stdin.json());

try {
	const password = await (await auth.$context).password.hash(input.password);
	const slug = await db.$transaction(async (tx) => {
		await tx.$executeRaw`SELECT pg_advisory_xact_lock(205907061)`;
		const existing = await tx.organization.findUnique({
			where: { id: WORKSPACE_ID },
		});
		if (existing) {
			const owner = await tx.member.findUnique({
				where: {
					organizationId_userId: {
						organizationId: WORKSPACE_ID,
						userId: input.ownerId,
					},
				},
			});
			if (owner?.role !== "owner") throw new Error("工作区已被其他账号初始化");
			return existing.slug;
		}
		const records = await Promise.all([
			tx.user.count(),
			tx.organization.count(),
			tx.company.count(),
			tx.contact.count(),
			tx.supplier.count(),
			tx.salesOrder.count(),
			tx.paymentRequest.count(),
			tx.receipt.count(),
			tx.emailMessage.count(),
			tx.mailboxAccount.count(),
			tx.logisticsCompany.count(),
			tx.productCatalogEntry.count(),
			tx.payment.count(),
		]);
		if (records.some((count) => count !== 0))
			throw new Error("全新安装需要空数据库");
		const now = new Date();
		const slug = workspaceSlug(input.name);
		await tx.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: input.name,
				slug,
				createdAt: now,
				metadata: markOnboarded(null, now),
			},
		});
		await tx.user.create({
			data: {
				id: input.ownerId,
				email: input.email,
				name: input.name + " 管理员",
				emailVerified: true,
			},
		});
		await tx.account.create({
			data: {
				id: crypto.randomUUID(),
				accountId: input.ownerId,
				userId: input.ownerId,
				providerId: "credential",
				password,
			},
		});
		await tx.member.create({
			data: {
				id: crypto.randomUUID(),
				userId: input.ownerId,
				organizationId: WORKSPACE_ID,
				role: "owner",
				createdAt: now,
			},
		});
		await tx.appSetting.upsert({
			where: { id: "app" },
			create: { id: "app", researchProviderKind: "tavily" },
			update: { researchProviderKind: "tavily" },
		});
		return slug;
	});
	console.log(JSON.stringify({ slug }));
} finally {
	await db.$disconnect();
}
