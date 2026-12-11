import { createHash } from "node:crypto";
import { ActivityType, type Db, EmailDirection, type Prisma } from "@crm/db";
import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { currentAccess, withAccess } from "../access/access-context";
import { AgentTriggerService } from "../agent/agent-trigger.service";
import { ActivityStampService } from "../crm/activity-stamp.service";
import { InjectDatabase } from "../database/database.constants";
import { normaliseMessageId, snippetOf } from "../google/mime";
import type { Participant } from "../google/participants";
import { MailOrganizationService } from "../mail-organization/mail-organization.service";
import { MailPushService } from "../mail-push/mail-push.service";
import { MailAutoReplyReservationService } from "../mail-settings/mail-auto-reply-reservation.service";
import { mailInboundEvent } from "../mail-work/mail-work-events";
import { mailReturnPath } from "./mail-header-flags";
import { MailReadReceiptService } from "./mail-read-receipt.service";
import { mailReceivedAt } from "./mail-received-at";
import { persistMailReplyReference } from "./mail-reply-reference";
import { mailThreadRelatives } from "./mail-thread-parent";
import { WebsiteInquiryCapture } from "./website-inquiry-capture";
import { completeExternalWebsiteInquiryReply } from "./website-inquiry-external-reply";
import { websiteForm } from "./website-inquiry-parser";

export type MailSource = "gmail" | "zoho" | "import";

export type NormalizedMailMessage = {
	rfcMessageId: string;
	originalRfcMessageId?: string | null;
	inReplyTo?: string | null;
	rootMessageId: string;
	replyReferences?: string | null;
	subject: string | null;
	from: Participant;
	recipients: {
		email: string;
		name: string | null;
		kind: "to" | "cc" | "bcc";
	}[];
	replyTo?: { email: string; name: string | null }[];
	autoResponse?: boolean;
	returnPath?: string | null;
	body: string;
	bodyHtml: string | null;
	sentAt: Date;
	receivedAt?: Date | null;
	direction: EmailDirection;
	gmailSent?: boolean;
	zohoSent?: boolean;
	providerMessageId: string | null;
	folderId: string | null;
	isRead: boolean;
	starred: boolean;
	inbox?: boolean;
	attachments: {
		filename: string;
		mimeType: string | null;
		size: number | null;
		content: Buffer;
		contentId: string | null;
	}[];
};

export type MailIngestionResult = {
	status: "written" | "existing" | "suppressed";
	threadId: string;
	messageId: string;
	linked: boolean;
	firstMailboxCopy?: boolean;
};

export type MailboxIngestionSession = {
	ingest(message: NormalizedMailMessage): Promise<MailIngestionResult>;
};

type MailboxConfig = {
	source: MailSource;
	userId: string;
	mailboxAddress: string;
	autoCreate: boolean;
	mailboxAccountId?: string | null;
	legacyFolderIds?: boolean;
	skipRules?: boolean;
	skipAutomation?: boolean;
	createActivity?: boolean;
};

function copySource(config: MailboxConfig, message: NormalizedMailMessage) {
	if (!config.mailboxAccountId) return config.source;
	return `${config.source}:${config.mailboxAccountId}${config.source === "zoho" && message.folderId ? `:${message.folderId}` : ""}`;
}

@Injectable()
export class MailIngestionService implements OnModuleInit {
	private readonly logger = new Logger(MailIngestionService.name);
	private customerReplyStart: Date | null = null;
	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly stamp: ActivityStampService,
		private readonly agent: AgentTriggerService,
		private readonly organization?: MailOrganizationService,
		private readonly receipts?: MailReadReceiptService,
		private readonly autoReplies?: MailAutoReplyReservationService,
		private readonly push?: MailPushService,
		private readonly forms?: WebsiteInquiryCapture,
	) {}

	async onModuleInit() {
		const id = "mail-work-auto-customer-reply-start";
		await this.db.appSetting.createMany({
			data: [{ id }],
			skipDuplicates: true,
		});
		this.customerReplyStart = (
			await this.db.appSetting.findUniqueOrThrow({
				where: { id },
				select: { updatedAt: true },
			})
		).updatedAt;
	}

	async forMailbox(config: MailboxConfig): Promise<MailboxIngestionSession> {
		config = {
			...config,
			skipRules: config.skipRules ?? config.source === "import",
			skipAutomation: config.skipAutomation ?? config.source === "import",
			createActivity: config.createActivity ?? config.source !== "import",
		};
		const rules =
			config.source !== "import" && !config.skipAutomation
				? await this.forms?.rules(config.mailboxAddress)
				: null;
		return {
			ingest: async (message) => {
				const headerId = message.rfcMessageId;
				message = await this.resolveZohoIdentity(config, message);
				const deletion = {
					userId_rfcMessageId: {
						userId: config.userId,
						rfcMessageId: message.rfcMessageId,
					},
				};
				if (config.source === "import")
					await this.db.mailCopyDeletion.deleteMany({
						where: {
							userId: config.userId,
							rfcMessageId: message.rfcMessageId,
						},
					});
				else if (
					(await this.db.mailCopyDeletion.findUnique({
						where: deletion,
						select: { userId: true },
					})) ||
					(message.rfcMessageId !== headerId &&
						(await this.db.mailCopyDeletion.findUnique({
							where: {
								userId_rfcMessageId: {
									userId: config.userId,
									rfcMessageId: headerId,
								},
							},
							select: { userId: true },
						})))
				)
					return {
						status: "suppressed",
						threadId: "",
						messageId: "",
						linked: false,
					};
				message = { ...message, inbox: await this.inboxCopy(config, message) };
				const receivedAt = mailReceivedAt(message.receivedAt) ?? message.sentAt;
				const form =
					rules &&
					receivedAt >= rules.captureFrom &&
					message.direction === "INBOUND" &&
					message.inbox
						? websiteForm(rules, message)
						: null;
				const inquiry = form
					? {
							...form,
							sourceOwnerId: config.userId,
							sourceAccountId: config.mailboxAccountId ?? null,
							receivedAt,
						}
					: undefined;
				const result = await this.ingest(config, message, inquiry);
				if (inquiry && result.status === "existing")
					await this.db.websiteInquiry.createMany({
						data: [{ ...inquiry, messageId: result.messageId }],
						skipDuplicates: true,
					});
				if (
					!config.skipAutomation &&
					config.source !== "import" &&
					result.messageId &&
					message.direction === EmailDirection.OUTBOUND &&
					message.providerMessageId &&
					(config.source === "gmail" ? message.gmailSent : message.zohoSent) &&
					message.from.email.trim().toLowerCase() ===
						config.mailboxAddress.trim().toLowerCase()
				)
					await completeExternalWebsiteInquiryReply(
						this.db,
						config.source,
						config.userId,
						result.messageId,
						message,
					);
				if (this.receipts)
					await this.receipts.receive(config, message, result.messageId);
				if (
					config.source === "zoho" &&
					(!config.mailboxAccountId || config.legacyFolderIds) &&
					message.folderId &&
					message.providerMessageId
				) {
					const folder = await this.db.zohoMailboxFolder.findFirst({
						where: { id: message.folderId, mailbox: { userId: config.userId } },
						select: { id: true, kind: true },
					});
					if (folder) {
						await this.db.emailMessageFolder.upsert({
							where: {
								messageId_folderId: {
									messageId: result.messageId,
									folderId: folder.id,
								},
							},
							create: {
								messageId: result.messageId,
								folderId: folder.id,
								providerMessageId: message.providerMessageId,
							},
							update: { providerMessageId: message.providerMessageId },
						});
						if (
							folder.kind === "INBOX" &&
							message.from.email.toLowerCase() ===
								config.mailboxAddress.toLowerCase()
						) {
							await this.db.mailPersonalState.upsert({
								where: {
									userId_messageId: {
										userId: config.userId,
										messageId: result.messageId,
									},
								},
								create: {
									userId: config.userId,
									messageId: result.messageId,
									isRead: message.isRead,
									starred: message.starred,
								},
								update: {},
							});
						}
					}
				}
				if (!config.skipAutomation && !inquiry) {
					const receivedAt = mailReceivedAt(message.receivedAt);
					const delivery =
						config.source !== "import" &&
						message.inbox &&
						message.direction === EmailDirection.INBOUND &&
						receivedAt &&
						this.customerReplyStart &&
						receivedAt >= this.customerReplyStart
							? {
									ownerId: config.userId,
									mailboxAddress: config.mailboxAddress,
									start: this.customerReplyStart,
									receivedAt,
								}
							: undefined;
					await mailInboundEvent(this.db, result.messageId, delivery);
				}
				if (
					!config.skipAutomation &&
					config.mailboxAccountId &&
					!inquiry &&
					result.status === "written" &&
					message.direction === EmailDirection.INBOUND &&
					this.autoReplies
				) {
					try {
						await this.autoReplies.reserve(
							config.userId,
							config.mailboxAccountId,
							result.messageId,
						);
					} catch {
						this.logger.warn({
							operation: "mail.auto_reply.reserve",
							result: "deferred",
						});
					}
				}
				if (
					result.status === "existing" &&
					result.firstMailboxCopy &&
					!config.skipRules &&
					this.organization
				)
					await (message.direction === EmailDirection.INBOUND
						? this.organization.applyForIncoming(
								config.userId,
								result.messageId,
								config.mailboxAccountId,
							)
						: this.organization.applyForOutgoing(
								config.userId,
								result.messageId,
								config.mailboxAccountId,
							));
				if (
					this.push &&
					!config.skipAutomation &&
					config.source !== "import" &&
					message.direction === EmailDirection.INBOUND &&
					message.inbox === true &&
					result.messageId &&
					(result.status === "written" || result.firstMailboxCopy === true) &&
					message.sentAt.getTime() > Date.now() - 15 * 60_000
				)
					void this.push
						.notifyNewMail(config.userId, {
							threadId: result.threadId,
							fromEmail: message.from.email,
							fromName: message.from.name,
							subject: message.subject,
						})
						.catch((error: unknown) => {
							this.logger.warn({
								operation: "mail.push.new_mail",
								result: "failed",
								reason:
									error instanceof Error
										? error.message.slice(0, 160)
										: "unknown",
							});
						});
				return result;
			},
		};
	}

	private async inboxCopy(
		config: MailboxConfig,
		message: NormalizedMailMessage,
	) {
		if (config.source === "import") return false;
		if (config.source === "gmail") return message.inbox === true;
		if (!message.folderId) return false;
		const folder =
			config.mailboxAccountId && !config.legacyFolderIds
				? await this.db.mailboxAccountFolder.findFirst({
						where: {
							id: message.folderId,
							mailboxAccountId: config.mailboxAccountId,
						},
						select: { kind: true },
					})
				: await this.db.zohoMailboxFolder.findFirst({
						where: { id: message.folderId, mailbox: { userId: config.userId } },
						select: { kind: true },
					});
		return folder?.kind === "INBOX";
	}

	private async resolveZohoIdentity(
		config: MailboxConfig,
		message: NormalizedMailMessage,
	) {
		if (
			config.source !== "zoho" ||
			!config.mailboxAccountId ||
			config.legacyFolderIds
		)
			return message;
		const second = Math.floor(message.sentAt.getTime() / 1000) * 1000;
		const collision = await this.db.emailMessage.findFirst({
			where: {
				rfcMessageId: message.rfcMessageId,
				NOT: {
					sentAt: { gte: new Date(second), lt: new Date(second + 1000) },
				},
				syncs: {
					some: {
						userId: config.userId,
						mailboxAccountId: config.mailboxAccountId,
					},
				},
			},
			select: { id: true },
		});
		if (!collision) return message;
		const digest = createHash("sha256")
			.update(
				JSON.stringify([message.rfcMessageId, message.sentAt.toISOString()]),
			)
			.digest("hex");
		return {
			...message,
			rfcMessageId: `zoho-${digest}@crm.invalid`,
			originalRfcMessageId:
				message.originalRfcMessageId ?? message.rfcMessageId,
		};
	}

	private async ingest(
		config: MailboxConfig,
		message: NormalizedMailMessage,
		inquiry?: Prisma.WebsiteInquiryUncheckedCreateWithoutMessageInput,
	): Promise<MailIngestionResult> {
		if (inquiry && message.rootMessageId !== message.rfcMessageId)
			message = { ...message, rootMessageId: message.rfcMessageId };
		const access = currentAccess();
		const recoveryCopy = {
			userId: config.userId,
			source: copySource(config, message),
			mailboxAccountId: config.mailboxAccountId ?? null,
			providerDeletedAt: { not: null },
			providerMessageId: { not: message.providerMessageId },
			message: { rfcMessageId: message.rfcMessageId },
		};
		const recoveryMessage = {
			rfcMessageId: message.rfcMessageId,
			syncs: { some: recoveryCopy },
		};
		const merge = () => this.mergeExisting(config, message, !!inquiry);
		const existingMessage =
			access?.userId === config.userId &&
			(config.source === "gmail" || config.source === "zoho") &&
			message.providerMessageId
				? await withAccess(
						{
							...access,
							scopes: {
								...access.scopes,
								EmailMessage: {
									OR: [
										access.scopes.EmailMessage ?? { id: { in: [] } },
										recoveryMessage,
									],
								},
								EmailMessageSync: {
									OR: [
										access.scopes.EmailMessageSync ?? { id: { in: [] } },
										recoveryCopy,
									],
								},
								EmailThread: {
									OR: [
										access.scopes.EmailThread ?? { id: { in: [] } },
										{ messages: { some: recoveryMessage } },
									],
								},
							},
							readScopes: {
								...access.readScopes,
								EmailMessage: {
									OR: [access.readScopes?.EmailMessage ?? {}, recoveryMessage],
								},
								EmailMessageSync: {
									OR: [access.readScopes?.EmailMessageSync ?? {}, recoveryCopy],
								},
							},
							writeScopes: {
								...access.writeScopes,
								EmailMessageSync: {
									OR: [
										access.writeScopes?.EmailMessageSync ??
											access.scopes.EmailMessageSync ?? { id: { in: [] } },
										recoveryCopy,
									],
								},
							},
						},
						merge,
					)
				: await merge();
		if (existingMessage) {
			await persistMailReplyReference(
				this.db,
				existingMessage.messageId,
				message.inReplyTo,
			);
			return existingMessage;
		}

		const threadSelect = {
			messages:
				config.autoCreate && !inquiry
					? {
							where: { websiteInquiry: { isNot: null } },
							select: { id: true },
							take: 1,
						}
					: false,
			id: true,
			companyId: true,
			contactId: true,
			activity: { select: { dealId: true } },
		} as const;
		const threadWhere = (where: Prisma.EmailThreadWhereUniqueInput) =>
			this.db.emailThread.findUnique({ where, select: threadSelect });
		const relatives =
			inquiry || config.source === "import"
				? null
				: await mailThreadRelatives(this.db, config, message);
		const existingThread =
			(relatives?.parentThreadId
				? await threadWhere({ id: relatives.parentThreadId })
				: null) ??
			(await threadWhere({ rootMessageId: message.rootMessageId })) ??
			(relatives?.ancestorThreadId
				? await threadWhere({ id: relatives.ancestorThreadId })
				: null);
		const companyId = existingThread?.companyId ?? null;
		const contactId = existingThread?.contactId ?? null;
		let dealId = existingThread?.activity?.dealId ?? null;
		let allowCreate = false;

		if (!companyId && !contactId) {
			const repliedTo =
				message.direction === EmailDirection.OUTBOUND ||
				(await this.hasOutboundInThread(
					existingThread?.id,
					config.mailboxAddress,
				));
			allowCreate =
				config.autoCreate && repliedTo && !existingThread?.messages?.length;
		}

		if (!dealId && companyId) {
			dealId = await this.inquiryFor(companyId, message);
		}

		let thread = existingThread ? { id: existingThread.id } : null;
		if (!thread) {
			try {
				thread = await this.db.emailThread.create({
					data: {
						rootMessageId: message.rootMessageId,
						subject: message.subject,
						companyId,
						contactId,
						firstMessageAt: message.sentAt,
						lastMessageAt: message.sentAt,
						messageCount: 0,
					},
					select: { id: true },
				});
			} catch (error) {
				if (!isUniqueViolation(error)) throw error;
				thread = await withAccess(null, () =>
					this.db.emailThread.findUnique({
						where: { rootMessageId: message.rootMessageId },
						select: { id: true },
					}),
				);
				if (!thread) throw error;
			}
		}
		if (existingThread && (companyId || contactId))
			await this.db.emailThread.update({
				where: { id: thread.id },
				data: { companyId, contactId },
			});

		let stored: { id: string };
		try {
			stored = await this.db.emailMessage.create({
				data: {
					websiteInquiry: inquiry ? { create: inquiry } : undefined,
					threadId: thread.id,
					rfcMessageId: message.rfcMessageId,
					originalRfcMessageId: message.originalRfcMessageId,
					replyReferences: message.replyReferences,
					inReplyToRfcMessageId: message.inReplyTo
						? normaliseMessageId(message.inReplyTo)
						: null,
					syncedByUserId: config.userId,
					syncs: {
						create: {
							userId: config.userId,
							source: copySource(config, message),
							inbox: message.inbox === true,
							direction: message.direction,
							mailboxAccountId: config.mailboxAccountId,
							providerSent:
								config.source === "gmail" ? (message.gmailSent ?? null) : null,
							folderId:
								config.mailboxAccountId && !config.legacyFolderIds
									? message.folderId
									: null,
							mailboxAddress: config.mailboxAddress.toLowerCase(),
							providerMessageId: message.providerMessageId,
							customerReplyEvent:
								!inquiry &&
								!config.skipAutomation &&
								config.source !== "import" &&
								message.direction === EmailDirection.INBOUND
									? {
											create: {
												receivedAt: mailReceivedAt(message.receivedAt),
											},
										}
									: undefined,
						},
					},
					gmailMessageId:
						config.source === "gmail" ? message.providerMessageId : null,
					zohoMessageId:
						config.source === "zoho" ? message.providerMessageId : null,
					zohoMailboxFolderId:
						config.source === "zoho" &&
						(!config.mailboxAccountId || config.legacyFolderIds)
							? message.folderId
							: null,
					direction: message.direction,
					fromEmail: message.from.email,
					fromName: message.from.name,
					recipients: message.recipients,
					replyTo: message.replyTo,
					autoResponse: message.autoResponse ?? false,
					returnPath: mailReturnPath(message.returnPath),
					autoReplyEvents:
						!inquiry &&
						!config.skipAutomation &&
						config.mailboxAccountId &&
						config.source !== "import" &&
						message.direction === EmailDirection.INBOUND
							? {
									create: {
										userId: config.userId,
										mailboxAccountId: config.mailboxAccountId,
									},
								}
							: undefined,
					subject: message.subject,
					snippet: snippetOf(message.body),
					body: message.body || null,
					bodyHtml: message.bodyHtml,
					sentAt: message.sentAt,
					isRead: message.isRead,
					starred: message.starred,
					attachments: {
						create: message.attachments.map((attachment) => ({
							filename: attachment.filename,
							mimeType: attachment.mimeType,
							size: attachment.size,
							content: Buffer.from(attachment.content),
							contentId: attachment.contentId,
						})),
					},
				},
				select: { id: true },
			});
		} catch (error) {
			if (isUniqueViolation(error)) {
				const resolved = await this.resolveZohoIdentity(config, message);
				if (resolved.rfcMessageId !== message.rfcMessageId)
					return this.ingest(config, resolved, inquiry);
				const winner = await this.mergeExisting(config, message, !!inquiry);
				if (winner) return winner;
			}
			throw error;
		}

		const lastMessageAt = await withAccess(null, async () => {
			const stats = await this.db.emailMessage.aggregate({
				where: { threadId: thread.id },
				_count: { _all: true },
				_min: { sentAt: true },
				_max: { sentAt: true },
			});
			const firstMessageAt = stats._min.sentAt ?? message.sentAt;
			const nextLastMessageAt = stats._max.sentAt ?? message.sentAt;

			await this.db.emailThread.update({
				where: { id: thread.id },
				data: {
					messageCount: stats._count._all,
					firstMessageAt,
					lastMessageAt: nextLastMessageAt,
					...(message.sentAt <= firstMessageAt
						? { subject: message.subject }
						: {}),
				},
			});
			return nextLastMessageAt;
		});

		if (config.createActivity !== false) {
			const existingActivity = await this.db.activity.findUnique({
				where: { emailThreadId: thread.id },
				select: { id: true },
			});
			if (!existingActivity)
				await this.db.activity.create({
					data: {
						type: ActivityType.EMAIL,
						subject: message.subject ?? "(no subject)",
						body: snippetOf(message.body),
						occurredAt: lastMessageAt,
						companyId,
						contactId,
						dealId,
						createdById: config.userId,
						emailThreadId: thread.id,
						meta: {
							synced: true,
							source: config.source === "zoho" ? "zoho-imap" : config.source,
						},
					},
				});
			else
				await this.db.activity.update({
					where: { id: existingActivity.id },
					data: {
						subject: message.subject ?? "(no subject)",
						body: snippetOf(message.body),
						occurredAt: lastMessageAt,
						companyId,
						contactId,
						...(dealId ? { dealId } : {}),
					},
				});
		}

		await this.stamp.touch({ companyId, contactId, dealId }, lastMessageAt);
		const organization =
			this.organization && !config.skipRules
				? await (message.direction === EmailDirection.INBOUND
						? this.organization.applyForIncoming(
								config.userId,
								stored.id,
								config.mailboxAccountId,
							)
						: this.organization.applyForOutgoing(
								config.userId,
								stored.id,
								config.mailboxAccountId,
							))
				: null;
		if (
			!config.skipAutomation &&
			!organization?.blacklisted &&
			!inquiry &&
			!companyId &&
			!contactId
		) {
			await this.agent.mailReceived({
				threadId: thread.id,
				userId: config.userId,
				allowCreate,
			});
		} else if (!config.skipAutomation && !organization?.blacklisted && dealId) {
			await this.agent.inquiryChanged(
				dealId,
				"New mail landed on this inquiry",
				30 * 60_000,
			);
		}

		await persistMailReplyReference(this.db, stored.id, message.inReplyTo);
		return {
			status: "written",
			threadId: thread.id,
			messageId: stored.id,
			linked: Boolean(companyId || contactId),
		};
	}

	private async hasOutboundInThread(
		threadId: string | undefined,
		mailboxAddress: string,
	): Promise<boolean> {
		if (!threadId) return false;
		const found = await this.db.emailMessage.findFirst({
			where: {
				threadId,
				fromEmail: mailboxAddress,
			},
			select: { id: true },
		});
		return found !== null;
	}

	private async inquiryFor(
		companyId: string,
		message: Pick<NormalizedMailMessage, "subject" | "body">,
	): Promise<string | null> {
		const inquiryNumbers = [
			...new Set(
				`${message.subject ?? ""}\n${message.body}`
					.match(/\bINQ-[A-Z0-9-]+\b/gi)
					?.map((value) => value.toUpperCase()) ?? [],
			),
		];
		if (inquiryNumbers.length === 0) return null;

		const matches = await this.db.deal.findMany({
			where: { companyId, inquiryNo: { in: inquiryNumbers } },
			select: { id: true },
		});
		return matches.length === 1 ? (matches[0]?.id ?? null) : null;
	}

	private async mergeExisting(
		config: MailboxConfig,
		message: NormalizedMailMessage,
		inquiry = false,
	): Promise<MailIngestionResult | null> {
		const existing = await this.db.emailMessage.findUnique({
			where: { rfcMessageId: message.rfcMessageId },
			select: {
				id: true,
				threadId: true,
				originalRfcMessageId: true,
				replyReferences: true,
				bodyHtml: true,
				gmailMessageId: true,
				direction: true,
				zohoMessageId: true,
				zohoMailboxFolderId: true,
				_count: { select: { attachments: true } },
				syncs: {
					select: { userId: true, source: true, mailboxAccountId: true },
				},
				thread: { select: { companyId: true, contactId: true } },
			},
		});
		if (!existing) return null;
		const source = copySource(config, message);
		const firstMailboxCopy = !existing.syncs?.some(
			(sync) => sync.userId === config.userId && sync.source === source,
		);

		const enrichment: {
			originalRfcMessageId?: string;
			replyReferences?: string;
			bodyHtml?: string;
			gmailMessageId?: string;
			zohoMessageId?: string;
			zohoMailboxFolderId?: string;
		} = {};
		const mailboxAddress = config.mailboxAddress.toLowerCase();
		if (
			config.source === "gmail" &&
			message.gmailSent === true &&
			message.direction === EmailDirection.OUTBOUND &&
			existing.direction === EmailDirection.INBOUND &&
			message.providerMessageId &&
			existing.gmailMessageId === message.providerMessageId
		) {
			const sameCopy: Prisma.EmailMessageSyncWhereInput = {
				userId: config.userId,
				source,
				mailboxAccountId: config.mailboxAccountId ?? null,
				mailboxAddress: { equals: mailboxAddress, mode: "insensitive" },
				providerMessageId: message.providerMessageId,
			};
			await this.db.emailMessage.updateMany({
				where: {
					id: existing.id,
					direction: EmailDirection.INBOUND,
					syncedByUserId: config.userId,
					fromEmail: { equals: message.from.email, mode: "insensitive" },
					syncs: { some: sameCopy, every: sameCopy },
				},
				data: { direction: EmailDirection.OUTBOUND },
			});
		}
		const receivedSelfCopy =
			config.source === "zoho" &&
			(!config.mailboxAccountId || config.legacyFolderIds) &&
			message.folderId &&
			message.folderId !== existing.zohoMailboxFolderId &&
			message.from.email.toLowerCase() === mailboxAddress &&
			message.recipients.some(
				(recipient) => recipient.email.toLowerCase() === mailboxAddress,
			)
				? await this.db.zohoMailboxFolder.findFirst({
						where: {
							id: message.folderId,
							kind: "INBOX",
							mailbox: { userId: config.userId },
						},
						select: { id: true },
					})
				: null;
		if (!existing.originalRfcMessageId && message.originalRfcMessageId) {
			enrichment.originalRfcMessageId = message.originalRfcMessageId;
		}
		if (!existing.replyReferences && message.replyReferences) {
			enrichment.replyReferences = message.replyReferences;
		}
		if (!existing.bodyHtml && message.bodyHtml) {
			enrichment.bodyHtml = message.bodyHtml;
		}
		if (
			config.source === "gmail" &&
			!existing.gmailMessageId &&
			message.providerMessageId
		) {
			enrichment.gmailMessageId = message.providerMessageId;
		}
		if (
			config.source === "zoho" &&
			(!config.mailboxAccountId || config.legacyFolderIds) &&
			(!existing.zohoMessageId || receivedSelfCopy) &&
			message.providerMessageId
		) {
			enrichment.zohoMessageId = message.providerMessageId;
		}
		if (
			config.source === "zoho" &&
			(!config.mailboxAccountId || config.legacyFolderIds) &&
			(!existing.zohoMailboxFolderId || receivedSelfCopy) &&
			message.folderId
		) {
			enrichment.zohoMailboxFolderId = message.folderId;
		}
		if (Object.keys(enrichment).length > 0) {
			await this.db.emailMessage.update({
				where: { id: existing.id },
				data: enrichment,
			});
		}
		if (existing._count.attachments === 0) {
			await this.storeAttachments(existing.id, message.attachments);
		}
		const previousCopy = await this.db.emailMessageSync.findFirst({
			where: { messageId: existing.id, userId: config.userId, source },
			select: { id: true },
		});
		if (!previousCopy) {
			await this.db.$transaction(async (tx) => {
				await tx.emailMessageSync.create({
					data: {
						messageId: existing.id,
						userId: config.userId,
						source,
						inbox: message.inbox === true,
						direction: message.direction,
						mailboxAccountId: config.mailboxAccountId,
						providerSent:
							config.source === "gmail" ? (message.gmailSent ?? null) : null,
						folderId:
							config.mailboxAccountId && !config.legacyFolderIds
								? message.folderId
								: null,
						mailboxAddress: config.mailboxAddress.toLowerCase(),
						providerMessageId: message.providerMessageId,
						customerReplyEvent:
							!inquiry &&
							!config.skipAutomation &&
							config.source !== "import" &&
							message.direction === EmailDirection.INBOUND
								? { create: { receivedAt: mailReceivedAt(message.receivedAt) } }
								: undefined,
					},
				});
				if (
					!inquiry &&
					!config.skipAutomation &&
					config.mailboxAccountId &&
					message.direction === EmailDirection.INBOUND
				)
					await tx.mailAutoReplyEvent.upsert({
						where: {
							mailboxAccountId_messageId: {
								mailboxAccountId: config.mailboxAccountId,
								messageId: existing.id,
							},
						},
						create: {
							userId: config.userId,
							mailboxAccountId: config.mailboxAccountId,
							messageId: existing.id,
						},
						update: {},
					});
			});
		} else
			await this.db.emailMessageSync.update({
				where: { id: previousCopy.id },
				data: {
					providerDeletedAt: null,
					providerMissingAt: null,
					mailboxAccountId: config.mailboxAccountId,
					providerSent:
						config.source === "gmail" ? (message.gmailSent ?? null) : null,
					direction: message.direction,
					inbox:
						config.source === "gmail"
							? message.inbox === true
							: message.inbox === true
								? true
								: undefined,
					folderId:
						config.mailboxAccountId && !config.legacyFolderIds
							? message.folderId
							: null,
					mailboxAddress: config.mailboxAddress.toLowerCase(),
					providerMessageId:
						config.source === "import" ? undefined : message.providerMessageId,
				},
			});

		return {
			status: "existing",
			threadId: existing.threadId,
			messageId: existing.id,
			linked: Boolean(existing.thread.companyId || existing.thread.contactId),
			firstMailboxCopy,
		};
	}

	private async storeAttachments(
		messageId: string,
		attachments: NormalizedMailMessage["attachments"],
	): Promise<void> {
		if (attachments.length === 0) return;
		await this.db.emailAttachment.createMany({
			data: attachments.map((attachment) => ({
				messageId,
				filename: attachment.filename,
				mimeType: attachment.mimeType,
				size: attachment.size,
				content: Buffer.from(attachment.content),
				contentId: attachment.contentId,
			})),
		});
	}
}

function isUniqueViolation(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		(error as { code?: unknown }).code === "P2002"
	);
}
