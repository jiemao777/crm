import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { customerPoolListInput } from "../src/companies/customer-pool.contracts";
import { CustomerPoolRouter } from "../src/companies/customer-pool.router";
import type { AuthedTrpcContext } from "../src/trpc/context.types";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();

test("public selection uses list filters across pages and rechecks live access without writes", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Selection",
			slug: "selection",
			createdAt: new Date(),
		},
	});
	await db.user.createMany({
		data: [
			{ id: "selector", name: "Selector", email: "selector@example.test" },
			{ id: "other", name: "Other", email: "other@example.test" },
		],
	});
	await db.member.create({
		data: {
			id: "selector-member",
			userId: "selector",
			organizationId: WORKSPACE_ID,
			role: "member",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	await db.accessRole.create({
		data: {
			id: "selection-role",
			name: "Selection role",
			grants: [{ resource: "customer_pool", action: "read", scope: "all" }],
		},
	});
	await db.accessMember.create({
		data: { userId: "selector", roleIds: ["selection-role"] },
	});
	await db.customerStage.create({
		data: { id: "selected-stage", name: "Selected stage", color: "#0A6AFF" },
	});
	const ids = Array.from(
		{ length: 211 },
		(_, i) => `public-${String(i).padStart(3, "0")}`,
	);
	const selectedId = (index: number) => {
		const id = ids[index];
		if (!id) throw Error("Fixture ID required");
		return id;
	};
	await db.company.createMany({
		data: ids.map((id, i) => ({
			id,
			name: `Public buyer ${String(i).padStart(3, "0")}`,
			poolState: "PUBLIC" as const,
			poolEnteredAt: new Date(),
			poolEntryMethod: i < 100 ? ("MANUAL" as const) : ("RULE" as const),
			countryCode: i < 100 ? "US" : "MY",
			customerStageId: i === 0 ? "selected-stage" : null,
		})),
	});
	await db.company.create({
		data: { id: "private", name: "Public buyer private", ownerId: "selector" },
	});
	await db.customerFollow.createMany({
		data: [
			{ companyId: selectedId(0), userId: "selector" },
			{ companyId: selectedId(1), userId: "other" },
		],
	});
	const access = new AccessService(db),
		router = new CustomerPoolRouter(accessDatabase(db));
	const context = await access.requestContext(
		"selector",
		"customerPool.selectionIds",
		false,
	);
	if (!context) throw Error("Authorized pool selection context required");
	const ctx = { user: { id: "selector" } } as AuthedTrpcContext;
	const select = (raw: Parameters<typeof customerPoolListInput.parse>[0]) =>
		withAccess(context, () =>
			router.selectionIds(ctx, customerPoolListInput.parse(raw)),
		);
	const all = await select({ page: 9, pageSize: 10 });
	expect(all.ids).toEqual(ids);
	expect(all.ids).not.toContain("private");
	const page = await withAccess(context, () =>
		router.list(ctx, { page: 9, pageSize: 10, sort: "name", direction: "asc" }),
	);
	expect(page.total).toBe(211);
	expect(page.rows.map((row) => row.id)).toEqual(ids.slice(80, 90));
	const filteredPage = await withAccess(context, () =>
		router.list(ctx, { countryCode: "US" }),
	);
	expect(filteredPage.total).toBe(
		(await select({ countryCode: "US" })).ids.length,
	);
	expect((await select({ countryCode: "US" })).ids).toEqual(ids.slice(0, 100));
	expect((await select({ entryMethod: "RULE" })).ids).toEqual(ids.slice(100));
	expect((await select({ stageId: "selected-stage" })).ids).toEqual([
		selectedId(0),
	]);
	expect((await select({ stageId: null })).ids).toHaveLength(210);
	expect((await select({ scope: "followed" })).ids).toEqual([selectedId(0)]);
	expect((await select({ q: "buyer 210" })).ids).toEqual([selectedId(210)]);
	await expect(select({ contactWindow: "last7days" })).rejects.toThrow("权限");
	await expect(select({ contactWindow: "inquiries7days" })).rejects.toThrow(
		"权限",
	);
	await db.accessRole.update({
		where: { id: "selection-role" },
		data: {
			grants: [{ resource: "customer_pool", action: "read", scope: "own" }],
		},
	});
	await expect(select({})).rejects.toThrow("权限");
	await db.accessRole.update({
		where: { id: "selection-role" },
		data: {
			grants: [{ resource: "customer_pool", action: "read", scope: "all" }],
		},
	});
	await db.user.update({
		where: { id: "selector" },
		data: { disabledAt: new Date() },
	});
	await expect(select({})).rejects.toThrow();
	expect(await db.customerHistoryEvent.count()).toBe(0);
	expect(await db.accessAudit.count()).toBe(0);
});
