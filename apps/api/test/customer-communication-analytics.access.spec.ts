import { expect, spyOn, test } from "bun:test";
import type { Db } from "@crm/db";
import { readableMailMessages } from "@crm/db/mail-access";
import { AccessService } from "../src/access/access.service";
import { CustomerCommunicationAnalyticsService } from "../src/companies/customer-communication-analytics.service";

const input = {
	companyId: "customer",
	from: "2026-01-01T00:00:00Z",
	until: "2026-02-01T00:00:00Z",
	period: "MONTH" as const,
	timezone: "UTC",
	weekStartsOn: 1,
	activityTypes: ["CALL" as const],
};

for (const mode of ["policy-off", "denied", "own"] as const) {
	test(`communication statistics preserve access boundaries: ${mode}`, async () => {
		const enabled = mode !== "policy-off";
		const grants = [
			{
				resource: "company" as const,
				action: "read" as const,
				scope: "all" as const,
			},
		];
		const boundary = {
			OR: [{ dealId: null }, { deal: { is: { ownerId: "actor" } } }],
		};
		const ownMail = readableMailMessages("actor");
		const context = spyOn(
			AccessService.prototype,
			"requestContext",
		).mockResolvedValue({
			userId: "actor",
			grants:
				mode === "own"
					? [
							...grants,
							{ resource: "followup", action: "read", scope: "own" },
							{ resource: "mail", action: "read", scope: "own" },
						]
					: enabled
						? grants
						: [],
			scopes:
				mode === "policy-off"
					? { Activity: boundary }
					: mode === "own"
						? {
								Activity: { createdById: "actor" },
								EmailMessage: ownMail,
								EmailSendAttempt: { userId: "actor" },
							}
						: {},
		});
		const activity = spyOn(
			{ findMany: async (_query: unknown) => [] },
			"findMany",
		);
		const messages = spyOn(
			{
				findMany: async (_query: unknown) =>
					mode === "policy-off"
						? [
								{
									id: "message",
									direction: "OUTBOUND",
									sentAt: new Date("2026-01-03T00:00:00Z"),
									rfcMessageId: "message@example.invalid",
									threadId: "thread",
									thread: { companyId: "customer" },
								},
							]
						: [],
			},
			"findMany",
		);
		const attempts = spyOn(
			{ findMany: async (_query: unknown) => [] },
			"findMany",
		);
		const tx = {
			member: { findUnique: async () => ({ role: "member" }) },
			user: { findUnique: async () => ({ disabledAt: null }) },
			accessPolicy: { findUnique: async () => ({ enabled }) },
			accessMember: {
				findUnique: async () => ({
					roleIds: ["role"],
					teamIds: [],
					managedTeamIds: [],
				}),
			},
			accessRole: { findMany: async () => [{ grants }] },
			company: { findFirst: async () => ({ id: "customer" }) },
			activity: { findMany: activity },
			emailMessage: { findMany: messages },
			emailSendAttempt: { findMany: attempts },
		};
		const db = {
			$transaction: async (run: (value: typeof tx) => Promise<unknown>) =>
				run(tx),
		} as unknown as Db;
		try {
			const result = await new CustomerCommunicationAnalyticsService(
				db,
			).communication("actor", input);
			expect(result.availability).toEqual({
				followups: mode !== "denied",
				mail: mode !== "denied",
			});
			expect(activity.mock.calls[0]?.[0]).toMatchObject({
				where: {
					AND: [
						mode === "policy-off"
							? boundary
							: mode === "own"
								? { createdById: "actor" }
								: { id: { in: [] } },
					],
				},
			});
			expect(messages.mock.calls[0]?.[0]).toMatchObject({
				where: { AND: [mode === "denied" ? { id: { in: [] } } : ownMail] },
			});
			if (mode === "policy-off") {
				expect(attempts.mock.calls[0]?.[0]).toMatchObject({
					where: { AND: [{ userId: "actor" }] },
				});
				expect(result.totals).toEqual([
					{ metric: "EMAIL_OUTBOUND", count: "1" },
				]);
			}
		} finally {
			context.mockRestore();
		}
	});
}
