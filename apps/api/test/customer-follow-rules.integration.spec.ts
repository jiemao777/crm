import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { type Db, db, type Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { customerConfiguredContactFacts } from "../src/companies/customer-follow-contact-facts";
import { CustomerFollowRulesService } from "../src/companies/customer-follow-rules.service";
import { CustomerFollowTaskBatchService } from "../src/companies/customer-follow-task-batch.service";
import { CustomerFollowTaskGenerationService } from "../src/companies/customer-follow-task-generation.service";
import { customerFollowTaskTargetWhere } from "../src/companies/customer-follow-task-query";
import { CustomerFollowTaskReconcileService } from "../src/companies/customer-follow-task-reconcile.service";
import { CustomerFollowTaskSettingsService } from "../src/companies/customer-follow-task-settings.service";
import { CustomerFollowTasksService } from "../src/companies/customer-follow-tasks.service";
import { customerConfiguredFollowUpFacts } from "../src/companies/customer-follow-up-facts";
import { customerLatestFollowUpFact } from "../src/companies/customer-follow-up-latest-fact";
import { customerPoolRuleCandidates } from "../src/companies/customer-pool-rule-candidates";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./support/owned-mail-database";

const target = new URL(process.env.DATABASE_URL ?? "");
requireOwnedCustomerDatabase();

test("SQL follow rule saves preserve separate sections and enforce fresh permissions", async () => {
	const actor = `follow-rules-${randomUUID()}`;
	const rollback = new Error("rollback follow rule fixtures");
	try {
		await db.$transaction(
			async (tx) => {
				await tx.organization.upsert({
					where: { id: WORKSPACE_ID },
					create: {
						id: WORKSPACE_ID,
						name: actor,
						slug: actor,
						createdAt: new Date(),
					},
					update: {},
				});
				await tx.user.create({
					data: { id: actor, name: actor, email: `${actor}@example.test` },
				});
				await tx.member.create({
					data: {
						id: actor,
						organizationId: WORKSPACE_ID,
						userId: actor,
						role: "member",
						createdAt: new Date(),
					},
				});
				await tx.accessPolicy.upsert({
					where: { id: WORKSPACE_ID },
					create: { id: WORKSPACE_ID, enabled: true },
					update: { enabled: true },
				});
				const grants = [
					{ resource: "settings", action: "read", scope: "all" },
					{ resource: "settings", action: "manage", scope: "all" },
					{ resource: "company", action: "read", scope: "own" },
				];
				await tx.accessRole.create({
					data: { id: actor, name: actor, grants },
				});
				await tx.accessMember.create({
					data: { userId: actor, roleIds: [actor] },
				});
				const database = {
					...tx,
					$transaction: (
						callback: (value: Prisma.TransactionClient) => Promise<unknown>,
					) => callback(tx),
				} as unknown as Db;
				const service = new CustomerFollowRulesService(database);
				const company = await tx.company.create({
					data: {
						name: actor,
						ownerId: actor,
						createdAt: new Date("2026-09-01T00:00:00Z"),
					},
				});
				const taskReadScope = await new AccessService(database).scope(
					actor,
					"company",
					"read",
				);
				for (const [operator, value, matches] of [
					["eq", "LEAD", true],
					["eq", "CUSTOMER", false],
					["ne", "CUSTOMER", true],
				] as const) {
					const selected = await tx.company.findMany({
						where: {
							AND: [
								taskReadScope,
								customerFollowTaskTargetWhere({
									mode: "AND",
									conditions: [{ field: "customerType", operator, value }],
								}),
							],
						},
						select: { id: true },
					});
					expect(selected.map((row) => row.id)).toEqual(
						matches ? [company.id] : [],
					);
				}
				for (const operator of [
					"in",
					"not_in",
					"is_empty",
					"is_not_empty",
				] as const) {
					const selected = await tx.company.findMany({
						where: {
							AND: [
								taskReadScope,
								customerFollowTaskTargetWhere({
									mode: "AND",
									conditions: [
										{
											field: "customerType",
											operator,
											value: null,
											...(operator === "in" || operator === "not_in"
												? { values: ["LEAD", "CUSTOMER"] }
												: {}),
										},
									],
								}),
							],
						},
						select: { id: true },
					});
					expect(selected.map((row) => row.id)).toEqual(
						operator === "in" || operator === "is_not_empty"
							? [company.id]
							: [],
					);
				}
				const matchingEmpty = async (
					field:
						| "customerStageId"
						| "customerLevel"
						| "website"
						| "country"
						| "leadSource"
						| "purchaseIntent"
						| "annualPurchaseBand",
					operator: "is_empty" | "is_not_empty",
				) =>
					(
						await tx.company.findMany({
							where: {
								AND: [
									taskReadScope,
									customerFollowTaskTargetWhere({
										mode: "AND",
										conditions: [{ field, operator, value: null }],
									}),
								],
							},
							select: { id: true },
						})
					).map((row) => row.id);
				await tx.company.update({
					where: { id: company.id },
					data: { customerStarRating: 3 },
				});
				for (const [operator, value, matches] of [
					["eq", "3", true],
					["ne", "3", false],
					["gt", "3", false],
					["gte", "3", true],
					["lt", "3", false],
					["lte", "3", true],
					["gt", "2", true],
					["lt", "4", true],
				] as const) {
					const selected = await tx.company.findMany({
						where: {
							AND: [
								taskReadScope,
								customerFollowTaskTargetWhere({
									mode: "AND",
									conditions: [
										{ field: "customerStarRating", operator, value },
									],
								}),
							],
						},
						select: { id: true },
					});
					expect(selected.map((row) => row.id)).toEqual(
						matches ? [company.id] : [],
					);
				}
				await tx.company.update({
					where: { id: company.id },
					data: { customerStarRating: null },
				});
				expect(await matchingEmpty("customerStageId", "is_empty")).toEqual([
					company.id,
				]);
				for (const [field, value] of [
					["purchaseIntent", "HIGH"],
					["annualPurchaseBand", "USD_1K_TO_5K"],
				] as const) {
					expect(await matchingEmpty(field, "is_empty")).toEqual([company.id]);
					await tx.company.update({
						where: { id: company.id },
						data: { [field]: value },
					});
					expect(await matchingEmpty(field, "is_not_empty")).toEqual([
						company.id,
					]);
					for (const operator of ["eq", "ne", "in", "not_in"] as const) {
						const matches = await tx.company.findMany({
							where: {
								AND: [
									taskReadScope,
									customerFollowTaskTargetWhere({
										mode: "AND",
										conditions: [
											{
												field,
												operator,
												value:
													operator === "in" || operator === "not_in"
														? null
														: value,
												...(operator === "in" || operator === "not_in"
													? { values: [value] }
													: {}),
											},
										],
									}),
								],
							},
							select: { id: true },
						});
						expect(matches.map((row) => row.id)).toEqual(
							operator === "eq" || operator === "in" ? [company.id] : [],
						);
					}
					await tx.company.update({
						where: { id: company.id },
						data: { [field]: null },
					});
				}
				expect(await matchingEmpty("customerStageId", "is_not_empty")).toEqual(
					[],
				);
				expect(await matchingEmpty("customerLevel", "is_empty")).toEqual([
					company.id,
				]);
				await tx.company.update({
					where: { id: company.id },
					data: { customerLevel: "A" },
				});
				expect(await matchingEmpty("customerLevel", "is_empty")).toEqual([]);
				expect(await matchingEmpty("customerLevel", "is_not_empty")).toEqual([
					company.id,
				]);
				await tx.company.update({
					where: { id: company.id },
					data: { customerLevel: null },
				});
				const deal = await tx.deal.create({
					data: { name: actor, companyId: company.id, ownerId: actor },
				});
				await tx.company.create({
					data: {
						name: `${actor}-outside-scope`,
						ownerId: null,
						createdAt: new Date("2026-09-01T00:00:00Z"),
					},
				});
				const at = new Date("2026-10-08T12:00:00Z");
				await tx.company.update({
					where: { id: company.id },
					data: { website: "https://task-condition.example" },
				});
				for (const operator of ["contains", "not_contains"] as const) {
					const matches = await tx.company.findMany({
						where: {
							AND: [
								taskReadScope,
								customerFollowTaskTargetWhere({
									mode: "AND",
									conditions: [
										{ field: "website", operator, value: "condition.example" },
									],
								}),
							],
						},
						select: { id: true },
					});
					expect(matches.map((row) => row.id)).toEqual(
						operator === "contains" ? [company.id] : [],
					);
				}
				await tx.company.update({
					where: { id: company.id },
					data: { website: null },
				});
				for (const field of ["website", "country", "leadSource"] as const) {
					expect(await matchingEmpty(field, "is_empty")).toEqual([company.id]);
					await tx.company.update({
						where: { id: company.id },
						data: { [field]: "task-condition-fixture" },
					});
					if (field !== "website") {
						for (const operator of ["in", "not_in"] as const) {
							const matches = await tx.company.findMany({
								where: {
									AND: [
										taskReadScope,
										customerFollowTaskTargetWhere({
											mode: "AND",
											conditions: [
												{
													field,
													operator,
													value: null,
													values: ["task-condition-fixture", "other"],
												},
											],
										}),
									],
								},
								select: { id: true },
							});
							expect(matches.map((row) => row.id)).toEqual(
								operator === "in" ? [company.id] : [],
							);
						}
					}
					expect(await matchingEmpty(field, "is_empty")).toEqual([]);
					expect(await matchingEmpty(field, "is_not_empty")).toEqual([
						company.id,
					]);
					for (const operator of ["eq", "ne"] as const) {
						const matches = await tx.company.findMany({
							where: {
								AND: [
									taskReadScope,
									customerFollowTaskTargetWhere({
										mode: "AND",
										conditions: [
											{ field, operator, value: "task-condition-fixture" },
										],
									}),
								],
							},
							select: { id: true },
						});
						expect(matches.map((row) => row.id)).toEqual(
							operator === "eq" ? [company.id] : [],
						);
					}
					await tx.company.update({
						where: { id: company.id },
						data: { [field]: null },
					});
				}
				expect(await matchingEmpty("customerStageId", "is_empty")).toEqual([
					company.id,
				]);
				expect(await matchingEmpty("customerLevel", "is_empty")).toEqual([
					company.id,
				]);
				const thread = await tx.emailThread.create({
					data: {
						rootMessageId: actor,
						dealId: deal.id,
						firstMessageAt: at,
						lastMessageAt: at,
					},
				});
				await tx.emailMessage.create({
					data: {
						threadId: thread.id,
						rfcMessageId: actor,
						direction: "INBOUND",
						fromEmail: "buyer@example.test",
						recipients: [],
						sentAt: at,
					},
				});
				const query = (
					events: Parameters<typeof customerConfiguredContactFacts>[0],
					since = new Date("2026-10-01T00:00:00Z"),
				) =>
					tx.company.count({
						where: {
							AND: [
								{ id: company.id },
								customerConfiguredContactFacts(
									events,
									since,
									new Date("2026-10-09T00:00:00Z"),
								).where,
							],
						},
					});
				expect(await query(["refer_receive_mail"])).toBe(1);
				expect(await query(["refer_send_mail"])).toBe(0);
				expect(
					await query(["refer_receive_mail"], new Date("2026-10-09T00:00:00Z")),
				).toBe(0);
				expect(await query([])).toBe(0);
				const followUpQuery = (
					events: Parameters<typeof customerConfiguredFollowUpFacts>[0],
				) =>
					tx.company.count({
						where: {
							AND: [
								{ id: company.id },
								customerConfiguredFollowUpFacts(
									events,
									new Date("2026-10-01T00:00:00Z"),
									new Date("2026-10-09T00:00:00Z"),
								).where,
							],
						},
					});
				expect(await followUpQuery(["refer_follow_send_mail"])).toBe(0);
				const followUp = await tx.activity.create({
					data: {
						companyId: company.id,
						createdById: actor,
						type: "TASK",
						subject: "Isolated task",
						createdAt: at,
					},
				});
				expect(await followUpQuery(["refer_follow_remark"])).toBe(0);
				await tx.activity.update({
					where: { id: followUp.id },
					data: { type: "NOTE" },
				});
				expect(await followUpQuery(["refer_follow_remark"])).toBe(1);
				const document = await tx.customerDocument.create({
					data: {
						companyId: company.id,
						name: "isolated.txt",
						contentType: "text/plain",
						byteSize: 0n,
						sha256: "0".repeat(64),
						storageKey: randomUUID(),
						uploadedById: actor,
						status: "PENDING",
						createdAt: at,
					},
				});
				expect(await query(["refer_upload_company_file"])).toBe(0);
				await tx.customerDocument.update({
					where: { id: document.id },
					data: { status: "READY" },
				});
				expect(await query(["refer_upload_company_file"])).toBe(1);
				await tx.customerDocument.update({
					where: { id: document.id },
					data: { status: "DELETED", deletedAt: new Date() },
				});
				expect(await query(["refer_upload_company_file"])).toBe(1);
				expect(
					await query(
						["refer_upload_company_file"],
						new Date("2026-10-09T00:00:00Z"),
					),
				).toBe(0);
				const draft = await tx.emailDraft.create({
					data: { userId: actor, threadId: thread.id, to: [], cc: [], bcc: [] },
				});
				const bulk = await tx.mailBulkJob.create({
					data: { userId: actor, sourceDraftId: draft.id, subject: actor },
				});
				await tx.mailSendJob.create({
					data: {
						userId: actor,
						draftId: draft.id,
						bulkId: bulk.id,
						scheduledAt: at,
						contentVersion: actor,
						attachmentIds: [],
						expectedSender: "sender@example.test",
						permissions: {},
					},
				});
				const attempt = await tx.emailSendAttempt.create({
					data: {
						id: randomUUID(),
						userId: actor,
						draftId: draft.id,
						messageId: `${actor}-bulk`,
						snapshot: {},
						outcome: "ACCEPTED",
						accepted: ["buyer@example.test"],
						finishedAt: at,
					},
				});
				expect(await query(["refer_edm"])).toBe(1);
				await tx.emailSendAttempt.update({
					where: { id: attempt.id },
					data: { outcome: "UNKNOWN" },
				});
				expect(await query(["refer_edm"])).toBe(0);
				await tx.emailSendAttempt.update({
					where: { id: attempt.id },
					data: {
						outcome: "ACCEPTED",
						finishedAt: new Date("2026-09-01T00:00:00Z"),
					},
				});
				expect(await query(["refer_edm"])).toBe(0);
				expect(await service.read(actor)).toEqual({
					contact: null,
					followUp: null,
				});
				await service.save(actor, {
					section: "CONTACT",
					version: 1,
					events: ["refer_send_mail"],
				});
				await service.save(actor, {
					section: "FOLLOW_UP",
					version: 1,
					events: ["refer_follow_remark"],
				});
				await service.save(actor, {
					section: "CONTACT",
					version: 1,
					events: ["refer_receive_mail"],
				});
				expect((await service.read(actor)).contact).toMatchObject({
					version: 2,
					events: ["refer_receive_mail"],
				});
				expect((await service.read(actor)).followUp).toMatchObject({
					version: 1,
					events: ["refer_follow_remark"],
				});
				const rule = await tx.customerPoolRule.create({
					data: {
						name: actor,
						createdById: actor,
						enabled: true,
						configuredById: actor,
						target: { kind: "STAGE", stageId: null },
						condition: "NO_CONTACT",
						days: 7,
						startsAt: new Date("2026-09-01T00:00:00Z"),
					},
				});
				const now = new Date("2026-10-09T00:00:00Z");
				expect(
					(await customerPoolRuleCandidates(database, rule.id, now)).candidates,
				).toEqual([]);
				await tx.customerFollowRuleSettings.update({
					where: { section: "CONTACT" },
					data: { events: ["refer_send_mail"] },
				});
				expect(
					(
						await customerPoolRuleCandidates(database, rule.id, now)
					).candidates.map((row) => row.id),
				).toEqual([company.id]);
				await tx.customerPoolWhitelist.create({ data: { userId: actor } });
				expect(
					(await customerPoolRuleCandidates(database, rule.id, now)).candidates,
				).toEqual([]);
				await tx.customerPoolWhitelist.delete({ where: { userId: actor } });
				await tx.customerFollowRuleSettings.update({
					where: { section: "CONTACT" },
					data: { events: ["refer_contact_send_message"] },
				});
				await expect(
					customerPoolRuleCandidates(database, rule.id, now),
				).rejects.toThrow("尚未接入");
				await tx.customerFollowRuleSettings.update({
					where: { section: "CONTACT" },
					data: { events: ["refer_receive_mail"] },
				});
				await expect(
					service.save(actor, { section: "CONTACT", version: 1, events: [] }),
				).rejects.toThrow("已变更");
				expect(await tx.accessAudit.count({ where: { actorId: actor } })).toBe(
					3,
				);
				await tx.accessRole.update({
					where: { id: actor },
					data: { grants: grants.filter((grant) => grant.action === "read") },
				});
				await expect(
					service.save(actor, { section: "CONTACT", version: 2, events: [] }),
				).rejects.toThrow("权限");
				expect((await service.read(actor)).contact?.version).toBe(2);
				await tx.accessRole.update({
					where: { id: actor },
					data: { grants: [] },
				});
				await expect(service.read(actor)).rejects.toThrow("权限");
				await tx.accessRole.update({ where: { id: actor }, data: { grants } });
				await tx.user.update({
					where: { id: actor },
					data: { disabledAt: new Date() },
				});
				await expect(
					service.save(actor, { section: "CONTACT", version: 2, events: [] }),
				).rejects.toThrow("停用");
				expect(await tx.accessAudit.count({ where: { actorId: actor } })).toBe(
					3,
				);
				await tx.user.update({
					where: { id: actor },
					data: { disabledAt: null },
				});
				const tasks = new CustomerFollowTaskSettingsService(database);
				const taskInput = {
					mode: "create" as const,
					name: "询盘客户跟进",
					description: "隔离验收",
					enabled: true,
					taskType: "FOLLOW_CUSTOMER" as const,
					executors: { mode: "ROLE" as const, roleIds: [actor] },
					target: { mode: "ALL" as const },
					days: 30,
					reminderDays: 3,
				};
				await expect(
					tasks.save(actor, {
						...taskInput,
						executors: { mode: "ROLE", roleIds: ["missing-role"] },
					}),
				).rejects.toThrow("角色已删除");
				const taskRule = await tasks.save(actor, taskInput);
				const sourceNames = ["lead", "customer", "disabled", "deal"].map(
					(kind) => `${actor}-${kind}-source`,
				);
				await tx.customerSource.createMany({
					data: [
						{
							id: sourceNames[0],
							name: sourceNames[0] ?? "",
							normalizedName: sourceNames[0] ?? "",
							targets: ["LEAD"],
							enabled: true,
							createdById: actor,
						},
						{
							id: sourceNames[1],
							name: sourceNames[1] ?? "",
							normalizedName: sourceNames[1] ?? "",
							targets: ["CUSTOMER"],
							enabled: true,
							createdById: actor,
						},
						{
							id: sourceNames[2],
							name: sourceNames[2] ?? "",
							normalizedName: sourceNames[2] ?? "",
							targets: ["CUSTOMER"],
							enabled: false,
							createdById: actor,
						},
						{
							id: sourceNames[3],
							name: sourceNames[3] ?? "",
							normalizedName: sourceNames[3] ?? "",
							targets: ["DEAL"],
							enabled: true,
							createdById: actor,
						},
					],
				});
				const sourceOptions = (await tasks.options(actor)).sources;
				expect(sourceOptions.configured).toBe(true);
				for (const name of sourceNames.slice(0, 2))
					expect(sourceOptions.rows).toContainEqual({ name });
				for (const name of sourceNames.slice(2))
					expect(sourceOptions.rows).not.toContainEqual({ name });
				await tx.customerSource.deleteMany({
					where: { name: { in: sourceNames } },
				});
				const collectionTarget = {
					mode: "CUSTOM" as const,
					expression: "1 AND (2 OR 3)",
					conditions: [
						{
							field: "website" as const,
							operator: "contains" as const,
							value: "example",
						},
						{
							field: "country" as const,
							operator: "in" as const,
							value: null,
							values: ["China", "Germany"],
						},
						{
							field: "leadSource" as const,
							operator: "is_empty" as const,
							value: null,
						},
					],
				};
				const persistedConditionRule = await tasks.save(actor, {
					...taskInput,
					name: `${actor}-collection-rule`,
					target: collectionTarget,
				});
				expect(persistedConditionRule.target).toEqual(collectionTarget);
				await tx.customerFollowTaskRule.update({
					where: { id: persistedConditionRule.id },
					data: { target: { mode: "UNKNOWN_LEGACY_TARGET" } },
				});
				const invalidRows = (
					await tasks.list(actor, { q: `${actor}-collection-rule` })
				).rows;
				const invalidReminders = await new CustomerFollowTasksService(
					database,
				).reminders(actor, new Date("2026-10-09T00:00:00Z"));
				expect(
					invalidReminders.rows.some(
						(row) => row.rule.id === persistedConditionRule.id,
					),
				).toBe(false);
				expect(
					invalidRows.map((row) => ({
						target: row.target,
						invalid: row.targetInvalid,
					})),
				).toEqual([{ target: null, invalid: true }]);
				await tx.customerFollowTaskRule.update({
					where: { id: persistedConditionRule.id },
					data: { target: collectionTarget },
				});
				expect(
					(await tasks.list(actor, { q: `${actor}-collection-rule` })).rows.map(
						(row) => row.target,
					),
				).toEqual([collectionTarget]);
				const pendingConditionTask = await tx.customerFollowTask.create({
					data: {
						ruleId: persistedConditionRule.id,
						companyId: company.id,
						executorId: actor,
						ruleVersion: persistedConditionRule.version,
						basisAt: new Date("2026-10-01T00:00:00Z"),
						dueAt: new Date("2026-10-31T00:00:00Z"),
						reminderAt: new Date("2026-10-28T00:00:00Z"),
					},
				});
				await tx.customerFollowTaskRule.update({
					where: { id: persistedConditionRule.id },
					data: { target: { mode: "UNKNOWN_LEGACY_TARGET" } },
				});
				const replacedConditions = await tasks.save(actor, {
					...taskInput,
					mode: "update",
					id: persistedConditionRule.id,
					version: persistedConditionRule.version,
					target: {
						mode: "AND",
						conditions: [{ field: "country", operator: "eq", value: "China" }],
					},
				});
				expect(replacedConditions.target).toEqual({
					mode: "AND",
					conditions: [{ field: "country", operator: "eq", value: "China" }],
				});
				expect(
					(
						await tx.customerFollowTask.findUniqueOrThrow({
							where: { id: pendingConditionTask.id },
						})
					).status,
				).toBe("CANCELED");
				await expect(
					tasks.save(actor, {
						...taskInput,
						mode: "update",
						id: persistedConditionRule.id,
						version: persistedConditionRule.version,
						target: collectionTarget,
					}),
				).rejects.toThrow("已变更");
				await tx.customerFollowTask.delete({
					where: { id: pendingConditionTask.id },
				});
				await tx.customerFollowTaskRule.delete({
					where: { id: persistedConditionRule.id },
				});
				await tx.accessAudit.deleteMany({
					where: { targetId: persistedConditionRule.id },
				});
				expect((await tasks.options(actor)).members).toContainEqual({
					id: actor,
					name: actor,
				});
				await expect(
					tasks.save(actor, {
						...taskInput,
						executors: { mode: "MEMBER", memberIds: ["missing-member"] },
					}),
				).rejects.toThrow("同事");
				const memberRule = await tasks.save(actor, {
					...taskInput,
					name: "隔离同事任务",
					executors: { mode: "MEMBER", memberIds: [actor] },
				});
				expect(memberRule.executorMode).toBe("MEMBER");
				expect(memberRule.roleIds).toEqual([]);
				const colleagueId = `${actor}-colleague`;
				await tx.user.create({
					data: {
						id: colleagueId,
						name: "隔离同事",
						email: `${colleagueId}@example.test`,
						disabledAt: new Date(),
					},
				});
				await tx.member.create({
					data: {
						id: colleagueId,
						organizationId: WORKSPACE_ID,
						userId: colleagueId,
						role: "member",
						createdAt: new Date(),
					},
				});
				await tx.accessMember.create({
					data: { userId: colleagueId, roleIds: [actor] },
				});
				const colleagueInput = {
					...taskInput,
					name: "隔离失效成员规则",
					executors: { mode: "MEMBER" as const, memberIds: [colleagueId] },
				};
				expect(
					(await tasks.options(actor)).members.some(
						(member) => member.id === colleagueId,
					),
				).toBe(false);
				await expect(tasks.save(actor, colleagueInput)).rejects.toThrow("同事");
				await tx.user.update({
					where: { id: colleagueId },
					data: { disabledAt: null },
				});
				expect((await tasks.options(actor)).members).toContainEqual({
					id: colleagueId,
					name: "隔离同事",
				});
				const colleagueRule = await tasks.save(actor, colleagueInput);
				let changedAssignmentRule = await tasks.save(actor, taskInput);
				for (const memberIds of [[actor, colleagueId], [colleagueId]]) {
					const pending = await tx.customerFollowTask.create({
						data: {
							ruleId: changedAssignmentRule.id,
							companyId: company.id,
							executorId: actor,
							ruleVersion: changedAssignmentRule.version,
							basisAt: new Date("2026-10-01T00:00:00Z"),
							dueAt: new Date("2026-10-31T00:00:00Z"),
							reminderAt: new Date("2026-10-28T00:00:00Z"),
						},
					});
					changedAssignmentRule = await tasks.save(actor, {
						...taskInput,
						mode: "update",
						id: changedAssignmentRule.id,
						version: changedAssignmentRule.version,
						executors: { mode: "MEMBER", memberIds },
					});
					expect(
						await tx.customerFollowTask.findUniqueOrThrow({
							where: { id: pending.id },
							select: { status: true },
						}),
					).toEqual({ status: "CANCELED" });
				}
				await tx.customerFollowTask.deleteMany({
					where: { ruleId: changedAssignmentRule.id },
				});
				await tx.customerFollowTaskRule.delete({
					where: { id: changedAssignmentRule.id },
				});
				await tx.accessAudit.deleteMany({
					where: { targetId: changedAssignmentRule.id },
				});
				const colleagueGenerator = new CustomerFollowTaskGenerationService(
					database,
				);
				const colleaguePending = await tx.customerFollowTask.create({
					data: {
						ruleId: colleagueRule.id,
						companyId: company.id,
						executorId: colleagueId,
						ruleVersion: 1,
						basisAt: new Date("2026-10-01T00:00:00Z"),
						dueAt: new Date("2026-10-31T00:00:00Z"),
						reminderAt: new Date("2026-10-28T00:00:00Z"),
					},
				});
				expect(
					await colleagueGenerator.generate(
						colleagueRule.id,
						company.id,
						colleagueId,
						new Date("2026-10-09T00:00:00Z"),
					),
				).toMatchObject({
					created: false,
					reason: "CUSTOMER_SCOPE_OR_TARGET_CHANGED",
				});
				await tx.user.update({
					where: { id: colleagueId },
					data: { disabledAt: new Date() },
				});
				expect(
					await new CustomerFollowTaskReconcileService(database).reconcile(
						colleaguePending.id,
						new Date("2026-10-09T00:00:00Z"),
					),
				).toMatchObject({ changed: true, status: "CANCELED" });
				expect(
					await colleagueGenerator.generate(
						colleagueRule.id,
						company.id,
						colleagueId,
						new Date("2026-10-09T00:00:00Z"),
					),
				).toMatchObject({
					created: false,
					reason: "MEMBER_OR_PERMISSION_UNAVAILABLE",
				});
				await tx.user.update({
					where: { id: colleagueId },
					data: { disabledAt: null },
				});
				await tx.member.delete({ where: { id: colleagueId } });
				expect(
					(await tasks.options(actor)).members.some(
						(member) => member.id === colleagueId,
					),
				).toBe(false);
				await expect(tasks.save(actor, colleagueInput)).rejects.toThrow("同事");
				expect(
					await colleagueGenerator.generate(
						colleagueRule.id,
						company.id,
						colleagueId,
						new Date("2026-10-09T00:00:00Z"),
					),
				).toMatchObject({
					created: false,
					reason: "MEMBER_OR_PERMISSION_UNAVAILABLE",
				});
				await tx.customerFollowTask.delete({
					where: { id: colleaguePending.id },
				});
				await tx.customerFollowTaskRule.delete({
					where: { id: colleagueRule.id },
				});
				await tx.accessAudit.deleteMany({
					where: { targetId: colleagueRule.id },
				});
				await tx.user.delete({ where: { id: colleagueId } });
				const memberGenerator = new CustomerFollowTaskGenerationService(
					database,
				);
				const memberGenerated = await memberGenerator.generate(
					memberRule.id,
					company.id,
					actor,
					new Date("2026-10-09T00:00:00Z"),
				);
				expect(memberGenerated.created).toBe(true);
				if (!memberGenerated.taskId) throw new Error("Missing member task");
				const memberTasks = new CustomerFollowTasksService(database);
				expect(
					(
						await memberTasks.reminders(actor, new Date("2026-11-09T00:00:00Z"))
					).rows.some((row) => row.id === memberGenerated.taskId),
				).toBe(true);
				await tx.customerFollowTaskRule.update({
					where: { id: memberRule.id },
					data: { memberIds: ["not-the-executor"] },
				});
				expect(
					await memberGenerator.generate(
						memberRule.id,
						company.id,
						actor,
						new Date("2026-10-09T00:00:00Z"),
					),
				).toMatchObject({
					created: false,
					reason: "EXECUTOR_MEMBER_UNAVAILABLE",
				});
				expect(
					(
						await memberTasks.reminders(actor, new Date("2026-11-09T00:00:00Z"))
					).rows.some((row) => row.id === memberGenerated.taskId),
				).toBe(false);
				const memberReconcile = new CustomerFollowTaskReconcileService(
					database,
				);
				expect(
					await memberReconcile.reconcile(
						memberGenerated.taskId,
						new Date("2026-10-09T00:00:00Z"),
					),
				).toMatchObject({ changed: true, status: "CANCELED" });
				await tx.customerFollowTask.deleteMany({
					where: { ruleId: memberRule.id },
				});
				await tx.customerFollowTaskRule.delete({
					where: { id: memberRule.id },
				});
				await tx.accessAudit.deleteMany({ where: { targetId: memberRule.id } });
				expect((await tasks.list(actor, {})).rows[0]?.creator).toEqual({
					id: actor,
					name: actor,
				});
				await tx.customerFollowTaskRule.update({
					where: { id: taskRule.id },
					data: { description: "SearchCase" },
				});
				expect(
					(await tasks.list(actor, { q: "searchcase" })).rows.map(
						(row) => row.id,
					),
				).toEqual([taskRule.id]);
				await tx.customerFollowTaskRule.update({
					where: { id: taskRule.id },
					data: { description: taskInput.description },
				});
				expect(
					(await tasks.list(actor, { q: "  询盘客户  " })).rows.map(
						(row) => row.id,
					),
				).toEqual([taskRule.id]);
				expect(
					(await tasks.list(actor, { q: "隔离验收" })).rows.map(
						(row) => row.id,
					),
				).toEqual([taskRule.id]);
				expect(
					(await tasks.list(actor, { q: `${actor}-no-match` })).total,
				).toBe(0);
				await tx.accessRole.update({
					where: { id: actor },
					data: {
						grants: grants.filter((grant) => grant.resource !== "settings"),
					},
				});
				await expect(tasks.list(actor, { q: "隔离验收" })).rejects.toThrow(
					"权限",
				);
				await tx.accessRole.update({ where: { id: actor }, data: { grants } });
				await tx.emailMessage.updateMany({
					where: { threadId: thread.id },
					data: {
						direction: "OUTBOUND",
						sentAt: new Date("2026-10-08T18:00:00Z"),
					},
				});
				expect(
					await customerLatestFollowUpFact(
						tx,
						company.id,
						{ ownerId: actor },
						["refer_follow_send_mail", "refer_follow_remark"],
						new Date("2026-10-09T00:00:00Z"),
					),
				).toMatchObject({
					source: "refer_follow_send_mail",
					at: new Date("2026-10-08T18:00:00Z"),
				});
				expect(
					await customerLatestFollowUpFact(
						tx,
						company.id,
						{ ownerId: actor },
						["refer_follow_send_mail", "refer_follow_remark"],
						new Date("2026-10-07T00:00:00Z"),
					),
				).toBeNull();
				await tx.emailMessage.updateMany({
					where: { threadId: thread.id },
					data: { direction: "INBOUND", sentAt: at },
				});
				expect(
					await customerLatestFollowUpFact(
						tx,
						company.id,
						{ ownerId: actor },
						["refer_follow_send_mail"],
						new Date("2026-10-09T00:00:00Z"),
					),
				).toBeNull();
				expect(
					await customerLatestFollowUpFact(
						tx,
						company.id,
						{ ownerId: actor },
						["refer_follow_remark"],
						new Date("2026-10-09T00:00:00Z"),
					),
				).toMatchObject({
					source: "refer_follow_remark",
					recordId: followUp.id,
					at: followUp.createdAt,
				});
				await expect(
					customerLatestFollowUpFact(
						tx,
						company.id,
						{ ownerId: "another-user" },
						["refer_follow_remark"],
						new Date("2026-10-09T00:00:00Z"),
					),
				).rejects.toThrow("读取权限");
				await expect(
					customerLatestFollowUpFact(
						tx,
						company.id,
						{ ownerId: actor },
						["refer_follow_edm"],
						new Date("2026-10-09T00:00:00Z"),
					),
				).rejects.toThrow("尚未接入");
				expect((await tasks.options(actor)).roles).toContainEqual({
					id: actor,
					name: actor,
				});
				await expect(
					tasks.save(actor, {
						...taskInput,
						target: {
							mode: "AND",
							conditions: [
								{
									field: "customerStageId",
									operator: "eq",
									value: "missing-stage",
								},
							],
						},
					}),
				).rejects.toThrow("阶段已删除");
				expect((await tasks.list(actor, {})).total).toBe(1);
				const pending = await tx.customerFollowTask.create({
					data: {
						ruleId: taskRule.id,
						companyId: company.id,
						executorId: actor,
						ruleVersion: 1,
						basisAt: new Date("2026-10-01T00:00:00Z"),
						dueAt: new Date("2026-10-31T00:00:00Z"),
						reminderAt: new Date("2026-10-28T00:00:00Z"),
					},
				});
				const completed = await tx.customerFollowTask.create({
					data: {
						ruleId: taskRule.id,
						companyId: company.id,
						executorId: actor,
						ruleVersion: 1,
						basisAt: new Date("2026-09-01T00:00:00Z"),
						dueAt: new Date("2026-10-01T00:00:00Z"),
						reminderAt: new Date("2026-09-28T00:00:00Z"),
						status: "COMPLETED",
						completedAt: new Date("2026-09-02T00:00:00Z"),
						completionSource: "refer_follow_remark",
					},
				});
				const taskList = new CustomerFollowTasksService(database);
				expect(
					(await taskList.reminders(actor, new Date("2026-10-27T00:00:00Z")))
						.total,
				).toBe(0);
				expect(
					(
						await taskList.reminders(actor, new Date("2026-10-29T00:00:00Z"))
					).rows.map((row) => row.id),
				).toEqual([pending.id]);
				const currentTasks = await taskList.list(actor, {});
				expect(currentTasks.total).toBe(2);
				expect(currentTasks.executor).toEqual({ id: actor, name: actor });
				expect(currentTasks.followUpStatus).toBe("AVAILABLE");
				expect(currentTasks.rows[0]?.latestFollowUp).toEqual({
					source: "refer_follow_remark",
					at: followUp.createdAt,
				});
				await tx.customerFollowRuleSettings.update({
					where: { section: "FOLLOW_UP" },
					data: { events: ["refer_follow_edm"] },
				});
				const unavailableTasks = await taskList.list(actor, {});
				expect(unavailableTasks.followUpStatus).toBe("UNAVAILABLE");
				expect(
					unavailableTasks.rows.every((row) => row.latestFollowUp === null),
				).toBe(true);
				expect(unavailableTasks.total).toBe(2);
				await tx.customerFollowRuleSettings.update({
					where: { section: "FOLLOW_UP" },
					data: { events: ["refer_follow_remark"] },
				});
				expect(currentTasks.rows[0]?.company?.lastActivityAt).toBeNull();
				const latestActivityAt = new Date("2026-10-08T16:15:00Z");
				await tx.company.update({
					where: { id: company.id },
					data: { lastActivityAt: latestActivityAt },
				});
				expect(
					(await taskList.list(actor, {})).rows[0]?.company?.lastActivityAt,
				).toEqual(latestActivityAt);
				expect((await taskList.list(actor, {})).rows[0]?.basisAt).toEqual(
					currentTasks.rows[0]?.basisAt,
				);
				await tx.user.update({
					where: { id: actor },
					data: { name: "isolated renamed executor" },
				});
				expect((await taskList.list(actor, {})).executor?.name).toBe(
					"isolated renamed executor",
				);
				const otherExecutorTask = await tx.customerFollowTask.create({
					data: {
						ruleId: taskRule.id,
						companyId: company.id,
						executorId: `${actor}-other`,
						ruleVersion: 1,
						basisAt: pending.basisAt,
						dueAt: pending.dueAt,
						reminderAt: pending.reminderAt,
					},
				});
				expect(
					(await taskList.list(actor, {})).rows.some(
						(row) => row.id === otherExecutorTask.id,
					),
				).toBe(false);
				await tx.customerFollowTask.delete({
					where: { id: otherExecutorTask.id },
				});
				await tx.accessRole.update({
					where: { id: actor },
					data: {
						grants: grants.filter(
							(grant) =>
								grant.resource !== "company" || grant.action !== "read",
						),
					},
				});
				await expect(taskList.list(actor, {})).rejects.toThrow("权限");
				await tx.accessRole.update({ where: { id: actor }, data: { grants } });
				await tx.user.update({
					where: { id: actor },
					data: { disabledAt: new Date() },
				});
				await expect(taskList.list(actor, {})).rejects.toThrow("停用");
				await tx.user.update({
					where: { id: actor },
					data: { disabledAt: null, name: actor },
				});
				expect(
					(await taskList.list(actor, { status: "COMPLETED" })).rows.map(
						(row) => row.id,
					),
				).toEqual([completed.id]);
				await tx.customerFollowTask.create({
					data: {
						ruleId: taskRule.id,
						companyId: company.id,
						executorId: "another-executor",
						ruleVersion: 1,
						basisAt: pending.basisAt,
						dueAt: pending.dueAt,
						reminderAt: pending.reminderAt,
					},
				});
				expect((await taskList.list(actor, {})).total).toBe(2);
				await tx.company.update({
					where: { id: company.id },
					data: { ownerId: null },
				});
				expect((await taskList.list(actor, {})).total).toBe(0);
				expect(
					(await taskList.reminders(actor, new Date("2026-10-29T00:00:00Z")))
						.total,
				).toBe(0);
				await tx.company.update({
					where: { id: company.id },
					data: { ownerId: actor },
				});
				await expect(
					tasks.delete(actor, { id: taskRule.id, version: 2 }),
				).rejects.toThrow("已变更");
				await tx.accessRole.update({
					where: { id: actor },
					data: { grants: grants.filter((grant) => grant.action === "read") },
				});
				await expect(
					tasks.delete(actor, { id: taskRule.id, version: 1 }),
				).rejects.toThrow("权限");
				await tx.accessRole.update({ where: { id: actor }, data: { grants } });
				expect(
					await tasks.delete(actor, { id: taskRule.id, version: 1 }),
				).toEqual({ deleted: true, canceledTasks: 2 });
				expect(
					await tx.customerFollowTask.findUnique({ where: { id: pending.id } }),
				).toMatchObject({ status: "CANCELED", version: 2 });
				expect(
					await tx.customerFollowTask.findUnique({
						where: { id: completed.id },
					}),
				).toMatchObject({ status: "COMPLETED", version: 1 });
				expect((await tasks.list(actor, {})).total).toBe(0);
				expect(
					await tx.accessAudit.count({
						where: {
							actorId: actor,
							action: { startsWith: "customer_follow_task_rule." },
						},
					}),
				).toBe(2);
				const secondRule = await tasks.save(actor, taskInput);
				const secondTask = await tx.customerFollowTask.create({
					data: {
						ruleId: secondRule.id,
						companyId: company.id,
						executorId: actor,
						ruleVersion: 1,
						basisAt: pending.basisAt,
						dueAt: pending.dueAt,
						reminderAt: pending.reminderAt,
					},
				});
				await tasks.save(actor, {
					...taskInput,
					mode: "update",
					id: secondRule.id,
					version: 1,
					name: "重命名规则",
				});
				expect(
					await tx.customerFollowTask.findUnique({
						where: { id: secondTask.id },
					}),
				).toMatchObject({ status: "PENDING", version: 1 });
				await tasks.save(actor, {
					...taskInput,
					mode: "update",
					id: secondRule.id,
					version: 2,
					enabled: false,
				});
				expect(
					await tx.customerFollowTask.findUnique({
						where: { id: secondTask.id },
					}),
				).toMatchObject({ status: "CANCELED", version: 2 });
				expect(
					await tx.accessAudit.findFirst({
						where: {
							actorId: actor,
							targetId: secondRule.id,
							action: "customer_follow_task_rule.save",
						},
						orderBy: { createdAt: "desc" },
					}),
				).toMatchObject({ after: { enabled: false, canceledTasks: 1 } });
				const thirdRule = await tasks.save(actor, taskInput);
				const generator = new CustomerFollowTaskGenerationService(database);
				const batch = new CustomerFollowTaskBatchService(database, generator);
				const firstPage = await batch.generatePage(
					thirdRule.id,
					actor,
					new Date("2026-10-09T00:00:00Z"),
					1,
				);
				expect(firstPage.results.map((result) => result.companyId)).toEqual([
					company.id,
				]);
				expect(firstPage.nextCursor).toBe(company.id);
				expect(
					await batch.generatePage(
						thirdRule.id,
						actor,
						new Date("2026-10-09T00:00:00Z"),
						1,
						company.id,
					),
				).toEqual({ results: [], nextCursor: null });
				await tx.customerFollowTask.updateMany({
					where: { ruleId: thirdRule.id },
					data: { status: "CANCELED" },
				});
				const generated = await generator.generate(
					thirdRule.id,
					company.id,
					actor,
					new Date("2026-10-09T00:00:00Z"),
				);
				expect(generated.created).toBe(true);
				expect(
					await generator.generate(
						thirdRule.id,
						company.id,
						actor,
						new Date("2026-10-09T00:00:00Z"),
					),
				).toMatchObject({
					created: false,
					reason: "EXISTING_CYCLE",
					taskId: generated.taskId,
				});
				expect(
					await tx.customerFollowTask.findUnique({
						where: { id: generated.taskId },
					}),
				).toMatchObject({
					basisAt: followUp.createdAt,
					dueAt: new Date(followUp.createdAt.getTime() + 30 * 86400000),
					reminderAt: new Date(followUp.createdAt.getTime() + 27 * 86400000),
					settingsVersion: 1,
				});
				await tx.customerFollowTask.updateMany({
					where: { id: generated.taskId },
					data: { status: "CANCELED", version: { increment: 1 } },
				});
				const regenerated = await generator.generate(
					thirdRule.id,
					company.id,
					actor,
					new Date("2026-10-09T00:00:00Z"),
				);
				expect(regenerated.created).toBe(true);
				expect(regenerated.taskId).not.toBe(generated.taskId);
				expect(
					await tx.customerFollowTask.findUnique({
						where: { id: generated.taskId },
					}),
				).toMatchObject({ status: "CANCELED", version: 2 });
				expect(
					await tx.customerFollowTask.count({
						where: {
							ruleId: thirdRule.id,
							basisAt: followUp.createdAt,
							status: "PENDING",
						},
					}),
				).toBe(1);
				await tx.$executeRawUnsafe("SAVEPOINT follow_task_duplicate");
				await expect(
					Promise.resolve(
						tx.customerFollowTask.create({
							data: {
								ruleId: thirdRule.id,
								companyId: company.id,
								executorId: actor,
								ruleVersion: 1,
								settingsVersion: 1,
								basisAt: followUp.createdAt,
								dueAt: new Date(followUp.createdAt.getTime() + 30 * 86400000),
								reminderAt: new Date(
									followUp.createdAt.getTime() + 27 * 86400000,
								),
							},
						}),
					),
				).rejects.toThrow("Unique constraint");
				await tx.$executeRawUnsafe(
					"ROLLBACK TO SAVEPOINT follow_task_duplicate",
				);
				await tx.$executeRawUnsafe("RELEASE SAVEPOINT follow_task_duplicate");
				const readyTask = await tx.customerFollowTask.create({
					data: {
						ruleId: thirdRule.id,
						companyId: company.id,
						executorId: actor,
						ruleVersion: 1,
						settingsVersion: 1,
						basisAt: pending.basisAt,
						dueAt: pending.dueAt,
						reminderAt: pending.reminderAt,
					},
				});
				const reconcile = new CustomerFollowTaskReconcileService(database);
				expect(
					await reconcile.reconcile(
						readyTask.id,
						new Date("2026-10-09T00:00:00Z"),
					),
				).toEqual({ changed: true, status: "COMPLETED" });
				expect(
					await reconcile.reconcile(
						readyTask.id,
						new Date("2026-10-09T00:00:00Z"),
					),
				).toEqual({ changed: false });
				expect(
					await tx.customerFollowTask.findUnique({
						where: { id: readyTask.id },
					}),
				).toMatchObject({
					status: "COMPLETED",
					completionSource: "refer_follow_remark",
					completedAt: followUp.createdAt,
					version: 2,
				});
				expect(
					await tx.accessAudit.count({
						where: {
							targetId: readyTask.id,
							action: "customer_follow_task.complete",
						},
					}),
				).toBe(1);
				const staleScopeTask = await tx.customerFollowTask.create({
					data: {
						ruleId: thirdRule.id,
						companyId: company.id,
						executorId: actor,
						ruleVersion: 1,
						settingsVersion: 1,
						basisAt: new Date("2026-10-02T00:00:00Z"),
						dueAt: pending.dueAt,
						reminderAt: pending.reminderAt,
					},
				});
				await tx.company.update({
					where: { id: company.id },
					data: { ownerId: null },
				});
				expect(
					await reconcile.reconcile(
						staleScopeTask.id,
						new Date("2026-10-09T00:00:00Z"),
					),
				).toEqual({ changed: true, status: "CANCELED" });
				expect(
					await tx.accessAudit.findFirst({
						where: {
							targetId: staleScopeTask.id,
							action: "customer_follow_task.cancel",
						},
					}),
				).toMatchObject({
					after: { reason: "CUSTOMER_SCOPE_OR_TARGET_CHANGED" },
				});
				throw rollback;
			},
			{ timeout: 10000 },
		);
	} catch (error) {
		if (error !== rollback) throw error;
	}
	expect(await db.customerFollowRuleSettings.count()).toBe(0);
	expect(await db.user.count({ where: { id: actor } })).toBe(0);
});

test("SQL rejects a follow-up event stored in the contact section", async () => {
	await expect(
		db.$transaction(async (tx) => {
			await tx.customerFollowRuleSettings.create({
				data: {
					section: "CONTACT",
					events: ["refer_follow_remark"],
					updatedById: "isolated",
				},
			});
		}),
	).rejects.toThrow();
	expect(await db.customerFollowRuleSettings.count()).toBe(0);
});

test("SQL follow task executor modes preserve role defaults and reject mixed or empty ranges", async () => {
	const marker = `executor-modes-${randomUUID()}`;
	const rollback = new Error("rollback executor mode fixtures");
	try {
		await db.$transaction(async (tx) => {
			const data = {
				name: marker,
				description: "isolated",
				enabled: false,
				target: { mode: "ALL" },
				days: 30,
				reminderDays: 3,
				createdById: marker,
				configuredById: marker,
			};
			const role = await tx.customerFollowTaskRule.create({
				data: { ...data, roleIds: [marker] },
			});
			expect(role.executorMode).toBe("ROLE");
			expect(role.memberIds).toEqual([]);
			const member = await tx.customerFollowTaskRule.create({
				data: { ...data, executorMode: "MEMBER", memberIds: [marker] },
			});
			expect(member.roleIds).toEqual([]);
			expect(member.memberIds).toEqual([marker]);
			for (const invalid of [
				{ executorMode: "ROLE" as const, roleIds: [], memberIds: [] },
				{ executorMode: "MEMBER" as const, roleIds: [], memberIds: [] },
				{
					executorMode: "MEMBER" as const,
					roleIds: [marker],
					memberIds: [marker],
				},
				{
					executorMode: "ROLE" as const,
					roleIds: [marker],
					memberIds: [marker],
				},
			]) {
				await tx.$executeRawUnsafe("SAVEPOINT invalid_executor_range");
				await expect(
					Promise.resolve(
						tx.customerFollowTaskRule.create({ data: { ...data, ...invalid } }),
					),
				).rejects.toThrow();
				await tx.$executeRawUnsafe(
					"ROLLBACK TO SAVEPOINT invalid_executor_range",
				);
				await tx.$executeRawUnsafe("RELEASE SAVEPOINT invalid_executor_range");
			}
			throw rollback;
		});
	} catch (error) {
		if (error !== rollback) throw error;
	}
	expect(
		await db.customerFollowTaskRule.count({ where: { name: marker } }),
	).toBe(0);
});
