import { type Db, Prisma } from "@crm/db";
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import {
	BadRequestException,
	Inject,
	Injectable,
	Logger,
	NotFoundException,
} from "@nestjs/common";
import type { Cache } from "cache-manager";
import { currentAccess } from "../access/access-context";
import { InjectDatabase } from "../database/database.constants";
import type {
	ConversationEventsInput,
	ConversationListInput,
	ConversationSaveInput,
} from "./conversations.contracts";

export interface ConversationSummary {
	id: string;
	sessionId: string;
	continuationToken: string | null;
	streamIndex: number;
	title: string | null;
	messageCount: number;
	lastMessageAt: string;
}

const LIST_TTL_MS = 10 * 60_000;

const listKey = (userId: string, recordId: string | null) =>
	`agent:conversations:${userId}:${recordId ?? "global"}`;

@Injectable()
export class ConversationsService {
	private readonly logger = new Logger(ConversationsService.name);

	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(CACHE_MANAGER) private readonly cache: Cache,
	) {}

	async list(
		input: ConversationListInput,
		userId: string,
	): Promise<ConversationSummary[]> {
		const recordId = this.recordId(input);
		const key = listKey(userId, recordId);

		const cached = await this.cache.get<ConversationSummary[]>(key);
		if (cached && !currentAccess()) return cached;

		this.logger.debug({ message: "Conversation list cache miss", recordId });

		const rows = await this.db.agentConversation.findMany({
			where: {
				userId,
				...(recordId === null
					? { contactId: null, companyId: null, dealId: null }
					: {
							...(input.contactId ? { contactId: input.contactId } : {}),
							...(input.companyId ? { companyId: input.companyId } : {}),
							...(input.dealId ? { dealId: input.dealId } : {}),
						}),
			},
			orderBy: { lastMessageAt: "desc" },
			take: 20,
			select: {
				id: true,
				sessionId: true,
				continuationToken: true,
				streamIndex: true,
				title: true,
				messageCount: true,
				lastMessageAt: true,
			},
		});

		const summaries = rows.map((row) => ({
			...row,
			lastMessageAt: row.lastMessageAt.toISOString(),
		}));

		await this.cache.set(key, summaries, LIST_TTL_MS);

		return summaries;
	}

	async save(
		input: ConversationSaveInput,
		userId: string,
	): Promise<{ id: string }> {
		const recordId = this.recordId(input);

		const id =
			(await this.updateOwn(input, userId)) ??
			(await this.createOwn(input, userId));

		await this.cache.del(listKey(userId, recordId));

		return { id };
	}

	private async updateOwn(input: ConversationSaveInput, userId: string) {
		const where = { sessionId: input.sessionId, userId };
		const { count } = await this.db.agentConversation.updateMany({
			where,
			data: {
				continuationToken: input.continuationToken ?? null,
				streamIndex: input.streamIndex ?? 0,
				messageCount: input.messageCount ?? 0,
				lastMessageAt: new Date(),
			},
		});
		if (!count) return null;
		const row = await this.db.agentConversation.findFirst({
			where,
			select: { id: true },
		});
		return row?.id ?? null;
	}

	private async createOwn(input: ConversationSaveInput, userId: string) {
		try {
			return await this.db.$transaction(async (tx) => {
				await this.requireReadableRecord(tx, input);
				const row = await tx.agentConversation.create({
					data: {
						sessionId: input.sessionId,
						continuationToken: input.continuationToken ?? null,
						streamIndex: input.streamIndex ?? 0,
						title: input.title?.slice(0, 120) ?? null,
						messageCount: input.messageCount ?? 0,
						userId,
						contactId: input.contactId ?? null,
						companyId: input.companyId ?? null,
						dealId: input.dealId ?? null,
					},
					select: { id: true },
				});
				return row.id;
			});
		} catch (error) {
			if (
				!(error instanceof Prisma.PrismaClientKnownRequestError) ||
				error.code !== "P2002"
			)
				throw error;
			const id = await this.updateOwn(input, userId);
			if (id) return id;
			throw new BadRequestException(
				"That conversation belongs to someone else.",
			);
		}
	}

	private async requireReadableRecord(
		tx: Prisma.TransactionClient,
		input: ConversationSaveInput,
	) {
		const select = { id: true } as const;
		const { contactId, companyId, dealId } = input;
		if (
			(contactId &&
				!(await tx.contact.findFirst({ where: { id: contactId }, select }))) ||
			(companyId &&
				!(await tx.company.findFirst({ where: { id: companyId }, select }))) ||
			(dealId && !(await tx.deal.findFirst({ where: { id: dealId }, select })))
		)
			throw new NotFoundException("找不到这条记录，聊天记录未保存");
	}

	async events(input: ConversationEventsInput, userId: string) {
		const conversation = await this.db.agentConversation.findUnique({
			where: { id: input.id },
			select: { sessionId: true, userId: true },
		});

		if (!conversation || conversation.userId !== userId) {
			throw new NotFoundException(`No conversation with id ${input.id}.`);
		}

		const events = await this.db.agentEvent.findMany({
			where: { sessionId: conversation.sessionId },
			orderBy: { emittedAt: "asc" },
			take: input.limit,
			select: { id: true, type: true, data: true, emittedAt: true },
		});

		const v27 = events.map(positionedEvent);
		if (v27.some((event) => event === null)) {
			return events.map((event) => ({
				type: event.type,
				data: event.data,
				meta: { id: event.id, at: event.emittedAt.toISOString() },
			}));
		}

		const positioned = v27
			.filter((event) => event !== null)
			.sort((a, b) => a.line - b.line || a.index - b.index);
		const lastLine = positioned.at(-1)?.line;
		const complete =
			events.length === input.limit
				? positioned.filter((event) => event.line !== lastLine)
				: positioned;

		return complete.map(({ line, index, at, type, data, scope }, position) => ({
			type,
			data,
			...(scope ? { scope } : {}),
			meta: {
				at,
				position: { line, index },
				endOfLine: complete[position + 1]?.line !== line,
			},
		}));
	}

	async remove(id: string, userId: string): Promise<{ id: string }> {
		const conversation = await this.db.agentConversation.findUnique({
			where: { id },
			select: {
				id: true,
				userId: true,
				contactId: true,
				companyId: true,
				dealId: true,
				sessionId: true,
			},
		});

		if (!conversation || conversation.userId !== userId) {
			throw new NotFoundException(`No conversation with id ${id}.`);
		}

		await this.db.$transaction([
			this.db.agentEvent.deleteMany({
				where: { sessionId: conversation.sessionId },
			}),
			this.db.agentConversation.delete({ where: { id } }),
		]);

		await this.cache.del(
			listKey(
				userId,
				conversation.contactId ??
					conversation.companyId ??
					conversation.dealId ??
					"",
			),
		);

		this.logger.log({ message: "Conversation removed", conversationId: id });

		return { id };
	}

	private recordId(input: {
		contactId?: string;
		companyId?: string;
		dealId?: string;
	}): string | null {
		return input.contactId ?? input.companyId ?? input.dealId ?? null;
	}
}

type ArchivedRow = {
	id: string;
	type: string;
	data: unknown;
	emittedAt: Date;
};

function positionedEvent(row: ArchivedRow) {
	const position = /:(\d+):(\d+)$/.exec(row.id);
	const stored = row.data;
	if (
		!position ||
		!stored ||
		typeof stored !== "object" ||
		!("v" in stored) ||
		stored.v !== 27
	)
		return null;

	const record = stored as { data?: unknown; scope?: unknown };
	return {
		line: Number(position[1]),
		index: Number(position[2]),
		at: row.emittedAt.toISOString(),
		type: row.type,
		data: record.data ?? {},
		scope: record.scope,
	};
}
