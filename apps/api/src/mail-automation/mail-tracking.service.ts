import { createHmac } from "node:crypto";
import type { Db, Prisma } from "@crm/db";
import {
	BadRequestException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { InjectDatabase } from "../database/database.constants";
import {
	MAIL_DRAFT_SOURCE_SELECT,
	mailDraftSourceReadCache,
	readMailDraftSource,
} from "../google/mail-draft-access";
import { mailTrackingBaseUrl } from "./mail-tracking";
import {
	type TrackingDetailPageInput,
	type TrackingListPageInput,
	trackingDetailPageInput,
	trackingListPageInput,
} from "./mail-tracking.contracts";
import {
	parseTrackingHistoryCursor,
	readableTrackingPage,
	TRACKING_SCAN_LIMIT,
	trackingEventKey,
	trackingFilterKey,
	trackingHistoryCursor,
	trackingHistoryWhere,
} from "./mail-tracking-history";

const trackingAttemptSelect = {
	outcome: true,
	fromEmail: true,
	snapshot: true,
	senderAccountId: true,
	draft: { select: MAIL_DRAFT_SOURCE_SELECT },
} as const;
const trackingListSelect = {
	id: true,
	attemptId: true,
	recipients: true,
	openCount: true,
	firstOpenedAt: true,
	lastOpenedAt: true,
	createdAt: true,
	attempt: { select: trackingAttemptSelect },
} as const;
type TrackingRow = Prisma.MailTrackingGetPayload<{
	select: typeof trackingListSelect;
}>;
type TrackingAttempt = TrackingRow["attempt"];

export function trackingRecipientEmails(value: unknown): string[] {
	return Array.isArray(value)
		? value.flatMap((item) =>
				typeof item === "string"
					? [item]
					: item &&
							typeof item === "object" &&
							"email" in item &&
							typeof item.email === "string"
						? [item.email]
						: [],
			)
		: [];
}

@Injectable()
export class MailTrackingService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	available() {
		return !!mailTrackingBaseUrl();
	}

	private async fresh<T>(userId: string, operation: () => Promise<T>) {
		await this.access.assert(userId, "mail", "read");
		const context = await this.access.requestContext(
			userId,
			"mailAutomation.trackingList",
			false,
		);
		return withAccess(
			context ?? { userId, grants: [], scopes: {} },
			async () => {
				const result = await operation();
				await this.access.assert(userId, "mail", "read");
				return result;
			},
		);
	}

	private async readable(
		attempt: TrackingAttempt,
		read: ReturnType<typeof mailDraftSourceReadCache>,
	) {
		const source = readMailDraftSource(attempt.snapshot);
		if (!source) return false;
		source.senderAccountId ??= attempt.senderAccountId;
		return (
			(await read(source)) && (!attempt.draft || (await read(attempt.draft)))
		);
	}

	private async project(
		{ attempt, firstOpenedAt, lastOpenedAt, createdAt, ...row }: TrackingRow,
		read: ReturnType<typeof mailDraftSourceReadCache>,
	) {
		if (!(await this.readable(attempt, read))) return null;
		const snapshot = attempt.snapshot as Record<string, unknown>;
		return {
			...row,
			recipients: trackingRecipientEmails(row.recipients),
			subject: typeof snapshot.subject === "string" ? snapshot.subject : "",
			fromEmail: attempt.fromEmail,
			outcome: attempt.outcome,
			firstOpenedAt: firstOpenedAt?.toISOString() ?? null,
			lastOpenedAt: lastOpenedAt?.toISOString() ?? null,
			createdAt: createdAt.toISOString(),
		};
	}

	async list(userId: string) {
		return this.fresh(userId, async () => {
			const rows = await this.db.mailTracking.findMany({
				where: { userId },
				select: trackingListSelect,
				orderBy: [{ createdAt: "desc" }, { id: "desc" }],
				take: 200,
			});
			const read = mailDraftSourceReadCache(this.db, userId);
			return (
				await readableTrackingPage(rows, 200, (row) => this.project(row, read))
			).items;
		});
	}

	async listPage(userId: string, value: TrackingListPageInput) {
		return this.fresh(userId, async () => {
			const input = trackingListPageInput.parse(value);
			const key = trackingFilterKey(userId, input);
			const where = trackingHistoryWhere(userId, input);
			const boundary = input.cursor
				? parseTrackingHistoryCursor(input.cursor, key)
				: undefined;
			if (
				input.cursor &&
				(!boundary ||
					!(await this.db.mailTracking.findFirst({
						where: { ...where, id: boundary.id, createdAt: boundary.date },
						select: { id: true },
					})))
			)
				throw new BadRequestException(
					"Tracking history cursor is unavailable. Refresh history.",
				);
			const rows = await this.db.mailTracking.findMany({
				where: {
					...where,
					...(boundary
						? {
								OR: [
									{ createdAt: { lt: boundary.date } },
									{ createdAt: boundary.date, id: { lt: boundary.id } },
								],
							}
						: {}),
				},
				select: trackingListSelect,
				orderBy: [{ createdAt: "desc" }, { id: "desc" }],
				take: TRACKING_SCAN_LIMIT + 1,
			});
			const read = mailDraftSourceReadCache(this.db, userId);
			const { items, continuation } = await readableTrackingPage(
				rows,
				input.limit,
				(row) => this.project(row, read),
			);
			return {
				items,
				nextCursor: continuation
					? trackingHistoryCursor(continuation, continuation.createdAt, key)
					: null,
			};
		});
	}

	private async record(userId: string, trackingId: string) {
		const row = await this.db.mailTracking.findFirst({
			where: { id: trackingId, userId },
			select: {
				id: true,
				openCount: true,
				attempt: { select: trackingAttemptSelect },
			},
		});
		if (!row) throw new NotFoundException("Tracking record not found.");
		if (
			!(await this.readable(
				row.attempt,
				mailDraftSourceReadCache(this.db, userId),
			))
		)
			throw new NotFoundException("Tracking record not found.");
		return row;
	}

	async detail(userId: string, trackingId: string) {
		return this.fresh(userId, async () => {
			const row = await this.record(userId, trackingId);
			const events = await this.db.mailTrackingEvent.findMany({
				where: { trackingId: row.id },
				orderBy: [{ openedAt: "desc" }, { id: "desc" }],
				take: 100,
				select: { id: true, openedAt: true, country: true },
			});
			return {
				id: row.id,
				openCount: row.openCount,
				events: events.map((event) => ({
					...event,
					openedAt: event.openedAt.toISOString(),
				})),
			};
		});
	}

	async detailPage(userId: string, value: TrackingDetailPageInput) {
		return this.fresh(userId, async () => {
			const input = trackingDetailPageInput.parse(value);
			const row = await this.record(userId, input.trackingId);
			const key = trackingEventKey(userId, row.id);
			const boundary = input.cursor
				? parseTrackingHistoryCursor(input.cursor, key)
				: undefined;
			if (
				input.cursor &&
				(!boundary ||
					!(await this.db.mailTrackingEvent.findFirst({
						where: {
							trackingId: row.id,
							id: boundary.id,
							openedAt: boundary.date,
						},
						select: { id: true },
					})))
			)
				throw new BadRequestException(
					"Tracking event cursor is unavailable. Refresh history.",
				);
			const rows = await this.db.mailTrackingEvent.findMany({
				where: {
					trackingId: row.id,
					...(boundary
						? {
								OR: [
									{ openedAt: { lt: boundary.date } },
									{ openedAt: boundary.date, id: { lt: boundary.id } },
								],
							}
						: {}),
				},
				orderBy: [{ openedAt: "desc" }, { id: "desc" }],
				take: input.limit + 1,
				select: { id: true, openedAt: true, country: true },
			});
			const items = rows.slice(0, input.limit);
			const last = items.at(-1);
			return {
				id: row.id,
				openCount: row.openCount,
				events: {
					items: items.map((event) => ({
						...event,
						openedAt: event.openedAt.toISOString(),
					})),
					nextCursor:
						rows.length > input.limit && last
							? trackingHistoryCursor(last, last.openedAt, key)
							: null,
				},
			};
		});
	}

	async opened(token: string, client: string | undefined, now = new Date()) {
		if (!this.available() || !/^[a-f0-9]{48}$/.test(token)) return;
		const secret = process.env.BETTER_AUTH_SECRET;
		const clientHash =
			secret && client
				? createHmac("sha256", secret).update(client).digest("hex")
				: null;
		await this.db.$transaction(async (tx) => {
			const tracking = await tx.mailTracking.findUnique({
				where: { token },
				select: {
					id: true,
					firstOpenedAt: true,
					attempt: { select: { outcome: true } },
				},
			});
			if (
				!tracking ||
				!["ACCEPTED", "PARTIAL"].includes(tracking.attempt.outcome)
			)
				return;
			await tx.$queryRaw`SELECT id FROM "mailTracking" WHERE id = ${tracking.id} FOR UPDATE`;
			if (clientHash) {
				const recent = await tx.mailTrackingEvent.findFirst({
					where: {
						trackingId: tracking.id,
						clientHash,
						openedAt: { gte: new Date(now.getTime() - 60_000) },
					},
					select: { id: true },
				});
				if (recent) return;
			}
			const current = await tx.mailTracking.findUniqueOrThrow({
				where: { id: tracking.id },
				select: { firstOpenedAt: true },
			});
			await tx.mailTrackingEvent.create({
				data: { trackingId: tracking.id, clientHash, openedAt: now },
			});
			await tx.mailTracking.update({
				where: { id: tracking.id },
				data: {
					openCount: { increment: 1 },
					firstOpenedAt: current.firstOpenedAt ?? now,
					lastOpenedAt: now,
				},
			});
		});
	}
}
