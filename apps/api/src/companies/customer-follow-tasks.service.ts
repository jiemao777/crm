import { type Db, Prisma } from "@crm/db";
import type { CustomerFollowUpEvent } from "@crm/db/customer-follow-rules";
import { Injectable } from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { currentAccess } from "../access/access-context";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { customerFollowRulesSaveInput } from "./customer-follow-rules.contracts";
import { customerFollowTaskListInput } from "./customer-follow-task.contracts";
import { customerFollowTaskAuthorizedScope } from "./customer-follow-task-scope";
import { customerConfiguredFollowUpFacts } from "./customer-follow-up-facts";
import { customerLatestFollowUpFact } from "./customer-follow-up-latest-fact";

@Injectable()
export class CustomerFollowTasksService {
	constructor(@InjectDatabase() private readonly db: Db) {}
	reminders(userId: string, now: Date) {
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx as Db, userId);
				const access = new AccessService(tx as Db);
				await access.assert(userId, "company", "read");
				const settings = await tx.customerFollowRuleSettings.findUnique({
					where: { section: "FOLLOW_UP" },
					select: { version: true },
				});
				if (!settings) return { rows: [], total: 0, checkedAt: now };
				const member = await tx.accessMember.findUnique({
					where: { userId },
					select: { roleIds: true },
				});
				const rules = await tx.customerFollowTaskRule.findMany({
					where: {
						enabled: true,
						deletedAt: null,
						OR: [
							{
								executorMode: "ROLE",
								roleIds: { hasSome: member?.roleIds ?? [] },
							},
							{ executorMode: "MEMBER", memberIds: { has: userId } },
						],
					},
				});
				const clauses: Prisma.CustomerFollowTaskWhereInput[] = [];
				for (const rule of rules) {
					const authorization = await customerFollowTaskAuthorizedScope(
						tx as Db,
						rule,
						userId,
					);
					if (authorization.allowed)
						clauses.push({
							ruleId: rule.id,
							company: { is: authorization.scope },
						});
				}
				const inherited = currentAccess()?.scopes.Company;
				const where: Prisma.CustomerFollowTaskWhereInput = {
					executorId: userId,
					status: "PENDING",
					reminderAt: { lte: now },
					AND: [
						{ OR: clauses },
						{
							OR: [
								{ settingsVersion: settings.version },
								{ settingsVersion: null },
							],
						},
						...(inherited ? [{ company: { is: inherited } }] : []),
					],
				};
				const [rows, total] = await Promise.all([
					tx.customerFollowTask.findMany({
						where,
						orderBy: [{ dueAt: "asc" }, { id: "asc" }],
						take: 6,
						select: {
							id: true,
							dueAt: true,
							reminderAt: true,
							company: { select: { id: true, name: true } },
							rule: { select: { id: true, name: true } },
						},
					}),
					tx.customerFollowTask.count({ where }),
				]);
				return { rows, total, checkedAt: now };
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}
	list(userId: string, raw: z.input<typeof customerFollowTaskListInput>) {
		const input = customerFollowTaskListInput.parse(raw);
		const inherited = currentAccess()?.scopes.Company;
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx as Db, userId);
				const access = new AccessService(tx as Db);
				await access.assert(userId, "company", "read");
				const scope = await access.scope(userId, "company", "read");
				const where: Prisma.CustomerFollowTaskWhereInput = {
					executorId: userId,
					company: { is: { AND: [scope, ...(inherited ? [inherited] : [])] } },
					...(input.status ? { status: input.status } : {}),
					...(input.q
						? {
								OR: [
									{
										company: {
											is: { name: { contains: input.q, mode: "insensitive" } },
										},
									},
									{
										rule: {
											is: { name: { contains: input.q, mode: "insensitive" } },
										},
									},
								],
							}
						: {}),
				};
				const [rows, total, executor] = await Promise.all([
					tx.customerFollowTask.findMany({
						where,
						orderBy: [{ dueAt: "asc" }, { id: "asc" }],
						skip: (input.page - 1) * input.pageSize,
						take: input.pageSize,
						select: {
							id: true,
							status: true,
							version: true,
							basisAt: true,
							dueAt: true,
							reminderAt: true,
							completedAt: true,
							completionSource: true,
							createdAt: true,
							executorId: true,
							rule: {
								select: {
									id: true,
									name: true,
									enabled: true,
									deletedAt: true,
								},
							},
							company: {
								select: { id: true, name: true, lastActivityAt: true },
							},
						},
					}),
					tx.customerFollowTask.count({ where }),
					tx.user.findFirst({
						where: { id: userId, disabledAt: null },
						select: { id: true, name: true },
					}),
				]);
				const settings = await tx.customerFollowRuleSettings.findUnique({
					where: { section: "FOLLOW_UP" },
				});
				const selection = settings
					? customerFollowRulesSaveInput.safeParse({
							section: "FOLLOW_UP",
							version: settings.version,
							events: settings.events,
						})
					: null;
				const now = new Date();
				const events =
					selection?.success && selection.data.section === "FOLLOW_UP"
						? selection.data.events
						: null;
				const followUpStatus = !settings
					? ("UNCONFIGURED" as const)
					: !events
						? ("INVALID" as const)
						: customerConfiguredFollowUpFacts(events, now, now).unsupported
									.length
							? ("UNAVAILABLE" as const)
							: ("AVAILABLE" as const);
				const facts = new Map<
					string,
					{ source: CustomerFollowUpEvent; at: Date } | null
				>();
				if (events && followUpStatus === "AVAILABLE") {
					const companyIds = [
						...new Set(
							rows.flatMap((row) => (row.company ? [row.company.id] : [])),
						),
					];
					for (let offset = 0; offset < companyIds.length; offset += 10) {
						await Promise.all(
							companyIds.slice(offset, offset + 10).map(async (companyId) => {
								const fact = await customerLatestFollowUpFact(
									tx,
									companyId,
									{ AND: [scope, ...(inherited ? [inherited] : [])] },
									events,
									now,
								);
								facts.set(
									companyId,
									fact ? { source: fact.source, at: fact.at } : null,
								);
							}),
						);
					}
				}
				return {
					rows: rows.map((row) => ({
						...row,
						latestFollowUp: row.company
							? (facts.get(row.company.id) ?? null)
							: null,
					})),
					total,
					executor,
					followUpStatus,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}
}
