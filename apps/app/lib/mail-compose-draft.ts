import type {
	ComposeAddress,
	ComposeDraft,
} from "@/app/(app)/[slug]/mail/compose-dialog";

export function composeFromDraft(draft: {
	id: string;
	senderOwnerId?: string | null;
	senderAccountId?: string | null;
	senderAliasId?: string | null;
	trackingRequested?: boolean;
	readReceiptRequested?: boolean;
	urgent?: boolean;
	markPending?: boolean;
	privateNote?: string | null;
	contentVersion: string;
	threadId: string | null;
	inReplyTo: string | null;
	references: string | null;
	to: ComposeAddress[];
	cc: ComposeAddress[];
	bcc: ComposeAddress[];
	subject: string;
	body: string;
	editorDocument?: unknown;
	composeMode?: string;
	originMessageId?: string | null;
	attachments: {
		id: string;
		filename: string;
		mimeType: string | null;
		size: number;
	}[];
}): ComposeDraft {
	return {
		draftId: draft.id,
		senderOwnerId: draft.senderOwnerId,
		senderAccountId: draft.senderAccountId,
		senderAliasId: draft.senderAliasId,
		trackingRequested: draft.trackingRequested,
		readReceiptRequested: draft.readReceiptRequested,
		urgent: draft.urgent,
		markPending: draft.markPending,
		privateNote: draft.privateNote,
		contentVersion: draft.contentVersion,
		threadId: draft.threadId ?? undefined,
		inReplyTo: draft.inReplyTo ?? undefined,
		references: draft.references ?? undefined,
		to: draft.to,
		cc: draft.cc,
		bcc: draft.bcc,
		subject: draft.subject,
		body: draft.body,
		editorDocument: draft.editorDocument,
		composeMode: draft.composeMode as ComposeDraft["composeMode"],
		originMessageId: draft.originMessageId,
		attachments: draft.attachments,
	};
}
