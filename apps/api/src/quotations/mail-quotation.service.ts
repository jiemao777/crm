import { randomUUID } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import { readableMailMessages } from "@crm/db/mail-access";
import { quotationEmailDraft } from "@crm/db/quotation-extraction";
import {
	BadRequestException,
	ConflictException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { InjectDatabase } from "../database/database.constants";
import { stripHtml } from "../google/mime";
import type {
	confirmMailQuote,
	mailQuoteSource,
} from "./excel-quotation.contracts";
import { ExcelQuotationFiles } from "./excel-quotation-files.service";
import {
	extractMailThread,
	locateMailExcerpt,
	threadBody,
} from "./mail-thread-extraction";
import { requestQuotationExtraction } from "./quotation-extraction";
import { quotationNumber } from "./quotation-number";
import { lockQuotationExchangeRate } from "./quotation-rate";

type Source = z.infer<typeof mailQuoteSource>;
@Injectable()
export class MailQuotationService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(ExcelQuotationFiles) private readonly files: ExcelQuotationFiles,
	) {}
	private async authorize(userId: string, companyId: string) {
		await this.files.writable(userId, companyId);
		await new AccessService(this.db).assert(userId, "mail", "read");
	}
	async options(userId: string, companyId: string) {
		await this.authorize(userId, companyId);
		return this.db.emailMessage.findMany({
			where: {
				deletedAt: null,
				thread: { companyId },
				AND: [readableMailMessages(userId)],
			},
			select: { id: true, subject: true, sentAt: true, fromEmail: true },
			orderBy: [{ sentAt: "desc" }, { id: "desc" }],
			take: 100,
		});
	}
	private async source(
		db: Pick<Db, "emailMessage">,
		userId: string,
		input: Source,
	) {
		const select = {
			id: true,
			threadId: true,
			subject: true,
			body: true,
			bodyHtml: true,
			sentAt: true,
			fromEmail: true,
		} as const;
		const readable = { deletedAt: null, AND: [readableMailMessages(userId)] };
		const row = await db.emailMessage.findFirst({
			where: {
				id: input.messageId,
				...readable,
			},
			select,
		});
		if (!row) throw new NotFoundException("邮件不存在或无权读取");
		const rows =
			input.scope === "thread"
				? await db.emailMessage.findMany({
						where: { threadId: row.threadId, ...readable },
						select,
						orderBy: [{ sentAt: "asc" }, { id: "asc" }],
					})
				: [row];
		const messages = rows
			.map((m, index) => ({
				id: m.id,
				label:
					"邮件 " +
					(index + 1) +
					" · " +
					m.sentAt.toISOString().slice(0, 16).replace("T", " ") +
					" UTC · " +
					m.fromEmail.slice(0, 320),
				text:
					input.scope === "thread"
						? threadBody(m.body, m.bodyHtml)
						: m.body?.trim() || stripHtml(m.bodyHtml ?? "").trim(),
			}))
			.filter((m) => m.text);
		const first = messages[0];
		if (!first) throw new BadRequestException("邮件正文为空");
		const text =
			input.scope === "thread"
				? messages.map((m) => m.label + "\n" + m.text).join("\n\n")
				: first.text;
		return { subject: row.subject, text, messages };
	}
	async extract(userId: string, input: Source) {
		await this.authorize(userId, input.companyId);
		const { text, subject, messages } = await this.source(
			this.db,
			userId,
			input,
		);
		const info = {
			text,
			subject,
			scope: input.scope ?? ("message" as const),
			messageCount: messages.length,
		};
		if (input.scope === "thread") {
			const response = await extractMailThread(messages, userId);
			const evidence = (excerpt: string) =>
				locateMailExcerpt(messages, excerpt)?.label ?? "";
			return {
				...info,
				...response,
				terms:
					response.result?.terms.map((t) => ({
						...t,
						source: evidence(t.excerpt),
					})) ?? [],
				itemSources:
					response.result?.items.map((i) => evidence(i.excerpt)) ?? [],
			};
		}
		const excerpt = text.slice(0, 32000);
		const response = await requestQuotationExtraction(
			"email_body",
			excerpt,
			userId,
			quotationEmailDraft,
		);
		if (response.result?.items.some((i) => !excerpt.includes(i.excerpt)))
			return {
				...info,
				terms: [],
				itemSources: [],
				result: null,
				notice: "AI 提取的引文与原文不符，请手动核对",
			};
		return {
			...info,
			terms: [],
			itemSources: [],
			...response,
			notice:
				response.notice ??
				(text.length > excerpt.length
					? "AI 仅读取了正文前 32000 个字符，请核对全文"
					: null),
		};
	}
	async confirm(userId: string, input: z.infer<typeof confirmMailQuote>) {
		await this.authorize(userId, input.companyId);
		return this.db.$transaction(
			async (tx) => {
				await this.files.writable(userId, input.companyId, tx as Db, true);
				const source = await this.source(tx, userId, input);
				await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${input.companyId}),hashtext(${input.messageId}))::text`;
				const existing = await tx.quotation.findFirst({
					where: {
						companyId: input.companyId,
						sourceEmailMessageId: input.messageId,
						sourceType: "EMAIL_TEXT",
					},
				});
				if (existing)
					throw new ConflictException(
						"该邮件正文已导入：" + existing.quoteNumber,
					);
				const items = input.items.map(({ excerpt, ...row }, sortOrder) => {
					const message = locateMailExcerpt(source.messages, excerpt);
					if (!message)
						throw new BadRequestException(
							"明细引用与当前邮件正文不一致，请重新核对",
						);
					return {
						...row,
						sortOrder,
						sourceLocation:
							input.scope === "thread"
								? { kind: "email", messageId: message.id, excerpt }
								: { kind: "email", excerpt },
						lineTotal: new Prisma.Decimal(row.quantity)
							.times(row.unitPrice)
							.toDecimalPlaces(4),
					};
				});
				const total = items.reduce(
					(s, i) => s.plus(i.lineTotal),
					new Prisma.Decimal(0),
				);
				if (total.gte("100000000000000"))
					throw new BadRequestException("报价金额超过上限");
				const notes = input.terms
					?.map((term) => {
						const message = locateMailExcerpt(source.messages, term.excerpt);
						if (!message)
							throw new BadRequestException(
								"条款引用与当前邮件正文不一致，请重新核对",
							);
						return (
							term.description + "\n" + message.label + " · " + term.excerpt
						);
					})
					.join("\n\n");
				const id = randomUUID();
				return tx.quotation.create({
					data: {
						id,
						rootQuotationId: id,
						version: 1,
						companyId: input.companyId,
						sourceType: "EMAIL_TEXT",
						sourceEmailMessageId: input.messageId,
						sourceSummary: source.subject,
						notes: notes || null,
						createdById: userId,
						quoteNumber: quotationNumber(),
						originalQuoteNumber: input.originalQuoteNumber,
						quotationDate: input.quotationDate
							? new Date(input.quotationDate)
							: null,
						validUntil: input.validUntil ? new Date(input.validUntil) : null,
						currency: input.currency,
						incoterm: input.incoterm,
						exchangeRate: await lockQuotationExchangeRate(
							tx,
							input.currency,
							input.quotationDate ?? null,
							input.exchangeRate,
						),
						total,
						subtotal: total,
						items: { create: items },
					},
					select: { id: true, quoteNumber: true },
				});
			},
			{ isolationLevel: "ReadCommitted" },
		);
	}
}
