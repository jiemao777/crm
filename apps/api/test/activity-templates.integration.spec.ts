import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { type Prisma, PrismaClient } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ForbiddenException } from "@nestjs/common";
import { ActivityTemplatesService } from "../src/activities/activity-templates.service";

const require = createRequire(
	new URL("../../../packages/db/package.json", import.meta.url),
);
const { PrismaPg } = require("@prisma/adapter-pg");

test("follow-up templates are shared, editable and permission gated", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		!isOwnedTestDatabase() &&
		(address.hostname !== "127.0.0.1" ||
			address.port !== "55441" ||
			!/^\/crm_activity_templates_test_[a-f0-9]{32}$/.test(address.pathname))
	)
		throw new Error("Owned activity template database required");
	const schema = "public";
	address.searchParams.set("options", `-c search_path=${schema},public`);
	const log: Prisma.LogDefinition[] = [];
	const client = new PrismaClient({
		adapter: new PrismaPg({ connectionString: address.toString() }, { schema }),
		log,
	});
	const service = new ActivityTemplatesService(client);
	try {
		await client.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Template fixture",
				slug: "template-fixture",
				createdAt: new Date(),
			},
		});
		await client.user.createMany({
			data: [
				{ id: "owner", name: "Owner", email: "owner@example.invalid" },
				{ id: "limited", name: "Limited", email: "limited@example.invalid" },
			],
		});
		await client.member.createMany({
			data: [
				{
					id: "owner-member",
					userId: "owner",
					organizationId: WORKSPACE_ID,
					role: "owner",
					createdAt: new Date(),
				},
				{
					id: "limited-member",
					userId: "limited",
					organizationId: WORKSPACE_ID,
					role: "member",
					createdAt: new Date(),
				},
			],
		});
		await client.accessPolicy.create({
			data: { id: WORKSPACE_ID, enabled: true },
		});
		await client.accessRole.create({
			data: {
				id: "limited-role",
				name: "Follow-up reader",
				grants: [{ resource: "followup", action: "read", scope: "all" }],
			},
		});
		await client.accessMember.create({
			data: { userId: "limited", roleIds: ["limited-role"] },
		});

		const created = await service.save("owner", {
			name: "首次跟进",
			body: "您好，感谢询价，我们先确认数量与交期。",
			kind: "EMAIL",
		});
		expect(created).toMatchObject({
			name: "首次跟进",
			kind: "EMAIL",
			createdById: "owner",
		});

		const listed = await service.list("owner");
		expect(listed.map((row) => row.id)).toContain(created.id);

		const renamed = await service.save("owner", {
			id: created.id,
			name: "首次跟进（改）",
			body: "您好，感谢询价。",
		});
		expect(renamed).toMatchObject({ name: "首次跟进（改）", kind: null });

		expect((await service.list("limited")).map((row) => row.id)).toContain(
			created.id,
		);
		await expect(
			service.save("limited", { name: "越权模板", body: "不应写入" }),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			service.delete("limited", { id: created.id }),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(await client.activityTemplate.count()).toBe(1);

		await expect(
			service.save("owner", { name: "  ", body: "内容" }),
		).rejects.toThrow();
		await service.delete("owner", { id: created.id });
		expect(await client.activityTemplate.count()).toBe(0);
		await expect(service.delete("owner", { id: created.id })).rejects.toThrow();
	} finally {
		await client.$disconnect();
	}
}, 60_000);
