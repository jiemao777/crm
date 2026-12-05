import { Injectable } from "@nestjs/common";
import { GoogleApiClient, type GoogleResult } from "./google-api.client";
import type { GmailPart } from "./mime";

const BASE = "https://gmail.googleapis.com/gmail/v1/users/me";

export type GmailMessage = {
	id?: string;
	threadId?: string;
	labelIds?: string[];
	snippet?: string;
	internalDate?: string;
	historyId?: string;
	payload?: GmailPart;
};

export type MessageList = {
	messages?: { id?: string; threadId?: string }[];
	nextPageToken?: string;
	resultSizeEstimate?: number;
};

export type HistoryList = {
	history?: {
		id?: string;
		messagesAdded?: { message?: { id?: string; threadId?: string } }[];
		messagesDeleted?: { message?: { id?: string; threadId?: string } }[];
		labelsAdded?: {
			message?: { id?: string; threadId?: string };
			labelIds?: string[];
		}[];
		labelsRemoved?: {
			message?: { id?: string; threadId?: string };
			labelIds?: string[];
		}[];
	}[];
	nextPageToken?: string;
	historyId?: string;
};

export type LabelList = {
	labels?: {
		id?: string;
		name?: string;
		type?: string;
		labelListVisibility?: string;
	}[];
};

export type Profile = {
	emailAddress?: string;
	historyId?: string;
};

export const WORK_MAIL_QUERY =
	"-in:chats -category:promotions -category:social -category:forums";

@Injectable()
export class GmailClient {
	constructor(private readonly api: GoogleApiClient) {}

	async profile(accessToken: string): Promise<GoogleResult<Profile>> {
		return this.api.get<Profile>(`${BASE}/profile`, accessToken);
	}

	async listMessages(
		accessToken: string,
		options: {
			after: Date;
			before: Date;
			pageToken?: string;
			maxResults?: number;
		},
	): Promise<GoogleResult<MessageList>> {
		const after = Math.floor(options.after.getTime() / 1000);
		const before = Math.ceil(options.before.getTime() / 1000);

		return this.api.get<MessageList>(`${BASE}/messages`, accessToken, {
			q: `${WORK_MAIL_QUERY} after:${after} before:${before}`,
			maxResults: options.maxResults ?? 100,
			pageToken: options.pageToken,
		});
	}

	async listSentMessages(
		accessToken: string,
		options: { after: Date; before: Date; pageToken?: string },
	): Promise<GoogleResult<MessageList>> {
		return this.api.get<MessageList>(`${BASE}/messages`, accessToken, {
			q: `in:sent after:${Math.floor(options.after.getTime() / 1000)} before:${Math.ceil(options.before.getTime() / 1000)}`,
			maxResults: 120,
			pageToken: options.pageToken,
		});
	}

	async listHistory(
		accessToken: string,
		options: { startHistoryId: string; pageToken?: string },
	): Promise<GoogleResult<HistoryList>> {
		return this.api.get<HistoryList>(`${BASE}/history`, accessToken, {
			startHistoryId: options.startHistoryId,
			historyTypes: [
				"messageAdded",
				"messageDeleted",
				"labelAdded",
				"labelRemoved",
			],
			maxResults: 500,
			pageToken: options.pageToken,
		});
	}

	async listLabels(accessToken: string): Promise<GoogleResult<LabelList>> {
		return this.api.get<LabelList>(`${BASE}/labels`, accessToken);
	}

	async getMessage(
		accessToken: string,
		id: string,
	): Promise<GoogleResult<GmailMessage>> {
		return this.api.get<GmailMessage>(`${BASE}/messages/${id}`, accessToken, {
			format: "full",
		});
	}

	async getAttachment(
		accessToken: string,
		messageId: string,
		attachmentId: string,
	): Promise<GoogleResult<{ data?: string; size?: number }>> {
		return this.api.get(
			`${BASE}/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`,
			accessToken,
		);
	}
}
