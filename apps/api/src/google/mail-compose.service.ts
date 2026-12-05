import { randomUUID } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import {
	mailboxAccountMessages,
	readableMailMessages,
} from "@crm/db/mail-access";
import {
	applyMailDefaultFormatting,
	applyMailPlaceholders,
	insertMailSignature,
	type MailDocument,
	type MailNode,
	mailPlaceholderNames,
	plainMailDocument,
	readMailDocument,
	remapMailAssets,
	renderMailDocument,
} from "@crm/db/mail-content";
import {
	mailComposeScenario,
	normalizeMailSubjectPrefix,
} from "@crm/db/mail-preferences";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { assertInlineImage } from "../mail/mail-inline-image";
import {
	accountCanSend,
	assertMailboxAccount,
} from "../mail-accounts/mail-account-access";
import { assertMailDraftEditable } from "../mail-automation/mail-job-lock";
import { MailLibraryService } from "../mail-library/mail-library.service";
import { MailSettingsService } from "../mail-settings/mail-settings.service";
import { editableMailHtml } from "./editable-mail-html";
import {
	assertAttachmentSize,
	contentVersion,
	DRAFT_SELECT,
	EmailDraftService,
	presentDraft,
} from "./email-draft.service";
import { saveDraftInput } from "./google.contracts";
import { mailCollisionInput, mailCollisions } from "./mail-collision";
import { inlineContentId, referencedMailImages } from "./mail-quote-images";
import {
	prepareQuotationMailAttachment,
	prepareQuotationPrefill,
	quotationMailAttachmentInput,
	quotationPrefillInput,
	readQuotationMailSnapshot,
} from "./quotation-mail-attachment";

export const initialComposeMessageInput = saveDraftInput.pick({
	to: true,
	subject: true,
	body: true,
});
export const startComposeInput = z
	.object({
		mode: z.enum(["NEW", "REPLY", "REPLY_ALL", "FORWARD"]),
		messageId: z.string().min(1).optional(),
		mailboxAccountId: z.string().min(1).max(100).optional(),
		values: z
			.object({
				customerName: z.string().max(200).optional(),
				companyName: z.string().max(200).optional(),
			})
			.optional(),
		omitAttachmentIds: z.array(z.string()).max(100).default([]),
		initialMessage: initialComposeMessageInput.optional(),
		quotation: quotationMailAttachmentInput.optional(),
		quotationPrefill: quotationPrefillInput.optional(),
	})
	.refine(
		(input) =>
			!input.quotationPrefill ||
			(!input.quotation && !input.initialMessage && input.mode !== "FORWARD"),
		{ message: "报价预填只适用于新建或回复草稿" },
	)
	.refine((input) => !input.initialMessage || input.mode === "NEW", {
		message: "Initial message content is only supported for new drafts.",
		path: ["initialMessage"],
	})
	.refine(
		(input) =>
			!input.quotation || (input.mode === "NEW" && !input.initialMessage),
		{
			message:
				"Quotation attachments require a new draft without caller-provided content.",
			path: ["quotation"],
		},
	);
export const applyLibraryInput = z.object({
	draftId: z.string(),
	expectedContentVersion: z.string().regex(/^[a-f0-9]{64}$/),
	templateId: z.string().optional(),
	templateVersion: z.number().int().min(0).optional(),
	mode: z.enum(["insert", "replace"]).default("insert"),
	values: z
		.object({
			customerName: z.string().max(200).optional(),
			companyName: z.string().max(200).optional(),
		})
		.default({}),
});
type Asset = {
	id: string;
	filename: string;
	mimeType: string | null;
	size: number;
	content: Uint8Array;
};

@Injectable()
export class MailComposeService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly drafts: EmailDraftService,
		private readonly library: MailLibraryService,
		private readonly settings: MailSettingsService = new MailSettingsService(
			db,
			library,
		),
	) {}
	async collisions(input: z.input<typeof mailCollisionInput>, userId: string) {
		return mailCollisions(this.db, userId, input);
	}
	async start(input: z.infer<typeof startComposeInput>, userId: string) {
		const validated = startComposeInput.safeParse(input);
		if (!validated.success)
			throw new BadRequestException("Invalid compose input.");
		input = validated.data;
		await requireWorkspaceRole(this.db, userId);
		if (input.quotation || input.quotationPrefill)
			await new AccessService(this.db).requestContext(
				userId,
				"google.startCompose",
				true,
			);
		const quotationAttachment = input.quotationPrefill
			? await prepareQuotationPrefill(this.db, userId, input.quotationPrefill)
			: input.quotation
				? await prepareQuotationMailAttachment(this.db, userId, input.quotation)
				: null;
		if (quotationAttachment && input.mode === "NEW")
			input = { ...input, initialMessage: quotationAttachment.initialMessage };
		const result = await this.db
			.$transaction(
				async (tx) => {
					const commit = async () => {
						if (quotationAttachment) {
							const snapshot = await readQuotationMailSnapshot(
								tx as Db,
								userId,
								quotationAttachment.ref,
								input.quotationPrefill,
							);
							if (snapshot.fingerprint !== quotationAttachment.fingerprint)
								throw new ConflictException(
									"报价内容或收件人已变更，请刷新后重新创建邮件",
								);
						}
						const user = await tx.user.findUniqueOrThrow({
							where: { id: userId },
							select: { name: true, email: true },
						});
						const zoho = await tx.zohoMailbox.findUnique({
							where: { userId },
							select: { email: true },
						});
						const ownAccounts = await tx.mailboxAccount.findMany({
							where: { userId },
							select: {
								email: true,
								aliases: {
									where: { verifiedAt: { not: null } },
									select: { email: true },
								},
							},
						});
						const own = new Set(
							[
								user.email,
								zoho?.email,
								...ownAccounts.flatMap((account) => [
									account.email,
									...account.aliases.map((alias) => alias.email),
								]),
							]
								.filter((email): email is string => !!email)
								.map((email) => email.toLowerCase()),
						);
						const source =
							input.mode === "NEW"
								? null
								: await tx.emailMessage.findFirst({
										where: {
											id: input.messageId ?? "",
											...readableMailMessages(userId),
										},
										include: {
											websiteInquiry: {
												select: { customerEmail: true, customerName: true },
											},
											attachments: true,
											syncs: {
												select: {
													userId: true,
													source: true,
													mailboxAccountId: true,
													direction: true,
												},
											},
										},
									});
						if (input.mode !== "NEW" && !source)
							throw new NotFoundException(
								"The selected original message is not in your mailbox.",
							);
						let senderOwnerId = userId;
						let senderAccountId: string | null = null;
						const personal = await this.settings.preferences({}, userId, tx);
						if (source) {
							const ownCopies = source.syncs.filter(
								(sync) => sync.userId === userId,
							);
							const distributedOnly =
								ownCopies.some((sync) => sync.source === "crm-distribution") &&
								!ownCopies.some((sync) => sync.source !== "crm-distribution") &&
								source.syncedByUserId !== userId;
							if (distributedOnly) {
								const candidates = await tx.mailboxAccount.findMany({
									where: { userId },
									orderBy: { createdAt: "asc" },
								});
								const selected =
									input.mailboxAccountId ??
									personal.effective.defaultSenderMailboxAccountId;
								const ownSender = selected
									? candidates.find((account) => account.id === selected)
									: candidates.find(accountCanSend);
								if (!ownSender || !accountCanSend(ownSender))
									throw new BadRequestException(
										"请先绑定本人邮箱后再回复或转发。",
									);
								await assertMailboxAccount(tx, userId, ownSender.id, "send");
								senderAccountId = ownSender.id;
								own.add(ownSender.email.toLowerCase());
							} else {
								const sourceAccountIds = [
									...new Set(
										source.syncs
											.map((sync) => sync.mailboxAccountId)
											.filter((id): id is string => !!id),
									),
								];
								const legacyCandidates =
									!sourceAccountIds.length && !input.mailboxAccountId
										? await tx.mailboxAccount.findMany({
												where: { legacyDefault: true },
											})
										: [];
								let legacyAccountId: string | undefined;
								let legacyCopyFound = false;
								if (legacyCandidates.length) {
									const allowed = await new AccessService(tx as Db).mailboxes(
										userId,
									);
									for (const candidate of legacyCandidates.sort(
										(left, right) =>
											Number(right.userId === userId) -
											Number(left.userId === userId),
									)) {
										if (
											await tx.emailMessage.count({
												where: {
													id: source.id,
													AND: [
														mailboxAccountMessages(
															candidate.userId,
															candidate.id,
															{
																email: candidate.email,
																provider: candidate.provider,
															},
														),
													],
												},
											})
										) {
											legacyCopyFound = true;
											if (
												!allowed.some(
													(entry) =>
														entry.accountId === candidate.id &&
														entry.canRead &&
														entry.canSend,
												)
											)
												continue;
											legacyAccountId = candidate.id;
											break;
										}
									}
								}
								if (legacyCopyFound && !legacyAccountId)
									throw new BadRequestException(
										"The original mailbox has not authorized replies or forwarding.",
									);
								if (
									sourceAccountIds.length ||
									input.mailboxAccountId ||
									legacyAccountId
								) {
									const allowed = await new AccessService(tx as Db).mailboxes(
										userId,
									);
									const requestedAccountId =
										input.mailboxAccountId ?? legacyAccountId;
									const mailbox = requestedAccountId
										? allowed.find(
												(entry) => entry.accountId === requestedAccountId,
											)
										: allowed
												.filter(
													(entry) =>
														entry.accountId &&
														sourceAccountIds.includes(entry.accountId) &&
														entry.canRead &&
														entry.canSend,
												)
												.sort(
													(left, right) =>
														Number(right.ownerId === userId) -
														Number(left.ownerId === userId),
												)[0];
									if (
										!mailbox?.accountId ||
										!mailbox.canRead ||
										!mailbox.canSend
									)
										throw new BadRequestException(
											"The original mailbox has not authorized replies or forwarding.",
										);
									const account = await assertMailboxAccount(
										tx,
										userId,
										mailbox.accountId,
										"read",
									);
									if (
										(await tx.emailMessage.count({
											where: {
												id: source.id,
												AND: [
													mailboxAccountMessages(
														account.userId,
														account.id,
														account.legacyDefault
															? {
																	email: account.email,
																	provider: account.provider,
																}
															: undefined,
													),
												],
											},
										})) !== 1
									)
										throw new BadRequestException(
											"The original message is outside the selected mailbox account.",
										);
									await assertMailboxAccount(
										tx,
										userId,
										mailbox.accountId,
										"send",
									);
									senderOwnerId = account.userId;
									senderAccountId = account.id;
									own.add(account.email.toLowerCase());
									const aliases = await tx.mailboxAlias.findMany({
										where: {
											mailboxAccountId: account.id,
											verifiedAt: { not: null },
										},
										select: { email: true },
									});
									for (const alias of aliases)
										own.add(alias.email.toLowerCase());
								}
								const owners = [
									...new Set(
										[
											source.syncedByUserId,
											...source.syncs.map((sync) => sync.userId),
										].filter((owner): owner is string => !!owner),
									),
								];
								if (!senderAccountId && !owners.includes(userId)) {
									const allowed = await new AccessService(this.db).mailboxes(
										userId,
									);
									const mailbox = allowed.find(
										(entry) =>
											owners.includes(entry.ownerId) &&
											entry.canRead &&
											entry.canSend,
									);
									if (!mailbox)
										throw new BadRequestException("该邮箱未授权回复或转发");
									senderOwnerId = mailbox.ownerId;
									await new AccessService(this.db).assertMailbox(
										userId,
										senderOwnerId,
										"read",
									);
									await new AccessService(this.db).assertMailbox(
										userId,
										senderOwnerId,
										"send",
									);
									const senderMailbox = await tx.zohoMailbox.findUniqueOrThrow({
										where: { userId: senderOwnerId },
										select: { email: true },
									});
									own.add(senderMailbox.email.toLowerCase());
								}
							}
						} else {
							const selected =
								input.mailboxAccountId ??
								personal.effective.defaultSenderMailboxAccountId;
							if (selected) {
								const account = await assertMailboxAccount(
									tx,
									userId,
									selected,
									"send",
								);
								senderOwnerId = account.userId;
								senderAccountId = account.id;
								own.add(account.email.toLowerCase());
							}
						}
						const preferences =
							senderAccountId && senderOwnerId === userId
								? (
										await this.settings.preferences(
											{ mailboxAccountId: senderAccountId },
											userId,
											tx,
										)
									).effective
								: personal.effective;
						const forward = input.mode === "FORWARD";
						const sourceDirection = source
							? (source.syncs.find(
									(sync) =>
										sync.direction &&
										(senderAccountId
											? sync.mailboxAccountId === senderAccountId
											: sync.userId === senderOwnerId &&
												!sync.mailboxAccountId),
								)?.direction ?? source.direction)
							: null;
						let copyOriginalImages = true;
						const referencedImages = referencedMailImages(source?.bodyHtml);
						if (
							source?.attachments.some(
								(attachment) =>
									!input.omitAttachmentIds.includes(attachment.id) &&
									(forward ||
										(!!attachment.contentId &&
											referencedImages.has(
												inlineContentId(attachment.contentId),
											))),
							)
						) {
							try {
								if (senderAccountId)
									await assertMailboxAccount(
										tx,
										userId,
										senderAccountId,
										"download",
									);
								else
									await new AccessService(tx as Db).assertMailbox(
										userId,
										senderOwnerId,
										"download",
									);
							} catch (error) {
								if (forward || !(error instanceof ForbiddenException))
									throw error;
								copyOriginalImages = false;
							}
						}
						const recipients = source
							? addressList(source.recipients).filter(
									(address) =>
										address.kind !== "bcc" &&
										!own.has(address.email.toLowerCase()),
								)
							: [];
						const seen = new Set<string>();
						const unique = (values: { email: string; name: string | null }[]) =>
							values.filter((value) => {
								const key = value.email.toLowerCase();
								if (seen.has(key) || own.has(key)) return false;
								seen.add(key);
								return true;
							});
						const inquiry = forward ? null : source?.websiteInquiry;
						if (inquiry && source) seen.add(source.fromEmail.toLowerCase());
						const to = inquiry
							? unique(
									inquiry.customerEmail
										? [
												{
													email: inquiry.customerEmail,
													name: inquiry.customerName,
												},
											]
										: [],
								)
							: input.initialMessage
								? input.initialMessage.to.flatMap((address) => {
										const key = address.email.toLowerCase();
										if (seen.has(key)) return [];
										seen.add(key);
										return [{ email: key, name: address.name?.trim() || null }];
									})
								: source && !forward
									? unique(
											sourceDirection === "INBOUND"
												? inboundReplyRecipients(source)
												: recipients.filter((address) => address.kind === "to"),
										)
									: [];
						const cc =
							source && !inquiry && input.mode === "REPLY_ALL"
								? unique(recipients)
								: [];
						const defaultRecipients = (addresses: string[]) =>
							addresses.flatMap((email) => {
								const key = email.toLowerCase();
								if (seen.has(key)) return [];
								seen.add(key);
								return [{ email, name: null }];
							});
						cc.push(...defaultRecipients(preferences.defaultCc));
						const bcc = defaultRecipients(preferences.defaultBcc);
						const subject =
							input.initialMessage?.subject ?? source?.subject ?? "";
						const draft = await tx.emailDraft.create({
							data: {
								userId,
								senderAccountId,
								senderOwnerId: senderOwnerId === userId ? null : senderOwnerId,
								threadId: source && !forward ? source.threadId : null,
								inReplyTo:
									source && !forward
										? `<${originalMessageId(source).replace(/[<>]/g, "")}>`
										: null,
								references:
									source && !forward
										? `<${originalMessageId(source).replace(/[<>]/g, "")}>`
										: null,
								originMessageId: source?.id,
								composeMode: forward ? "FORWARD" : source ? "REPLY" : "NEW",
								to,
								cc,
								bcc,
								trackingRequested: preferences.defaultTracking,
								readReceiptRequested: preferences.defaultReadReceipt,
								subject: source
									? normalizeMailSubjectPrefix(
											subject,
											forward ? "forward" : "reply",
											preferences.mergeSubjectPrefixes,
										)
									: subject,
							},
						});
						if (quotationAttachment?.content)
							await tx.emailDraftAttachment.create({
								data: {
									draftId: draft.id,
									filename: quotationAttachment.filename,
									mimeType: quotationAttachment.mimeType,
									size: quotationAttachment.content.length,
									content: Uint8Array.from(quotationAttachment.content),
								},
							});
						let document = plainMailDocument(input.initialMessage?.body ?? "");
						const notices: string[] = [];
						if (!copyOriginalImages)
							notices.push(
								"Original inline images were omitted because attachment download is not authorized.",
							);
						let total = quotationAttachment?.content?.length ?? 0;
						if (source) {
							const quote: MailNode[] = quoteHeader(
								source,
								addressList(source.recipients),
								personal.effective.timeZone,
							);
							const images = new Map<string, MailNode>();
							const omitted: MailNode[] = [];
							for (const attachment of source.attachments) {
								const referenced =
									!!attachment.contentId &&
									referencedImages.has(inlineContentId(attachment.contentId));
								if (input.omitAttachmentIds.includes(attachment.id)) {
									omitted.push(
										...plainMailDocument(
											`[Attachment explicitly omitted: ${attachment.filename}]`,
										).content,
									);
									continue;
								}
								if (!forward && !referenced) continue;
								if (!copyOriginalImages) {
									omitted.push(
										...plainMailDocument(
											`[Inline image omitted because attachment download is not authorized: ${attachment.filename}]`,
										).content,
									);
									continue;
								}
								if (
									attachment.content === null ||
									attachment.size === null ||
									attachment.content.byteLength !== attachment.size
								) {
									if (forward)
										throw new BadRequestException(
											"The selected original has an unavailable attachment. Review it and explicitly omit that attachment before forwarding.",
										);
									omitted.push(
										...plainMailDocument(
											`[Inline image unavailable: ${attachment.filename}]`,
										).content,
									);
									continue;
								}
								assertAttachmentSize(attachment.size, total);
								total += attachment.size;
								const imageKey = inlineContentId(attachment.contentId);
								let inline = referenced && !images.has(imageKey);
								try {
									if (inline)
										assertInlineImage(attachment.content, attachment.mimeType);
								} catch {
									inline = false;
								}
								const cid = inline ? `image-${randomUUID()}@crm.local` : null;
								const width = referencedImages.get(imageKey);
								await tx.emailDraftAttachment.create({
									data: {
										draftId: draft.id,
										sourceMessageId: source.id,
										filename: attachment.filename,
										mimeType: attachment.mimeType,
										size: attachment.size,
										content: attachment.content,
										contentId: cid,
									},
								});
								if (cid)
									images.set(imageKey, {
										type: "image",
										attrs: {
											assetId: cid.slice(0, cid.indexOf("@")),
											alt: attachment.filename,
											...(width === undefined ? {} : { width }),
										},
									});
								else if (referenced)
									omitted.push(
										...plainMailDocument(
											`[Inline image preserved as an attachment: ${attachment.filename}]`,
										).content,
									);
							}
							const formatted = editableMailHtml(
								source.bodyHtml ?? "",
								images,
								{
									quote: true,
								},
							);
							if (formatted) {
								quote.push(...formatted.content);
							} else {
								quote.push(...plainMailDocument(source.body ?? "").content);
								if (images.size)
									quote.push({
										type: "paragraph",
										content: [...images.values()],
									});
								if (source.bodyHtml)
									notices.push(
										"The original layout could not be imported. Review the quoted text before sending.",
									);
							}
							quote.push(...omitted);
							document = readMailDocument({
								type: "doc",
								content: [
									...document.content,
									{ type: "blockquote", content: quote },
								],
							});
						}
						const template = input.initialMessage
							? null
							: await this.settings.defaultTemplateForCompose(
									userId,
									senderAccountId && senderOwnerId === userId
										? senderAccountId
										: undefined,
									mailComposeScenario(input.mode),
									tx,
								);
						if (template) {
							const values = { ...input.values, senderName: user.name };
							const missing = mailPlaceholderNames(
								template.document,
								template.row.subject,
							).filter((name) => !values[name]?.trim());
							if (missing.length)
								notices.push(
									`Default template requires ${missing.join(", ")}. Apply it from the template library after providing those values.`,
								);
							else {
								const filled = applyMailPlaceholders(
									template.document,
									template.row.subject,
									values,
								);
								const mapped = await this.copyAssets(
									tx,
									draft.id,
									filled.document,
									template.assets,
									total,
								);
								total += template.assets.reduce(
									(sum, asset) => sum + asset.size,
									0,
								);
								document = readMailDocument({
									type: "doc",
									content: [
										...mapped.content,
										...document.content.filter(
											(node) => node.type === "blockquote",
										),
									],
								});
								if (!source)
									await tx.emailDraft.update({
										where: { id: draft.id },
										data: { subject: filled.subject },
									});
							}
						}
						if (quotationAttachment?.bodyTable.length) {
							const idx = document.content.findIndex(
								(n) => n.type === "blockquote",
							);
							const content = [...document.content];
							content.splice(
								idx < 0 ? content.length : idx,
								0,
								...quotationAttachment.bodyTable,
							);
							try {
								document = readMailDocument({ type: "doc", content });
							} catch {
								throw new BadRequestException(
									"报价表超过邮件正文容量，请取消正文插表并选择报价附件",
								);
							}
						}
						document = applyMailDefaultFormatting(document, preferences);
						const signature = await this.library.signatureForUse(userId, tx);
						if (signature) {
							const mapped = await this.copyAssets(
								tx,
								draft.id,
								signature.document,
								signature.assets,
								total,
							);
							const filled = applyMailPlaceholders(mapped, "", {
								senderName: user.name,
							});
							document = insertMailSignature(document, {
								type: "signature",
								attrs: { key: `${signature.row.id}-${signature.row.version}` },
								content: filled.document.content,
							});
						}
						await this.saveBody(tx, draft.id, document);
						return { id: draft.id, notices, preferences };
					};
					if (!quotationAttachment) return commit();
					const fresh = await new AccessService(tx as Db).requestContext(
						userId,
						"google.startCompose",
						true,
					);
					return fresh ? withAccess(fresh, commit) : commit();
				},
				{
					timeout: 30000,
					maxWait: 10000,
					...(quotationAttachment
						? { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
						: {}),
				},
			)
			.catch((error: unknown) => {
				if (
					quotationAttachment &&
					error instanceof Prisma.PrismaClientKnownRequestError &&
					error.code === "P2034"
				)
					throw new ConflictException("报价或邮件已变更，请刷新后重新创建邮件");
				throw error;
			});
		return {
			draft: await this.drafts.get(result.id, userId),
			notices: result.notices,
			preferences: result.preferences,
		};
	}
	async apply(input: z.infer<typeof applyLibraryInput>, userId: string) {
		await requireWorkspaceRole(this.db, userId);
		return this.db.$transaction(
			async (tx) => {
				await tx.$queryRaw`SELECT "id" FROM "emailDraft" WHERE "id" = ${input.draftId} AND "userId" = ${userId} FOR UPDATE`;
				const draft = await tx.emailDraft.findFirst({
					where: { id: input.draftId, userId },
					include: { attachments: true },
				});
				if (!draft) throw new NotFoundException("Draft not found.");
				await assertMailDraftEditable(tx, draft.id);
				if (
					!["DRAFT", "FAILED"].includes(draft.status) ||
					contentVersion(draft) !== input.expectedContentVersion
				)
					throw new ConflictException(
						"The draft changed. Reopen it before applying content.",
					);
				let document = draft.editorDocument
					? readMailDocument(draft.editorDocument)
					: plainMailDocument(draft.body);
				const total = draft.attachments.reduce(
					(sum, file) => sum + file.size,
					0,
				);
				const user = await tx.user.findUniqueOrThrow({
					where: { id: userId },
					select: { name: true },
				});
				if (input.templateId) {
					const template = await this.library.templateForUse(
						input.templateId,
						userId,
						tx,
					);
					if (input.templateVersion !== template.row.version)
						throw new ConflictException(
							"The template changed. Preview it again.",
						);
					const filled = applyMailPlaceholders(
						template.document,
						template.row.subject,
						{ ...input.values, senderName: user.name },
					);
					const mapped = await this.copyAssets(
						tx,
						draft.id,
						filled.document,
						template.assets,
						total,
					);
					const retained =
						input.mode === "replace"
							? document.content.filter(
									(node) =>
										node.type === "signature" || node.type === "blockquote",
								)
							: [...document.content];
					const insertion = retained.findIndex(
						(node) => node.type === "signature" || node.type === "blockquote",
					);
					retained.splice(
						insertion < 0 ? retained.length : insertion,
						0,
						...mapped.content,
					);
					document = readMailDocument({ type: "doc", content: retained });
					await tx.emailDraft.update({
						where: { id: draft.id },
						data: {
							subject:
								input.mode === "replace"
									? filled.subject
									: draft.subject || filled.subject,
						},
					});
				} else {
					const signature = await this.library.signatureForUse(userId, tx);
					if (!signature)
						throw new NotFoundException(
							"Configure a personal signature first.",
						);
					const key = `${signature.row.id}-${signature.row.version}`;
					if (
						document.content.some(
							(node) => node.type === "signature" && node.attrs?.key === key,
						)
					)
						return presentDraft(
							await tx.emailDraft.findUniqueOrThrow({
								where: { id: draft.id },
								select: DRAFT_SELECT,
							}),
						);
					const mapped = await this.copyAssets(
						tx,
						draft.id,
						signature.document,
						signature.assets,
						total,
					);
					const filled = applyMailPlaceholders(mapped, "", {
						senderName: user.name,
					});
					document = insertMailSignature(document, {
						type: "signature",
						attrs: { key },
						content: filled.document.content,
					});
				}
				const { effective } = await this.settings.preferences(
					{
						mailboxAccountId:
							draft.senderAccountId &&
							(draft.senderOwnerId ?? userId) === userId
								? draft.senderAccountId
								: undefined,
					},
					userId,
					tx,
				);
				await this.saveBody(
					tx,
					draft.id,
					applyMailDefaultFormatting(document, effective),
				);
				return presentDraft(
					await tx.emailDraft.findUniqueOrThrow({
						where: { id: draft.id },
						select: DRAFT_SELECT,
					}),
				);
			},
			{ timeout: 30000, maxWait: 10000 },
		);
	}
	private async copyAssets(
		tx: Prisma.TransactionClient,
		draftId: string,
		document: MailDocument,
		assets: Asset[],
		total: number,
	) {
		const mapping = new Map<string, string>();
		for (const asset of assets) {
			if (asset.content.byteLength !== asset.size)
				throw new BadRequestException("A library image is incomplete.");
			assertInlineImage(asset.content, asset.mimeType);
			assertAttachmentSize(asset.size, total);
			total += asset.size;
			const cid = `image-${randomUUID()}@crm.local`;
			await tx.emailDraftAttachment.create({
				data: {
					draftId,
					filename: asset.filename,
					mimeType: asset.mimeType,
					size: asset.size,
					content: new Uint8Array(asset.content),
					contentId: cid,
				},
			});
			mapping.set(asset.id, cid.slice(0, cid.indexOf("@")));
		}
		return remapMailAssets(document, mapping);
	}
	private async saveBody(
		tx: Prisma.TransactionClient,
		id: string,
		document: MailDocument,
	) {
		const assets = await tx.emailDraftAttachment.findMany({
			where: { draftId: id },
		});
		const rendered = renderMailDocument(
			document,
			assets.flatMap((asset) =>
				asset.contentId
					? [
							{
								id: asset.contentId.slice(0, asset.contentId.indexOf("@")),
								cid: asset.contentId,
								mimeType: asset.mimeType ?? "",
							},
						]
					: [],
			),
		);
		await tx.emailDraft.update({
			where: { id },
			data: {
				editorDocument: rendered.document as unknown as Prisma.InputJsonValue,
				body: rendered.text,
				bodyHtml: rendered.html,
			},
		});
	}
}
function originalMessageId(message: {
	rfcMessageId: string;
	originalRfcMessageId?: string | null;
}) {
	return message.originalRfcMessageId ?? message.rfcMessageId;
}
export function quoteTime(date: Date, timeZone: string) {
	const parts = Object.fromEntries(
		new Intl.DateTimeFormat("en-US", {
			timeZone,
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
			hourCycle: "h23",
		})
			.formatToParts(date)
			.map((part) => [part.type, part.value]),
	);
	return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

export function quoteHeader(
	source: {
		fromName: string | null;
		fromEmail: string;
		sentAt: Date;
		subject: string | null;
	},
	recipients: { email: string; name: string | null; kind: string }[],
	timeZone: string,
): MailNode[] {
	const style = {
		type: "textStyle" as const,
		attrs: { fontSize: "12px", color: "#333333" },
	};
	const separator: MailNode = {
		type: "paragraph",
		content: [
			{
				type: "text",
				text: "------------------ Original ------------------",
				marks: [
					{ type: "textStyle", attrs: { fontSize: "12px", color: "#000000" } },
				],
			},
		],
	};
	const person = (name: string | null, email: string) =>
		name?.trim() && name.trim().toLowerCase() !== email.toLowerCase()
			? `${name.trim()} <${email}>`
			: email;
	const list = (kind: string) =>
		recipients
			.filter((address) => address.kind === kind)
			.map((address) => person(address.name, address.email))
			.join("; ");
	const rows: [string, string][] = [
		["发件人：", person(source.fromName, source.fromEmail)],
		["发送时间：", quoteTime(source.sentAt, timeZone)],
		["收件人：", list("to")],
		...(list("cc") ? ([["抄送：", list("cc")]] as [string, string][]) : []),
		["主题：", source.subject ?? ""],
	];
	const header: MailNode = {
		type: "table",
		attrs: { layout: "banner" },
		content: [
			{
				type: "tableRow",
				content: [
					{
						type: "tableCell",
						attrs: { colspan: 1, rowspan: 1, background: "#EFEFEF" },
						content: rows.map(([label, value]) => ({
							type: "paragraph",
							content: [
								{ type: "text", text: label, marks: [{ type: "bold" }, style] },
								...(value
									? [
											{
												type: "text" as const,
												text: ` ${value}`,
												marks: [style],
											},
										]
									: []),
							],
						})),
					},
				],
			},
		],
	};
	return [separator, header];
}

function inboundReplyRecipients(source: {
	fromEmail: string;
	fromName: string | null;
	replyTo: unknown;
}) {
	const replyTo = addressList(source.replyTo);
	return replyTo.length
		? replyTo.map(({ email, name }) => ({ email, name }))
		: [{ email: source.fromEmail, name: source.fromName }];
}

function addressList(
	value: unknown,
): { email: string; name: string | null; kind: string }[] {
	return Array.isArray(value)
		? value.flatMap((item) =>
				item && typeof item === "object" && typeof item.email === "string"
					? [
							{
								email: item.email.toLowerCase(),
								name: typeof item.name === "string" ? item.name : null,
								kind: typeof item.kind === "string" ? item.kind : "to",
							},
						]
					: [],
			)
		: [];
}
