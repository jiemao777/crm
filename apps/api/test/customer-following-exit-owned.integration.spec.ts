import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { type Prisma, PrismaClient } from "@crm/db";
import { recordActionAllowed } from "@crm/db/access-runtime";
import { sharedCustomerResource } from "@crm/db/customer-resource-access";
import { readableMailMessages } from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { CustomerFollowingMembersService } from "../src/companies/customer-following-members.service";

test("following exits distinguish self and removal with atomic last-member release and replay", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned test database required");
	const require = createRequire(
		new URL("../../../packages/db/package.json", import.meta.url),
	);
	const { PrismaPg } = require("@prisma/adapter-pg");
	const log: Prisma.LogDefinition[] = [];
	const raw = new PrismaClient({
		log,
		adapter: new PrismaPg({ connectionString: address.toString() }),
	});
	try {
		await raw.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Following exits",
				slug: "following-exits",
				createdAt: new Date(),
			},
		});
		await raw.accessPolicy.create({
			data: { id: WORKSPACE_ID, enabled: true },
		});
		await raw.customerPoolSettings.create({
			data: {
				id: WORKSPACE_ID,
				cooldownEnabled: false,
				showHistoricalDealsAfterClaim: false,
				showContactsInPool: true,
				releaseReasonRequired: true,
				hideDisabledWhitelistMembers: false,
				timezone: "Asia/Shanghai",
			},
		});
		for (const id of ["actor", "second", "manager", "ungranted"]) {
			await raw.user.create({
				data: { id, name: id, email: `${id}@example.test` },
			});
			await raw.member.create({
				data: {
					id,
					userId: id,
					organizationId: WORKSPACE_ID,
					role: "member",
					createdAt: new Date(),
				},
			});
			await raw.accessRole.create({
				data: {
					id,
					name: id,
					grants:
						id === "manager"
							? [
									{ resource: "company", action: "read", scope: "all" },
									{
										resource: "company",
										action: "remove_follower",
										scope: "all",
									},
								]
							: [
									{ resource: "company", action: "read", scope: "own" },
									...(id === "ungranted"
										? [{ resource: "company", action: "update", scope: "all" }]
										: [
												{
													resource: "company",
													action: "cancel_following",
													scope: "own",
												},
											]),
								],
				},
			});
			await raw.accessMember.create({ data: { userId: id, roleIds: [id] } });
		}
		const database = accessDatabase(raw);
		const service = new CustomerFollowingMembersService(database);
		const shareCompany = await raw.company.create({
			data: {
				name: "Owned sharing acceptance",
				ownerId: "actor",
				customerType: "CUSTOMER",
				followingMembers: { create: { userId: "actor" } },
			},
		});
		const shareInput = {
			companyId: shareCompany.id,
			version: 0,
			requestId: crypto.randomUUID(),
			targetUserId: "second",
		};
		await expect(service.share("actor", shareInput)).rejects.toThrow();
		const actorRole = await raw.accessRole.findUniqueOrThrow({
			where: { id: "actor" },
		});
		await raw.accessRole.update({
			where: { id: "actor" },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "company", action: "share", scope: "own" },
				],
			},
		});
		await raw.user.update({
			where: { id: "second" },
			data: { disabledAt: new Date() },
		});
		await expect(service.share("actor", shareInput)).rejects.toThrow();
		await raw.user.update({
			where: { id: "second" },
			data: { disabledAt: null },
		});
		await raw.customerCapacityLimit.create({
			data: { userId: "second", quantity: 0 },
		});
		await expect(service.share("actor", shareInput)).rejects.toThrow();
		expect(
			await raw.customerFollower.count({
				where: { companyId: shareCompany.id },
			}),
		).toBe(1);
		await raw.customerCapacityLimit.delete({ where: { userId: "second" } });
		await raw.customerRecycleEntry.create({
			data: { companyId: shareCompany.id, deletedById: "manager" },
		});
		await expect(service.share("actor", shareInput)).rejects.toThrow();
		await raw.customerRecycleEntry.delete({
			where: { companyId: shareCompany.id },
		});
		const shared = await service.share("actor", shareInput);
		expect(shared).toMatchObject({ added: true, followingVersion: 1 });
		const mailTime = new Date();
		const sharedThread = await raw.emailThread.create({
			data: {
				rootMessageId: "owned-following-resource-boundary",
				companyId: shareCompany.id,
				firstMessageAt: mailTime,
				lastMessageAt: mailTime,
				messages: {
					create: {
						rfcMessageId: "owned-following-resource-boundary",
						syncedByUserId: "actor",
						direction: "INBOUND",
						fromEmail: "sender@example.test",
						recipients: [],
						sentAt: mailTime,
					},
				},
			},
		});
		expect(
			await raw.emailMessage.count({
				where: {
					threadId: sharedThread.id,
					AND: [readableMailMessages("actor")],
				},
			}),
		).toBe(1);
		expect(
			await raw.emailMessage.count({
				where: {
					threadId: sharedThread.id,
					AND: [readableMailMessages("second")],
				},
			}),
		).toBe(0);
		expect(
			await raw.customerResourceShare.count({
				where: { companyId: shareCompany.id },
			}),
		).toBe(0);
		for (const kind of ["ORDERS", "MAIL", "CALENDAR"] as const)
			expect(
				await raw.company.count({
					where: {
						id: shareCompany.id,
						AND: [sharedCustomerResource("second", kind)],
					},
				}),
			).toBe(0);
		await raw.emailThread.delete({ where: { id: sharedThread.id } });
		const sourceDeal = await raw.deal.create({
			data: {
				name: "Owned sharing order",
				companyId: shareCompany.id,
				ownerId: "actor",
			},
		});
		const sourceOrder = await raw.salesOrder.create({
			data: {
				companyId: sourceDeal.companyId,
				orderNumber: "owned-sharing-order",
				dealId: sourceDeal.id,
				totalAmount: "0.10",
			},
		});
		const orderScope = async (userId: string) => {
			const context = await new AccessService(database).requestContext(
				userId,
				"companies.list",
				false,
			);
			if (!context) throw Error("Expected scoped order context");
			return withAccess(context, () =>
				database.salesOrder.count({ where: { id: sourceOrder.id } }),
			);
		};
		expect(await orderScope("actor")).toBe(1);
		expect(await orderScope("second")).toBe(1);
		expect(await orderScope("ungranted")).toBe(0);
		const resourceRequest = {
			...shareInput,
			version: 1,
			requestId: crypto.randomUUID(),
			sharing: { orders: true, mail: true, calendar: true },
		};
		const sourceMail = await raw.emailThread.create({
			data: {
				rootMessageId: "owned-resource-source-denial",
				companyId: shareCompany.id,
				firstMessageAt: mailTime,
				lastMessageAt: mailTime,
				messages: {
					create: {
						rfcMessageId: "owned-resource-source-denial",
						syncedByUserId: "manager",
						direction: "INBOUND",
						fromEmail: "sender@example.test",
						recipients: [],
						sentAt: mailTime,
					},
				},
			},
		});
		await expect(service.share("actor", resourceRequest)).rejects.toThrow();
		expect(
			await raw.customerResourceShare.count({
				where: { companyId: shareCompany.id },
			}),
		).toBe(0);
		await raw.emailMessage.updateMany({
			where: { threadId: sourceMail.id },
			data: { syncedByUserId: "actor" },
		});
		const sourceCalendar = await raw.calendarEvent.create({
			data: {
				iCalUid: "owned-resource-calendar",
				originalStartTime: mailTime,
				startsAt: mailTime,
				endsAt: new Date(mailTime.getTime() + 60_000),
				status: "confirmed",
				companyId: shareCompany.id,
				syncedByUserId: "manager",
			},
		});
		const calendarScope = async (userId: string) => {
			const context = await new AccessService(database).requestContext(
				userId,
				"companies.list",
				false,
			);
			if (!context) throw Error("Expected scoped calendar context");
			return withAccess(context, () =>
				database.calendarEvent.count({ where: { id: sourceCalendar.id } }),
			);
		};
		expect(await calendarScope("actor")).toBe(0);
		expect(await calendarScope("second")).toBe(0);
		await expect(service.share("actor", resourceRequest)).rejects.toThrow();
		await expect(
			service.share("actor", {
				...resourceRequest,
				requestId: crypto.randomUUID(),
				targetUserId: "ungranted",
			}),
		).rejects.toThrow();
		expect(
			await raw.customerFollower.count({
				where: { companyId: shareCompany.id },
			}),
		).toBe(2);
		expect(
			await raw.customerResourceShare.count({
				where: { companyId: shareCompany.id },
			}),
		).toBe(0);
		expect(
			await raw.accessAudit.count({ where: { targetId: shareCompany.id } }),
		).toBe(1);
		await raw.calendarEvent.update({
			where: { id: sourceCalendar.id },
			data: { syncedByUserId: "actor" },
		});
		expect(await calendarScope("actor")).toBe(1);
		await service.share("actor", resourceRequest);
		expect(await calendarScope("second")).toBe(1);
		expect(await orderScope("second")).toBe(1);
		expect(await orderScope("ungranted")).toBe(0);
		await raw.calendarEvent.delete({ where: { id: sourceCalendar.id } });
		await raw.deal.delete({ where: { id: sourceDeal.id } });
		expect(
			await raw.emailMessage.count({
				where: {
					threadId: sourceMail.id,
					AND: [readableMailMessages("second")],
				},
			}),
		).toBe(1);
		await raw.emailThread.delete({ where: { id: sourceMail.id } });
		expect(
			await raw.customerResourceShare.count({
				where: { companyId: shareCompany.id, recipientId: "second" },
			}),
		).toBe(3);
		await service.share("actor", resourceRequest);
		expect(
			(
				await raw.customerResourceShare.findMany({
					where: { companyId: shareCompany.id },
				})
			).every((row) => row.version === 1),
		).toBe(true);
		await raw.company.update({
			where: { id: shareCompany.id },
			data: { customerType: "BUYER" },
		});
		expect(await service.share("actor", shareInput)).toEqual(shared);
		expect(
			await raw.customerFollower.count({
				where: { companyId: shareCompany.id },
			}),
		).toBe(2);
		expect(
			(await raw.company.findUniqueOrThrow({ where: { id: shareCompany.id } }))
				.ownerId,
		).toBe("actor");
		expect(
			await raw.accessAudit.count({ where: { targetId: shareCompany.id } }),
		).toBe(2);
		expect(
			await recordActionAllowed(
				raw,
				"second",
				"company",
				shareCompany.id,
				"read",
			),
		).toBe(true);
		await expect(
			service.share("actor", { ...shareInput, targetUserId: "manager" }),
		).rejects.toThrow();
		const unchanged = await service.share("actor", {
			...shareInput,
			version: 1,
			requestId: crypto.randomUUID(),
		});
		expect(unchanged).toMatchObject({ added: false, followingVersion: 1 });
		const buyerShared = await service.share("actor", {
			...shareInput,
			version: 1,
			targetUserId: "manager",
			requestId: crypto.randomUUID(),
		});
		expect(buyerShared).toMatchObject({ added: true, followingVersion: 2 });
		expect(
			await raw.customerFollower.count({
				where: { companyId: shareCompany.id },
			}),
		).toBe(3);
		const lead = await raw.company.create({
			data: { name: "Owned one-follower lead", ownerId: "actor" },
		});
		await expect(
			service.share("actor", {
				...shareInput,
				companyId: lead.id,
				requestId: crypto.randomUUID(),
			}),
		).rejects.toThrow();
		await raw.accessRole.update({
			where: { id: "actor" },
			data: { grants: actorRole.grants as Prisma.InputJsonValue },
		});
		await expect(service.share("actor", shareInput)).rejects.toThrow();
		await raw.company.deleteMany({
			where: { id: { in: [shareCompany.id, lead.id] } },
		});
		const company = await raw.company.create({
			data: {
				name: "Two followers",
				ownerId: "actor",
				followingMembers: {
					create: [{ userId: "actor" }, { userId: "second" }],
				},
			},
		});
		const request = {
			companyId: company.id,
			version: 0,
			requestId: crypto.randomUUID(),
		};
		await raw.customerRecycleEntry.create({
			data: { companyId: company.id, deletedById: "manager" },
		});
		await expect(service.list("actor", company.id)).rejects.toThrow();
		await expect(service.list("manager", company.id)).rejects.toThrow();
		await expect(service.exit("actor", request)).rejects.toThrow();
		expect(
			await raw.customerFollower.count({ where: { companyId: company.id } }),
		).toBe(2);
		expect(
			await raw.accessAudit.count({ where: { targetId: company.id } }),
		).toBe(0);
		await raw.customerRecycleEntry.delete({ where: { companyId: company.id } });
		expect((await service.list("actor", company.id)).members).toHaveLength(2);
		await raw.agentTask.createMany({
			data: ["actor", "second", null].map((userId, index) => ({
				id: `pending-${index}`,
				companyId: company.id,
				userId,
				kind: "RESEARCH",
				reason: "Owned following test",
				dueAt: new Date(),
			})),
		});
		const finishedAt = new Date("2020-01-01T00:00:00.000Z");
		await raw.agentTask.create({
			data: {
				id: "finished",
				companyId: company.id,
				userId: "actor",
				kind: "RESEARCH",
				reason: "Owned finished test",
				dueAt: finishedAt,
				finishedAt,
			},
		});
		await raw.customerFollowTaskRule.create({
			data: {
				id: "follow-rule",
				roleIds: ["actor"],
				name: "Owned follow",
				description: "Owned",
				enabled: true,
				target: {},
				days: 1,
				reminderDays: 0,
				createdById: "manager",
				configuredById: "manager",
			},
		});
		await raw.customerMailReplyTaskRule.create({
			data: {
				id: "reply-rule",
				name: "Owned reply",
				description: "Owned",
				enabled: true,
				executorMode: "MEMBER",
				memberIds: ["actor", "second"],
				target: {},
				effectiveTime: {},
				deadlineMinutes: 60,
				reminderMinutes: 10,
				createdById: "manager",
				configuredById: "manager",
			},
		});
		for (const executorId of ["actor", "second"]) {
			await raw.customerFollowTask.create({
				data: {
					id: `follow-${executorId}`,
					ruleId: "follow-rule",
					companyId: company.id,
					executorId,
					ruleVersion: 1,
					basisAt: new Date(),
					dueAt: new Date(),
					reminderAt: new Date(),
				},
			});
			await raw.customerMailReplyTask.create({
				data: {
					id: `reply-${executorId}`,
					ruleId: "reply-rule",
					companyId: company.id,
					executorId,
					ruleVersion: 1,
					inboundSyncKey: executorId,
					sourceMessageId: executorId,
					sourceRfcMessageId: executorId,
					sourceMailboxOwnerId: executorId,
					receivedAt: new Date(),
					dueAt: new Date(),
					reminderAt: new Date(),
				},
			});
		}
		expect(
			(await service.list("actor", company.id)).members.map(
				(member) => member.id,
			),
		).toEqual(["actor", "second"]);
		await expect(service.exit("ungranted", request)).rejects.toThrow();
		await expect(
			service.exit("actor", { ...request, targetUserId: "second" }),
		).rejects.toThrow();
		await expect(
			service.exit("actor", { ...request, targetUserId: "second" }, "REMOVE"),
		).rejects.toThrow();
		const context = await new AccessService(database).requestContext(
			"actor",
			"companies.cancelFollowing",
			true,
		);
		if (!context) throw Error("Expected explicit cancellation context");
		const first = await withAccess(context, () =>
			service.exit("actor", request),
		);
		expect(first).toMatchObject({
			remaining: 1,
			ownerId: "second",
			poolState: "PRIVATE",
			followingVersion: 1,
		});
		expect(await service.exit("actor", request)).toEqual(first);
		expect(
			(await raw.agentTask.findUniqueOrThrow({ where: { id: "pending-0" } }))
				.finishedAt,
		).not.toBeNull();
		expect(
			(await raw.agentTask.findUniqueOrThrow({ where: { id: "pending-1" } }))
				.finishedAt,
		).toBeNull();
		expect(
			(await raw.agentTask.findUniqueOrThrow({ where: { id: "pending-2" } }))
				.finishedAt,
		).toBeNull();
		expect(
			(await raw.agentTask.findUniqueOrThrow({ where: { id: "finished" } }))
				.finishedAt,
		).toEqual(finishedAt);
		expect(
			await raw.customerFollowTask.findUniqueOrThrow({
				where: { id: "follow-actor" },
			}),
		).toMatchObject({ status: "CANCELED", version: 2 });
		expect(
			await raw.customerMailReplyTask.findUniqueOrThrow({
				where: { id: "reply-actor" },
			}),
		).toMatchObject({ status: "CANCELED", version: 2 });
		expect(
			(
				await raw.customerFollowTask.findUniqueOrThrow({
					where: { id: "follow-second" },
				})
			).status,
		).toBe("PENDING");
		expect(
			(
				await raw.customerMailReplyTask.findUniqueOrThrow({
					where: { id: "reply-second" },
				})
			).status,
		).toBe("PENDING");
		await expect(service.list("actor", company.id)).rejects.toThrow();
		expect(
			await raw.accessAudit.count({ where: { targetId: company.id } }),
		).toBe(1);
		expect(
			await recordActionAllowed(raw, "actor", "company", company.id, "read"),
		).toBe(false);
		expect(
			await recordActionAllowed(raw, "second", "company", company.id, "read"),
		).toBe(true);
		await expect(
			service.exit("actor", { ...request, version: 1 }),
		).rejects.toThrow();
		await raw.accessRole.update({
			where: { id: "actor" },
			data: { grants: [{ resource: "company", action: "read", scope: "own" }] },
		});
		await expect(service.exit("actor", request)).rejects.toThrow();
		const removed = await service.exit(
			"manager",
			{
				companyId: company.id,
				version: 1,
				requestId: crypto.randomUUID(),
				targetUserId: "second",
			},
			"REMOVE",
		);
		expect(removed).toMatchObject({
			remaining: 0,
			ownerId: null,
			poolState: "PUBLIC",
			followingVersion: 2,
		});
		expect(
			(await raw.agentTask.findUniqueOrThrow({ where: { id: "pending-1" } }))
				.finishedAt,
		).not.toBeNull();
		expect(
			(await raw.agentTask.findUniqueOrThrow({ where: { id: "pending-2" } }))
				.finishedAt,
		).not.toBeNull();
		expect(
			(
				await raw.customerFollowTask.findUniqueOrThrow({
					where: { id: "follow-second" },
				})
			).status,
		).toBe("CANCELED");
		expect(
			(
				await raw.customerMailReplyTask.findUniqueOrThrow({
					where: { id: "reply-second" },
				})
			).status,
		).toBe("CANCELED");
		expect(
			await raw.customerFollower.count({ where: { companyId: company.id } }),
		).toBe(0);
		expect(
			await raw.customerPoolEvent.count({ where: { companyId: company.id } }),
		).toBe(1);
		expect(
			await recordActionAllowed(raw, "second", "company", company.id, "read"),
		).toBe(false);
		const solo = await raw.company.create({
			data: {
				name: "Last self",
				ownerId: "second",
				followingMembers: { create: { userId: "second" } },
			},
		});
		expect(
			await service.exit("second", {
				companyId: solo.id,
				version: 0,
				requestId: crypto.randomUUID(),
			}),
		).toMatchObject({ poolState: "PUBLIC", remaining: 0 });
		const rollback = await raw.company.create({
			data: {
				name: "Rollback",
				ownerId: "second",
				followingMembers: { create: { userId: "second" } },
			},
		});
		await raw.customerPoolEvent.create({
			data: {
				companyId: rollback.id,
				kind: "RELEASE",
				actorId: "manager",
				requestId: crypto.randomUUID(),
				requestHash: "0".repeat(64),
				settingsVersion: 1,
				poolVersion: 2,
			},
		});
		await expect(
			service.exit("second", {
				companyId: rollback.id,
				version: 0,
				requestId: crypto.randomUUID(),
			}),
		).rejects.toThrow();
		expect(
			await raw.company.findUniqueOrThrow({ where: { id: rollback.id } }),
		).toMatchObject({
			ownerId: "second",
			poolState: "PRIVATE",
			followingVersion: 0,
		});
		expect(
			await raw.customerFollower.count({ where: { companyId: rollback.id } }),
		).toBe(1);
		expect(
			await raw.accessAudit.count({ where: { targetId: rollback.id } }),
		).toBe(0);
		await raw.accessRole.update({
			where: { id: "actor" },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "company", action: "cancel_following", scope: "own" },
				],
			},
		});
		const auditRollback = await raw.company.create({
			data: {
				id: "rollback-audit",
				name: "Audit rollback",
				ownerId: "second",
				followingMembers: { create: { userId: "second" } },
			},
		});
		await raw.agentTask.create({
			data: {
				id: "rollback-agent",
				companyId: auditRollback.id,
				userId: "second",
				kind: "RESEARCH",
				reason: "Owned rollback",
				dueAt: new Date(),
			},
		});
		await raw.customerFollowTask.create({
			data: {
				id: "rollback-follow",
				ruleId: "follow-rule",
				companyId: auditRollback.id,
				executorId: "second",
				ruleVersion: 1,
				basisAt: new Date(),
				dueAt: new Date(),
				reminderAt: new Date(),
			},
		});
		await raw.$executeRawUnsafe(
			'ALTER TABLE "accessAudit" ADD CONSTRAINT "owned_exit_audit_check" CHECK ("targetId" <> \'rollback-audit\')',
		);
		try {
			await expect(
				service.exit("second", {
					companyId: auditRollback.id,
					version: 0,
					requestId: crypto.randomUUID(),
				}),
			).rejects.toThrow();
		} finally {
			await raw.$executeRawUnsafe(
				'ALTER TABLE "accessAudit" DROP CONSTRAINT "owned_exit_audit_check"',
			);
		}
		expect(
			await raw.company.findUniqueOrThrow({ where: { id: auditRollback.id } }),
		).toMatchObject({
			followingVersion: 0,
			poolState: "PRIVATE",
			ownerId: "second",
		});
		expect(
			await raw.customerFollower.count({
				where: { companyId: auditRollback.id },
			}),
		).toBe(1);
		expect(
			(
				await raw.agentTask.findUniqueOrThrow({
					where: { id: "rollback-agent" },
				})
			).finishedAt,
		).toBeNull();
		expect(
			await raw.customerFollowTask.findUniqueOrThrow({
				where: { id: "rollback-follow" },
			}),
		).toMatchObject({ status: "PENDING", version: 1 });
		expect(
			await raw.customerPoolEvent.count({
				where: { companyId: auditRollback.id },
			}),
		).toBe(0);
		const concurrent = await raw.company.create({
			data: {
				name: "Concurrent exits",
				ownerId: "actor",
				followingMembers: {
					create: [{ userId: "actor" }, { userId: "second" }],
				},
			},
		});
		const ids = ["actor", "second"];
		const outcomes = await Promise.allSettled(
			ids.map((id) =>
				service.exit(id, {
					companyId: concurrent.id,
					version: 0,
					requestId: crypto.randomUUID(),
				}),
			),
		);
		expect(outcomes.filter((item) => item.status === "fulfilled")).toHaveLength(
			1,
		);
		expect(outcomes.filter((item) => item.status === "rejected")).toHaveLength(
			1,
		);
		expect(
			await raw.customerFollower.count({ where: { companyId: concurrent.id } }),
		).toBe(1);
		const remainingUser = (
			await raw.customerFollower.findFirstOrThrow({
				where: { companyId: concurrent.id },
			})
		).userId;
		expect(
			await service.exit(remainingUser, {
				companyId: concurrent.id,
				version: 1,
				requestId: crypto.randomUUID(),
			}),
		).toMatchObject({ poolState: "PUBLIC", remaining: 0, followingVersion: 2 });
		expect(
			await raw.accessAudit.count({ where: { targetId: concurrent.id } }),
		).toBe(2);
	} finally {
		await raw.$disconnect();
	}
});
