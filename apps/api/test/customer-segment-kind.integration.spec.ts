import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { customerSegmentFilters } from "../src/companies/customer-segments.contracts";
import { CustomerSegmentsService } from "../src/companies/customer-segments.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");

test("segments keep their kind and note so AI segments stay distinguishable", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Owned segment kind",
			slug: "owned-segment-kind",
			createdAt: new Date(),
		},
	});
	await db.user.create({
		data: {
			id: "alice",
			name: "alice",
			email: "alice-segment-kind@example.test",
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
	const filters = customerSegmentFilters.parse({});
	await db.customerSegment.create({
		data: {
			id: "owned-ai-segment",
			userId: "alice",
			name: "Owned AI segment",
			normalizedName: "owned ai segment",
			kind: "AI",
			note: "Owned reason: customers without contact for 30 days",
			filters,
		},
	});
	await db.customerSegment.create({
		data: {
			id: "owned-manual-segment",
			userId: "alice",
			name: "Owned manual segment",
			normalizedName: "owned manual segment",
			filters,
		},
	});

	const segments = await new CustomerSegmentsService(
		db,
		new AccessService(db),
	).list("alice");
	const ai = segments.find((segment) => segment.id === "owned-ai-segment");
	const manual = segments.find(
		(segment) => segment.id === "owned-manual-segment",
	);
	expect(ai?.kind).toBe("AI");
	expect(ai?.note).toBe("Owned reason: customers without contact for 30 days");
	expect(manual?.kind).toBe("MANUAL");
	expect(manual?.note).toBeNull();
});
