import { randomUUID } from "node:crypto";
import type { Db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import { CustomerMailReplyTaskGenerationService } from "./customer-mail-reply-task-generation.service";

@Injectable()
export class CustomerMailReplyTaskEventsService {
	private readonly logger = new Logger(CustomerMailReplyTaskEventsService.name);
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(CustomerMailReplyTaskGenerationService)
		private readonly generation: CustomerMailReplyTaskGenerationService,
	) {}

	async process(eventId: string, now = new Date()) {
		if (
			!eventId.trim() ||
			eventId.length > 100 ||
			!Number.isFinite(now.getTime())
		)
			throw new Error("Invalid mail reply event parameters");
		const leaseId = randomUUID();
		const claimed = await this.db.customerMailReplyEvent.updateMany({
			where: {
				id: eventId,
				processedAt: null,
				AND: [
					{ OR: [{ retryAt: null }, { retryAt: { lte: now } }] },
					{ OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }] },
				],
			},
			data: { leaseId, leaseUntil: new Date(now.getTime() + 120000) },
		});
		if (claimed.count !== 1) return { processed: false, created: 0 };
		let created = 0;
		try {
			const event = await this.db.customerMailReplyEvent.findFirst({
				where: { id: eventId, leaseId },
				select: { sourceSyncId: true },
			});
			if (!event) return { processed: false, created };
			let afterRule: string | undefined;
			let deferred = false;
			while (true) {
				const rules = await this.db.customerMailReplyTaskRule.findMany({
					where: {
						enabled: true,
						deletedAt: null,
						...(afterRule ? { id: { gt: afterRule } } : {}),
					},
					orderBy: { id: "asc" },
					take: 50,
				});
				for (const rule of rules) {
					let afterMember: string | undefined;
					while (true) {
						const members = await this.db.member.findMany({
							where: {
								organizationId: WORKSPACE_ID,
								role: { in: ["owner", "admin", "member"] },
								user: { is: { disabledAt: null } },
								...(afterMember ? { userId: { gt: afterMember } } : {}),
								...(rule.executorMode === "MEMBER"
									? {
											userId: {
												in: rule.memberIds,
												...(afterMember ? { gt: afterMember } : {}),
											},
										}
									: {}),
							},
							orderBy: { userId: "asc" },
							take: 50,
							select: { userId: true },
						});
						for (const member of members) {
							const renewed = await this.db.customerMailReplyEvent.updateMany({
								where: { id: eventId, leaseId, processedAt: null },
								data: { leaseUntil: new Date(Date.now() + 120000) },
							});
							if (renewed.count !== 1) return { processed: false, created };
							const result = await this.generation.generate(
								rule.id,
								event.sourceSyncId,
								member.userId,
							);
							if (result.created) created += 1;
							if (!result.created && result.reason === "CUSTOMER_UNLINKED")
								deferred = true;
						}
						if (members.length < 50) break;
						afterMember = members.at(-1)?.userId;
					}
				}
				if (rules.length < 50) break;
				afterRule = rules.at(-1)?.id;
			}
			const finished = await this.db.customerMailReplyEvent.updateMany({
				where: { id: eventId, leaseId, processedAt: null },
				data: {
					processedAt: deferred ? null : new Date(),
					retryAt: deferred ? new Date(Date.now() + 60000) : null,
					leaseId: null,
					leaseUntil: null,
				},
			});
			return { processed: finished.count === 1 && !deferred, created };
		} catch {
			await this.db.customerMailReplyEvent.updateMany({
				where: { id: eventId, leaseId, processedAt: null },
				data: {
					retryAt: new Date(Date.now() + 60000),
					leaseId: null,
					leaseUntil: null,
				},
			});
			this.logger.warn({
				operation: "customer.mail_reply.event",
				result: "deferred",
			});
			return { processed: false, created };
		}
	}
}
