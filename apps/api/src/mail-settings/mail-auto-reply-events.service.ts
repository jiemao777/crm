import type { Db } from "@crm/db";
import { Injectable, Logger } from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import { MailAutoReplyReservationService } from "./mail-auto-reply-reservation.service";

@Injectable()
export class MailAutoReplyEventsService {
	private readonly logger = new Logger(MailAutoReplyEventsService.name);
	private cursor: { id: string; createdAt: Date } | null = null;
	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly reservations: MailAutoReplyReservationService,
	) {}

	async runDue(now = new Date()) {
		const events = await this.db.mailAutoReplyEvent.findMany({
			where: {
				processedAt: null,
				retryAt: { lte: now },
				...(this.cursor
					? {
							OR: [
								{ createdAt: { gt: this.cursor.createdAt } },
								{
									createdAt: this.cursor.createdAt,
									id: { gt: this.cursor.id },
								},
							],
						}
					: {}),
			},
			orderBy: [{ createdAt: "asc" }, { id: "asc" }],
			take: 20,
		});
		for (const event of events) {
			try {
				await this.reservations.reserve(
					event.userId,
					event.mailboxAccountId,
					event.messageId,
					now,
				);
				await this.db.mailAutoReplyEvent.updateMany({
					where: { id: event.id, processedAt: null },
					data: { processedAt: now, attempts: { increment: 1 } },
				});
			} catch {
				try {
					await this.db.mailAutoReplyEvent.updateMany({
						where: { id: event.id, processedAt: null },
						data: {
							retryAt: new Date(now.getTime() + 5 * 60_000),
							attempts: { increment: 1 },
						},
					});
				} catch {
					this.logger.warn({
						operation: "mail.auto_reply.event_retry",
						result: "deferred",
					});
				}
			}
		}
		this.cursor = events.length === 20 ? (events.at(-1) ?? null) : null;
		return events.length;
	}
}
