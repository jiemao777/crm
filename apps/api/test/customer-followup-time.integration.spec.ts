import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ActivitiesService } from "../src/activities/activities.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");

test("a follow-up keeps the submission time and ignores a caller supplied time", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Owned locked follow-up time",
			slug: "owned-locked-follow-up-time",
			createdAt: new Date(),
		},
	});
	await db.user.create({
		data: {
			id: "alice",
			name: "alice",
			email: "alice-locked-time@example.test",
		},
	});
	await db.member.create({
		data: {
			id: "member-alice",
			userId: "alice",
			organizationId: WORKSPACE_ID,
			role: "owner",
			createdAt: new Date(),
		},
	});
	const company = await db.company.create({
		data: { name: "Owned buyer", ownerId: "alice", customerType: "CUSTOMER" },
	});
	const activities = new ActivitiesService(db, new ActivityStampService(db));
	const supplied = "2001-02-03T04:05:06.000Z";
	const draft = {
		type: "NOTE" as const,
		body: "Owned follow-up",
		companyId: company.id,
		occurredAt: supplied,
	};
	const before = Date.now();
	const created = await activities.create(draft, "alice");
	const after = Date.now();
	const stored = await db.activity.findUniqueOrThrow({
		where: { id: created.id },
		select: { occurredAt: true },
	});
	expect(stored.occurredAt).not.toBeNull();
	const stamped = stored.occurredAt?.getTime() ?? 0;
	expect(stamped).toBeGreaterThanOrEqual(before);
	expect(stamped).toBeLessThanOrEqual(after);
	expect(stored.occurredAt?.toISOString()).not.toBe(supplied);
});
