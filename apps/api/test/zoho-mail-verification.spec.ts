import { expect, mock, test } from "bun:test";
import type { Db } from "@crm/db";
import { BadRequestException } from "@nestjs/common";
import type { MailIngestionService } from "../src/mail/mail-ingestion.service";
import type { ZohoCredentialsService } from "../src/zoho/zoho-credentials.service";
import { ZohoMailService } from "../src/zoho/zoho-mail.service";

const input = {
	email: "owner@example.test",
	host: "imap.example.test",
	password: "private-test-password",
};

test("tracks selectable physical folders including empty and nested ones on binding", async () => {
	const service = new ZohoMailService(
		{} as Db,
		{} as ZohoCredentialsService,
		{} as MailIngestionService,
	);
	const opened: string[] = [];
	Reflect.set(service, "client", () => ({
		connect: async () => {},
		list: async () => [
			{ path: "INBOX" },
			{ path: "Sales Presentations" },
			{ path: "已发送邮件", specialUse: "\\Sent" },
			{ path: "草稿箱", specialUse: "\\Drafts" },
			{ path: "All", specialUse: "\\All" },
			{ path: "parent", flags: new Set(["\\NoSelect"]) },
			{ path: "parent/Draft orders" },
			{ path: "Archive", specialUse: "\\Archive" },
		],
		mailboxOpen: async (path: string, options: { readOnly: boolean }) => {
			expect(options.readOnly).toBe(true);
			opened.push(path);
			return { uidValidity: 1n, uidNext: 1, exists: 0 };
		},
		close: () => {},
	}));
	const { folders } = await service.verify(input);
	expect(folders.map(({ path, kind }) => [path, kind])).toEqual([
		["INBOX", "INBOX"],
		["已发送邮件", "SENT"],
		["Sales Presentations", "OTHER"],
		["parent/Draft orders", "OTHER"],
		["Archive", "OTHER"],
	]);
	expect(opened).toHaveLength(5);
});

for (const scenario of [
	{
		stage: "connect",
		properties: { authenticationFailed: true },
		expected: "IMAP 登录被拒绝",
	},
	{
		stage: "connect",
		properties: { responseText: "IMAP access is disabled" },
		expected: "IMAP 访问未启用",
	},
	{
		stage: "connect",
		properties: { code: "ETIMEDOUT" },
		expected: "连接 IMAP 服务器超时",
	},
	{
		stage: "connect",
		properties: { code: "GREETING_TIMEOUT" },
		expected: "连接 IMAP 服务器超时",
	},
	{
		stage: "connect",
		properties: { code: "ClosedAfterConnectTLS" },
		expected: "无法连接 IMAP 服务器",
	},
	{ stage: "list", properties: {}, expected: "读取 IMAP 文件夹列表失败" },
	{ stage: "mailboxOpen", properties: {}, expected: "读取 IMAP 文件夹失败" },
]) {
	test(`mailbox verification reports safe ${scenario.stage} failure: ${scenario.expected}`, async () => {
		const service = new ZohoMailService(
			{} as Db,
			{} as ZohoCredentialsService,
			{} as MailIngestionService,
		);
		const failure = Object.assign(new Error("Command failed"), {
			...scenario.properties,
			executedCommand: `LOGIN ${input.email} ${input.password}`,
		});
		const close = mock(() => {});
		const client = {
			usable: false,
			connect: async () => {},
			list: async () => [
				{ path: "INBOX" },
				{ path: "Sent", specialUse: "\\Sent" },
			],
			mailboxOpen: async () => ({ uidValidity: 1n, uidNext: 1, exists: 0 }),
			close,
		};
		Reflect.set(client, scenario.stage, async () => {
			throw failure;
		});
		Reflect.set(service, "client", () => client);
		const error = await service.verify(input).then(
			() => null,
			(error: unknown) => error,
		);
		expect(error).toBeInstanceOf(BadRequestException);
		expect(error instanceof Error ? error.message : "").toContain(
			scenario.expected,
		);
		expect(JSON.stringify(error)).not.toContain(input.password);
		expect(JSON.stringify(error)).not.toContain(input.email);
		expect(close).toHaveBeenCalledTimes(1);
	});
}

test("falls back to UID SEARCH ALL when IMAP server omits UIDNEXT (e.g. 263)", async () => {
	const service = new ZohoMailService(
		{} as never,
		{} as never,
		{} as never,
	);
	let currentPath = "";
	const client = {
		usable: true,
		connect: async () => {},
		logout: async () => {},
		close: () => {},
		list: async () => [
			{ path: "INBOX" },
			{ path: "已发送" },
			{ path: "空目录" },
		],
		mailboxOpen: async (path: string) => {
			currentPath = path;
			if (path === "空目录") return { uidValidity: 10n, exists: 0 };
			return { uidValidity: path === "INBOX" ? 1n : 2n, exists: 3 };
		},
		search: async () => {
			if (currentPath === "INBOX") return [12, 45, 99];
			if (currentPath === "已发送") return [5, 8];
			return [];
		},
	};
	Reflect.set(service, "client", () => client);
	const verified = await service.verify({
		email: "lucy@pangoo.biz",
		host: "imap.263.net",
		password: "secret",
	});
	expect(verified.folders).toEqual([
		{ kind: "INBOX", path: "INBOX", snapshot: { uidValidity: "1", lastUid: 99 } },
		{ kind: "SENT", path: "已发送", snapshot: { uidValidity: "2", lastUid: 8 } },
		{ kind: "OTHER", path: "空目录", snapshot: { uidValidity: "10", lastUid: 0 } },
	]);
});
