import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { APP_AUTH } from "../agent/lib/app-auth";
import { sharedRecordWrite } from "../agent/lib/approval";
import { mailReader, mailTaskReader } from "../agent/lib/mail-identity";

const userId = `mail-reader-${Date.now()}`;

beforeAll(async () => {
	await db.user.create({
		data: { id: userId, name: "Mail reader", email: `${userId}@example.test` },
	});
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		update: {},
		create: {
			id: WORKSPACE_ID,
			name: "Test workspace",
			slug: WORKSPACE_ID,
			createdAt: new Date(),
		},
	});
	await db.member.create({
		data: {
			id: `${userId}-member`,
			organizationId: WORKSPACE_ID,
			userId,
			role: "member",
			createdAt: new Date(),
		},
	});
});

afterAll(async () => {
	await db.user.delete({ where: { id: userId } });
});

describe("Agent mailbox identity", () => {
	it("uses the authenticated user, never a user id inside attributes", async () => {
		expect(
			await mailReader({
				auth: {
					current: {
						principalType: "user",
						principalId: userId,
						attributes: { userId: "other-user" },
					},
				},
			}),
		).toBe(userId);
		expect(
			await mailReader({
				auth: {
					current: {
						principalType: "user",
						principalId: "missing",
						attributes: { userId },
					},
				},
			}),
		).toBeNull();
		expect(
			await mailReader({
				auth: { current: { principalType: "service", principalId: userId } },
			}),
		).toBeNull();
		expect(await mailReader({ auth: {} })).toBeNull();
	});

	it("only lets a mail-intake task resolve an owner for its bounded task context", async () => {
		const session = {
			auth: {
				current: {
					...APP_AUTH,
					attributes: { taskKind: "mail-intake", userId },
				},
			},
		};
		expect(await mailTaskReader(session)).toBe(userId);
		expect(await mailReader(session)).toBeNull();
		expect(
			await mailTaskReader({
				auth: {
					current: { ...APP_AUTH, attributes: { taskKind: "contact", userId } },
				},
			}),
		).toBeNull();
		expect(
			await mailTaskReader({
				auth: {
					current: {
						principalType: "user",
						principalId: userId,
						attributes: { taskKind: "mail-intake", userId },
					},
				},
			}),
		).toBeNull();
	});

	it("requires a human decision before interactive research publishes to shared CRM records", async () => {
		expect(
			await sharedRecordWrite({
				session: {
					auth: { current: { principalType: "user", principalId: userId } },
				},
			} as never),
		).toBe("user-approval");
		expect(
			await sharedRecordWrite({
				session: {
					auth: {
						current: { ...APP_AUTH, attributes: { taskKind: "contact" } },
					},
				},
			} as never),
		).toBe("not-applicable");
		expect(
			await sharedRecordWrite({
				session: {
					auth: {
						current: { ...APP_AUTH, attributes: { taskKind: "mail-intake" } },
					},
				},
			} as never),
		).toMatchObject({ type: "denied" });
	});
});
