import type { Db } from "@crm/db";
import { recordActionAllowed } from "@crm/db/access-runtime";
import { PRIORITY, withTaskKindLock } from "@crm/db/agent-tasks";
import { customerAutomaticMatchingScope } from "@crm/db/customer-duplicate-check";
import {
	customerTaskIsActive,
	lockCustomerTaskSubjects,
} from "@crm/db/customer-task-lifecycle";
import { Injectable, Logger } from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import { getRequestContext } from "../logging/request-context";
import { bridge } from "./bridge";

const POKE_TIMEOUT_MS = 2_000;

@Injectable()
export class AgentTriggerService {
	private readonly logger = new Logger(AgentTriggerService.name);

	constructor(@InjectDatabase() private readonly db: Db) {}

	async companyCreated(
		companyId: string,
		reason = "New company",
		options?: { requireEnqueue?: boolean },
	): Promise<void> {
		await this.enqueue(
			{
				companyId,
				kind: "brand",
				reason,
				priority: PRIORITY.brand,
				budget: 2,
			},
			options?.requireEnqueue,
		);

		await this.enqueue(
			{
				companyId,
				kind: "company-profile",
				reason,
				priority: PRIORITY.companyProfile,
				budget: 4,
			},
			options?.requireEnqueue,
		);
	}

	async companyRequested(companyId: string, reason: string): Promise<void> {
		await this.enqueue({
			companyId,
			kind: "brand",
			reason,
			priority: PRIORITY.brand,
			budget: 2,
		});

		await this.enqueue({
			companyId,
			kind: "company-profile",
			reason,
			priority: PRIORITY.requested,
			budget: 8,
		});
	}

	async workspaceChanged(website: string, reason: string): Promise<void> {
		await this.enqueue({
			kind: "workspace-profile",
			reason: `${reason} (${website})`,
			priority: PRIORITY.workspace,
			budget: 4,
		});
	}

	async contactCreated(
		contactId: string,
		reason: string,
		options?: { requireEnqueue?: boolean },
	): Promise<void> {
		await this.enqueue(
			{
				contactId,
				kind: "identify",
				reason,
				priority: PRIORITY.identify,
				budget: 4,
			},
			options?.requireEnqueue,
		);
	}

	async meetingSoon(
		contactId: string,
		when: Date,
		userId: string,
		calendarEventId: string,
	): Promise<void> {
		await this.enqueue({
			contactId,
			userId,
			calendarEventId,
			kind: "meeting-prep",
			reason: `Meeting on ${when.toDateString()} with someone we know nothing about`,
			priority: PRIORITY.meeting,
			budget: 10,
		});
	}

	async inquiryChanged(
		dealId: string,
		reason: string,
		delayMs = 0,
	): Promise<void> {
		await this.enqueue({
			dealId,
			kind: "inquiry-intelligence",
			reason,
			priority: PRIORITY.inquiry,
			budget: 4,
			delayMs,
		});
	}

	async mailReceived(input: {
		threadId: string;
		userId: string;
		allowCreate: boolean;
	}): Promise<void> {
		await this.enqueue({
			emailThreadId: input.threadId,
			userId: input.userId,
			allowCreate: input.allowCreate,
			kind: "mail-intake",
			reason: "An unlinked email thread needs classification and filing",
			priority: PRIORITY.mail,
			budget: 2,
		});
	}

	async backfill(input: {
		kind: string;
		reason: string;
		contactIds?: string[];
		companyIds?: string[];
		budget?: number;
		priority?: number;
	}): Promise<{
		queued: number;
		alreadyQueued: number;
		recycledSkipped: number;
	}> {
		const subject = input.contactIds ? "contactId" : "companyId";
		const ids = [...new Set(input.contactIds ?? input.companyIds ?? [])];
		if (ids.length === 0)
			return { queued: 0, alreadyQueued: 0, recycledSkipped: 0 };

		try {
			const result = await withTaskKindLock(this.db, input.kind, async (tx) => {
				await lockCustomerTaskSubjects(
					tx,
					ids.map((id) => ({ [subject]: id })),
				);
				const outstanding = await tx.agentTask.findMany({
					where: {
						kind: input.kind,
						finishedAt: null,
						contactId: null,
						companyId: null,
						dealId: null,
						emailThreadId: null,
						[subject]: { in: ids },
					},
					select: { [subject]: true },
				});

				const taken = new Set(
					outstanding.map((row) => (row as Record<string, unknown>)[subject]),
				);
				const fresh: string[] = [];
				let recycledSkipped = 0;
				for (const id of ids) {
					if (taken.has(id)) continue;
					if (await customerTaskIsActive(tx, { [subject]: id })) fresh.push(id);
					else recycledSkipped++;
				}

				if (fresh.length > 0) {
					await tx.agentTask.createMany({
						data: fresh.map((id) => ({
							contactId: input.contactIds ? id : null,
							companyId: input.companyIds ? id : null,
							kind: input.kind,
							reason: input.reason,
							priority: input.priority ?? PRIORITY.sweep,
							budget: input.budget ?? 4,
							dueAt: new Date(),
						})),
					});
				}

				return {
					queued: fresh.length,
					alreadyQueued: taken.size,
					recycledSkipped,
				};
			});

			this.logger.log({
				message: "Backfill queued",
				kind: input.kind,
				...result,
			});

			if (result.queued > 0) this.poke();

			return result;
		} catch (error) {
			this.logger.error(
				{ message: "Could not queue backfill", kind: input.kind },
				error instanceof Error ? error.stack : String(error),
			);
			throw error;
		}
	}

	private async enqueue(
		task: {
			contactId?: string;
			companyId?: string;
			dealId?: string;
			emailThreadId?: string;
			calendarEventId?: string;
			userId?: string;
			allowCreate?: boolean;
			kind: string;
			reason: string;
			priority: number;
			budget: number;
			delayMs?: number;
		},
		requireEnqueue = false,
	): Promise<void> {
		try {
			const created = await withTaskKindLock(this.db, task.kind, async (tx) => {
				if (task.kind === "meeting-prep") {
					if (!task.userId || !task.contactId || !task.calendarEventId)
						return false;
					const scope = await customerAutomaticMatchingScope(tx, task.userId);
					const now = new Date();
					if (
						!(await tx.calendarEvent.findFirst({
							where: {
								id: task.calendarEventId,
								status: { not: "cancelled" },
								startsAt: {
									gt: now,
									lte: new Date(now.getTime() + 7 * 86400000),
								},
								syncs: { some: { userId: task.userId } },
								attendees: { some: { contactId: task.contactId } },
								...(Object.keys(scope).length
									? { company: { is: scope } }
									: {}),
							},
							select: { id: true },
						}))
					)
						return false;
					const contact = await tx.contact.findUnique({
						where: { id: task.contactId },
						select: { companyId: true },
					});
					if (!contact) return false;
					if (
						Object.keys(scope).length &&
						(!contact.companyId ||
							!(await tx.company.findFirst({
								where: { AND: [{ id: contact.companyId }, scope] },
								select: { id: true },
							})))
					)
						return false;
					if (
						!(await recordActionAllowed(
							tx as Db,
							task.userId,
							"contact",
							task.contactId,
						))
					)
						return false;
				}
				if (!(await customerTaskIsActive(tx, task, true))) {
					if (requireEnqueue)
						throw new Error("Cannot queue a task for a recycled customer.");
					return false;
				}
				const subject = {
					contactId: task.contactId ?? null,
					companyId: task.companyId ?? null,
					dealId: task.dealId ?? null,
					emailThreadId: task.emailThreadId ?? null,
					calendarEventId: task.calendarEventId ?? null,
				};
				const pending = await tx.agentTask.findFirst({
					where: {
						kind: task.kind,
						finishedAt: null,
						...subject,
						...(task.kind === "meeting-prep" ? { userId: task.userId } : {}),
					},
					select: { id: true },
				});

				if (pending) return false;

				await tx.agentTask.create({
					data: {
						...subject,
						userId: task.userId ?? getRequestContext()?.userId ?? null,
						allowCreate: task.allowCreate ?? false,
						kind: task.kind,
						reason: task.reason,
						priority: task.priority,
						budget: task.budget,
						dueAt: new Date(Date.now() + (task.delayMs ?? 0)),
					},
				});
				return true;
			});

			if (!created) return;

			this.logger.log({
				message: "Agent task queued",
				kind: task.kind,
				contactId: task.contactId,
				companyId: task.companyId,
				emailThreadId: task.emailThreadId,
			});

			this.poke();
		} catch (error) {
			this.logger.error(
				{ message: "Could not queue agent task", kind: task.kind },
				error instanceof Error ? error.stack : String(error),
			);
			if (requireEnqueue) throw error;
		}
	}

	private poke(): void {
		const agent = bridge();
		if (!agent) return;

		const missed = (error: unknown) => {
			this.logger.debug({
				message: "Agent poke did not land; the cron will pick this up",
				reason: error instanceof Error ? error.message : String(error),
			});
		};

		try {
			void fetch(agent.url("/internal/crm/dispatch"), {
				method: "POST",
				headers: { authorization: `Bearer ${agent.secret}` },
				signal: AbortSignal.timeout(POKE_TIMEOUT_MS),
			}).catch(missed);
		} catch (error) {
			missed(error);
		}
	}
}
