import { RESOURCE_ACTIONS } from "@crm/db/access-policy";
import {
	personalizeMailDocument,
	replaceMailVariables,
} from "@crm/db/mail-bulk";
import { mailDocumentText, plainMailDocument } from "@crm/db/mail-content";
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import {
	recoverSendInput,
	sendAttemptInput,
	sendHistoryInput,
} from "../../api/src/google/google.contracts";
import {
	bulkMailActionInput,
	bulkMailInput,
	bulkMailItemsInput,
	cancelScheduledMailInput,
	scheduleMailInput,
} from "../../api/src/mail-automation/mail-automation.contracts";
import {
	deleteMailOrganizationInput,
	saveMailBlacklistInput,
	saveMailFolderInput,
	saveMailLabelInput,
	saveMailRuleInput,
} from "../../api/src/mail-organization/mail-organization.contracts";
import { mailNotificationInput } from "../../api/src/mail-settings/mail-settings.contracts";

const stylesheetFlag = Bun.argv.indexOf("--stylesheet");
const stylesheetPath =
	stylesheetFlag < 0 ? undefined : Bun.argv[stylesheetFlag + 1];
if (
	stylesheetFlag >= 0 &&
	(!stylesheetPath || !(await Bun.file(stylesheetPath).exists()))
)
	throw new Error("Provide an existing stylesheet file after --stylesheet.");

const ownerId = "workflow-fixture-owner";
const createdAt = "2026-10-08T08:00:00.000Z";
const calls: { operation: string; id?: string; action?: string }[] = [];
let restricted = false;
let sourceRevoked = false;
let listError = false;
let attemptsRemoved = false;
let bulkCreated = 0;
let notificationVersion = 0;
let notificationsEnabled = true;
const notificationMessages: {
	id: string;
	threadId: string;
	fromEmail: string;
	fromName: string | null;
	subject: string | null;
	arrivedAt: string;
}[] = [];
type Job = {
	id: string;
	draftId: string;
	bulkId: string | null;
	status: string;
	scheduledAt: string;
	expectedSender: string;
	lastError: string | null;
	version: number;
	createdAt: string;
	updatedAt: string;
	contentHidden: boolean;
	draft: { subject: string; to: string[]; sentAt: string | null };
};
type Bulk = {
	id: string;
	subject: string;
	status: string;
	intervalSeconds: number;
	stopOnError: boolean;
	version: number;
	createdAt: string;
	contentHidden: boolean;
};
const jobs: Job[] = [
	{
		id: "fixture-scheduled",
		draftId: "fixture-draft",
		bulkId: null,
		status: "PENDING",
		scheduledAt: "2026-10-09T01:00:00.000Z",
		expectedSender: "sales@example.test",
		lastError: null,
		version: 0,
		createdAt,
		updatedAt: createdAt,
		contentHidden: false,
		draft: {
			subject: "等待发送的报价",
			to: ["buyer@example.test"],
			sentAt: null,
		},
	},
];
const bulks: Bulk[] = [
	{
		id: "fixture-bulk",
		subject: "客户逐封报价",
		status: "ACTIVE",
		intervalSeconds: 60,
		stopOnError: true,
		version: 0,
		createdAt,
		contentHidden: false,
	},
];
for (let index = 0; index < 55; index++) {
	jobs.push({
		id: `fixture-bulk-message-${String(index).padStart(3, "0")}`,
		draftId: `fixture-bulk-draft-${index}`,
		bulkId: "fixture-bulk",
		status:
			index < 2
				? "SENT"
				: index === 2
					? "REVIEW"
					: index === 3
						? "FAILED"
						: "PENDING",
		scheduledAt: "2026-10-09T01:00:00.000Z",
		expectedSender: "sales@example.test",
		lastError:
			index === 2
				? "Review the submission result before sending again."
				: index === 3
					? "Synthetic failure: invalid recipient."
					: null,
		version: 0,
		createdAt,
		updatedAt: createdAt,
		contentHidden: false,
		draft: {
			subject: `Quote ${index + 1}`,
			to: [`buyer${index + 1}@example.test`],
			sentAt: index < 2 ? createdAt : null,
		},
	});
}
type Setting = { id: string; userId: string; version: number };
type Folder = Setting & {
	name: string;
	parentId: string | null;
	mailboxAccountId: string | null;
};
type Label = Setting & { name: string; color: string };
type Rule = Setting & {
	name: string;
	direction: string;
	enabled: boolean;
	priority: number;
	match: string;
	conditions: unknown;
	actions: unknown;
	stopProcessing: boolean;
	mailboxAccountId: string | null;
};
type Blacklist = Setting & {
	kind: string;
	value: string;
	mailboxAccountId: string | null;
};
const folders: Folder[] = [
	{
		id: "fixture-folder",
		userId: ownerId,
		version: 0,
		name: "历史归档",
		parentId: null,
		mailboxAccountId: null,
	},
	{
		id: "fixture-folder-child",
		userId: ownerId,
		version: 0,
		name: "2026",
		parentId: "fixture-folder",
		mailboxAccountId: "fixture-account",
	},
];
const labels: Label[] = [
	{
		id: "fixture-label",
		userId: ownerId,
		version: 0,
		name: "重点客户",
		color: "blue",
	},
];
const rules: Rule[] = [
	{
		id: "fixture-rule",
		userId: ownerId,
		version: 0,
		name: "报价归档",
		direction: "INCOMING",
		enabled: true,
		priority: 10,
		match: "ALL",
		conditions: [{ field: "subject", operator: "contains", value: "quote" }],
		actions: [
			{ type: "folder", folderId: "fixture-folder" },
			{ type: "label", labelId: "fixture-label" },
		],
		stopProcessing: true,
		mailboxAccountId: null,
	},
];
const blacklist: Blacklist[] = [
	{
		id: "fixture-blacklist",
		userId: ownerId,
		version: 0,
		kind: "ADDRESS",
		value: "spam@example.test",
		mailboxAccountId: null,
	},
];
const accounts = [
	{
		id: "fixture-account",
		email: "sales@example.test",
		label: "销售邮箱",
		enabled: true,
	},
];
const attempts = ["UNKNOWN", "PARTIAL", "ACCEPTED"].map((outcome, index) => ({
	id: `fixture-recovery-${index}`,
	draftId: `fixture-recovery-draft-${index}`,
	messageId: `fixture-recovery-${index}@example.test`,
	fromEmail: "sales@example.test",
	subject: `PRIVATE recovery subject ${index}`,
	to: [{ email: "private-buyer@example.test" }],
	cc: [{ email: "private-manager@example.test" }],
	bcc: [{ email: "private-observer@example.test" }],
	body: `PRIVATE frozen recovery body ${index}`,
	attachments: [
		{
			id: `fixture-snapshot-${index}`,
			filename: "PRIVATE-report.txt",
			mimeType: "text/plain",
			size: 12,
		},
	],
	outcome,
	version: 0,
	error: outcome === "UNKNOWN" ? "PRIVATE synthetic provider error" : null,
	resolution: null as string | null,
	accepted: outcome !== "UNKNOWN" ? ["private-buyer@example.test"] : [],
	rejected: outcome === "PARTIAL" ? ["private-observer@example.test"] : [],
	startedAt: createdAt,
	evidenceMessageId: null as string | null,
	archivedAt: null as string | null,
	resolvedAt: null as string | null,
	canReview: true,
}));
function presentAttempt(row: (typeof attempts)[number]) {
	const { body: _body, attachments: _attachments, ...metadata } = row;
	return {
		...metadata,
		contentHidden: sourceRevoked,
		fromEmail: sourceRevoked ? null : row.fromEmail,
		subject: sourceRevoked ? "" : row.subject,
		to: sourceRevoked ? [] : row.to,
		cc: sourceRevoked ? [] : row.cc,
		bcc: sourceRevoked ? [] : row.bcc,
		error: sourceRevoked ? null : row.error,
		accepted: sourceRevoked ? [] : row.accepted,
		rejected: sourceRevoked ? [] : row.rejected,
	};
}
function readableAttemptList() {
	if (listError)
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "Mail read access revoked in memory fixture.",
		});
	return attemptsRemoved ? [] : attempts;
}
function mutation() {
	if (restricted)
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "Read-only memory fixture.",
		});
}
function stale(): never {
	throw new TRPCError({
		code: "CONFLICT",
		message: "The memory fixture record changed. Refresh before trying again.",
	});
}
function job(id: string) {
	const row = jobs.find((item) => item.id === id);
	if (!row)
		throw new TRPCError({ code: "NOT_FOUND", message: "Send job not found." });
	return row;
}
function presentJob(row: Job) {
	return {
		...row,
		contentHidden: sourceRevoked,
		expectedSender: sourceRevoked ? "" : row.expectedSender,
		lastError: sourceRevoked ? null : row.lastError,
		draft: sourceRevoked ? { subject: "", to: [], sentAt: null } : row.draft,
		canCancel: row.status === "PENDING",
	};
}
function presentBulk(row: Bulk) {
	const items = jobs.filter((item) => item.bulkId === row.id);
	return {
		...row,
		contentHidden: sourceRevoked,
		subject: sourceRevoked ? "" : row.subject,
		total: items.length,
		counts: Object.fromEntries(
			[
				"PENDING",
				"RUNNING",
				"SENT",
				"FAILED",
				"REVIEW",
				"CANCELED",
				"BLOCKED",
			].map((status) => [
				status,
				items.filter((item) => item.status === status).length,
			]),
		),
	};
}
function organization() {
	return { folders, labels, rules, blacklist, accounts };
}
function save<T extends Setting>(
	rows: T[],
	data: Omit<T, keyof Setting> & { id?: string; version: number },
	operation: string,
): T {
	mutation();
	const current = data.id
		? rows.find((item) => item.id === data.id)
		: undefined;
	if (data.id && !current) throw new TRPCError({ code: "NOT_FOUND" });
	if (current && current.version !== data.version) stale();
	const row = {
		...data,
		id: current?.id ?? crypto.randomUUID(),
		userId: ownerId,
		version: current ? current.version + 1 : 0,
	} as T;
	if (current) rows[rows.indexOf(current)] = row;
	else rows.push(row);
	calls.push({ operation, id: row.id });
	return row;
}
const t = initTRPC.create();
const router = t.router({
	mailSettings: t.router({
		notifications: t.procedure
			.input(mailNotificationInput)
			.query(({ input }) => {
				calls.push({ operation: "notification-feed" });
				if (listError || sourceRevoked)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "Mail read access revoked in memory fixture.",
					});
				const checkedAt = new Date().toISOString();
				const startedAt = input.startedAt ?? checkedAt;
				const nextAfter = input.startedAt
					? new Date(
							Math.max(Date.parse(startedAt), Date.parse(checkedAt) - 5000),
						).toISOString()
					: checkedAt;
				return {
					startedAt,
					checkedAt,
					nextAfter,
					nextAfterId: null,
					hasMore: false,
					preferenceVersion: notificationVersion,
					items:
						input.startedAt && notificationsEnabled
							? notificationMessages
									.filter(
										(message) =>
											message.arrivedAt >= startedAt &&
											message.arrivedAt > (input.after ?? startedAt),
									)
									.map(({ arrivedAt: _arrivedAt, ...message }) => message)
							: [],
				};
			}),
	}),
	google: t.router({
		sendAttempts: t.procedure.query(() => {
			calls.push({ operation: "send-attempts" });
			return readableAttemptList()
				.filter((item) => !item.resolvedAt && !item.archivedAt)
				.map(presentAttempt);
		}),
		sendHistory: t.procedure.input(sendHistoryInput).query(() => {
			calls.push({ operation: "send-history" });
			return {
				items: readableAttemptList().map(presentAttempt),
				nextCursor: undefined,
			};
		}),
		sendAttempt: t.procedure.input(sendAttemptInput).query(({ input }) => {
			calls.push({ operation: "send-attempt", id: input.attemptId });
			if (sourceRevoked || listError)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Source mailbox access revoked in memory fixture.",
				});
			const row = readableAttemptList().find(
				(item) => item.id === input.attemptId,
			);
			if (!row) throw new TRPCError({ code: "NOT_FOUND" });
			return {
				...presentAttempt(row),
				body: row.body,
				attachments: row.attachments,
			};
		}),
		recoverSend: t.procedure.input(recoverSendInput).mutation(({ input }) => {
			mutation();
			const row = attempts.find((item) => item.id === input.attemptId);
			if (!row) throw new TRPCError({ code: "NOT_FOUND" });
			if (row.version !== input.version) stale();
			if (sourceRevoked && ["archive", "retry-rejected"].includes(input.action))
				throw new TRPCError({ code: "FORBIDDEN" });
			if (input.action === "archive") row.archivedAt = createdAt;
			else if (input.action === "release") {
				if (input.acknowledgment !== "VERIFIED_AND_ACCEPT_DUPLICATE_RISK")
					throw new TRPCError({ code: "BAD_REQUEST" });
				row.resolution = "OWNER_RELEASED";
				row.resolvedAt = createdAt;
			} else if (input.action === "confirm-sent") {
				if (input.acknowledgment !== "VERIFIED_ALL_RECIPIENTS")
					throw new TRPCError({ code: "BAD_REQUEST" });
				row.outcome = "ACCEPTED";
				row.resolution = "OWNER_CONFIRMED_ACCEPTED";
				row.resolvedAt = createdAt;
			} else if (input.action === "resolve-partial") {
				if (
					input.acknowledgment !== "HANDLED_PARTIAL_RECIPIENTS" ||
					row.outcome !== "PARTIAL"
				)
					throw new TRPCError({ code: "BAD_REQUEST" });
				row.resolution = "OWNER_HANDLED_PARTIAL";
				row.resolvedAt = createdAt;
			} else if (input.action === "retry-rejected")
				row.resolution = "RETRY_DRAFT_CREATED:fixture-retry";
			row.version++;
			calls.push({
				operation: "recover-send",
				id: row.id,
				action: input.action,
			});
			return input.action === "retry-rejected"
				? { outcome: "DRAFT_CREATED", draftId: "fixture-retry" }
				: { outcome: input.action === "check" ? "CHECKED" : row.outcome };
		}),
	}),
	access: t.router({
		me: t.procedure.query(() => ({
			userId: ownerId,
			enabled: true,
			grants: RESOURCE_ACTIONS.mail
				.filter((action) => !restricted || action === "read")
				.map((action) => ({ resource: "mail", action, scope: "own" })),
			policyVersion: 0,
			memberVersion: 0,
			systemRole: "member",
			teamIds: [],
		})),
	}),
	mailAutomation: t.router({
		capabilities: t.procedure.query(() => ({
			tracking: true,
			queueEnabled: true,
		})),
		jobsList: t.procedure.query(() => {
			calls.push({ operation: "jobs-list" });
			if (listError)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Mail read access revoked in memory fixture.",
				});
			return {
				jobs: jobs.filter((item) => !item.bulkId).map(presentJob),
				bulk: bulks.map(presentBulk),
			};
		}),
		bulkItems: t.procedure.input(bulkMailItemsInput).query(({ input }) => {
			calls.push({ operation: "bulk-items", id: input.bulkId });
			if (!bulks.some((item) => item.id === input.bulkId))
				throw new TRPCError({ code: "NOT_FOUND" });
			const candidates = jobs.filter((item) => item.bulkId === input.bulkId);
			const position = input.cursor
				? candidates.findIndex((item) => item.id === input.cursor)
				: -1;
			if (input.cursor && position < 0)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Invalid bulk cursor.",
				});
			const items = candidates
				.slice(position + 1, position + 1 + input.limit)
				.map(presentJob);
			return {
				items,
				nextCursor:
					position + 1 + items.length < candidates.length
						? (items.at(-1)?.id ?? null)
						: null,
			};
		}),
		cancelSchedule: t.procedure
			.input(cancelScheduledMailInput)
			.mutation(({ input }) => {
				mutation();
				const row = job(input.jobId);
				if (row.version !== input.version || row.status !== "PENDING") stale();
				row.status = "CANCELED";
				row.version++;
				calls.push({ operation: "cancel-schedule", id: row.id });
				return { canceled: true };
			}),
		bulkAction: t.procedure.input(bulkMailActionInput).mutation(({ input }) => {
			mutation();
			const row = bulks.find((item) => item.id === input.bulkId);
			if (
				!row ||
				row.version !== input.version ||
				row.status === "CANCELED" ||
				row.status === "COMPLETE"
			)
				stale();
			if (input.action === "resume" && row.status !== "PAUSED") stale();
			if (input.action === "pause" && row.status !== "ACTIVE") stale();
			row.status =
				input.action === "cancel"
					? "CANCELED"
					: input.action === "pause"
						? "PAUSED"
						: "ACTIVE";
			row.version++;
			if (input.action === "cancel")
				for (const item of jobs.filter(
					(item) => item.bulkId === row.id && item.status === "PENDING",
				)) {
					item.status = "CANCELED";
					item.version++;
				}
			calls.push({
				operation: "bulk-action",
				id: row.id,
				action: input.action,
			});
			return { updated: true };
		}),
		bulkSend: t.procedure.input(bulkMailInput).mutation(({ input }) => {
			mutation();
			if (
				new Set(
					input.recipients.map((recipient) => recipient.email.toLowerCase()),
				).size !== input.recipients.length
			)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Duplicate recipients.",
				});
			if (
				input.draftId !== "fixture-source" ||
				input.contentVersion !== "a".repeat(64) ||
				input.expectedSender !== "sales@example.test"
			)
				stale();
			const id = `fixture-created-bulk-${++bulkCreated}`;
			bulks.push({
				id,
				subject: "Offer for {{name}} at {{company}}",
				status: "ACTIVE",
				intervalSeconds: input.intervalSeconds,
				stopOnError: input.stopOnError,
				version: 0,
				createdAt,
				contentHidden: false,
			});
			const source = plainMailDocument(
				"Hello {{name}}, your {{company}} quote is ready. Contact {{email}}.",
			);
			for (const [index, recipient] of input.recipients.entries())
				jobs.push({
					id: `${id}-${index}`,
					draftId: `${id}-draft-${index}`,
					bulkId: id,
					status: "PENDING",
					scheduledAt: input.scheduledAt,
					expectedSender: input.expectedSender,
					lastError: null,
					version: 0,
					createdAt,
					updatedAt: createdAt,
					contentHidden: false,
					draft: {
						subject: replaceMailVariables(
							"Offer for {{name}} at {{company}}",
							recipient,
						),
						to: [recipient.email],
						sentAt: null,
					},
				});
			calls.push({ operation: "bulk-send", id });
			return {
				bulkId: id,
				count: input.recipients.length,
				fixturePreview: input.recipients.map((recipient) =>
					mailDocumentText(personalizeMailDocument(source, recipient)),
				),
			};
		}),
		scheduleSend: t.procedure.input(scheduleMailInput).mutation(() => {
			mutation();
			throw new TRPCError({
				code: "BAD_REQUEST",
				message: "Use the queue and bulk controls in this memory fixture.",
			});
		}),
		trackingList: t.procedure.query(() => {
			calls.push({ operation: "tracking-list" });
			if (listError)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Mail read access revoked in memory fixture.",
				});
			return sourceRevoked
				? []
				: [
						{
							id: "fixture-tracking",
							attemptId: "fixture-attempt",
							subject: "已发送报价的图片加载记录",
							recipients: ["buyer@example.test"],
							fromEmail: "sales@example.test",
							outcome: "ACCEPTED",
							openCount: 3,
							firstOpenedAt: createdAt,
							lastOpenedAt: "2026-10-08T10:00:00.000Z",
							createdAt,
						},
					];
		}),
		trackingDetail: t.procedure
			.input((value) => {
				if (
					typeof value !== "object" ||
					value === null ||
					!("trackingId" in value) ||
					value.trackingId !== "fixture-tracking"
				)
					throw new TRPCError({ code: "NOT_FOUND" });
				return value;
			})
			.query(() => {
				calls.push({ operation: "tracking-detail", id: "fixture-tracking" });
				if (sourceRevoked)
					throw new TRPCError({
						code: "NOT_FOUND",
						message: "Tracking not found.",
					});
				return {
					id: "fixture-tracking",
					openCount: 3,
					events: [
						{
							id: "event-3",
							openedAt: "2026-10-08T10:00:00.000Z",
							country: null,
						},
						{
							id: "event-2",
							openedAt: "2026-10-08T09:00:00.000Z",
							country: null,
						},
						{ id: "event-1", openedAt: createdAt, country: null },
					],
				};
			}),
	}),
	mailOrganization: t.router({
		list: t.procedure.query(() => {
			calls.push({ operation: "organization-list" });
			return organization();
		}),
		saveFolder: t.procedure.input(saveMailFolderInput).mutation(({ input }) => {
			if (
				input.mailboxAccountId &&
				!accounts.some((account) => account.id === input.mailboxAccountId)
			)
				throw new TRPCError({ code: "NOT_FOUND" });
			const seen = new Set(input.id ? [input.id] : []);
			let parentId = input.parentId;
			while (parentId) {
				if (seen.has(parentId))
					throw new TRPCError({
						code: "BAD_REQUEST",
						message: "A folder cannot be inside its own subtree.",
					});
				seen.add(parentId);
				const parent = folders.find((item) => item.id === parentId);
				if (!parent) throw new TRPCError({ code: "NOT_FOUND" });
				parentId = parent.parentId;
			}
			return save(folders, input, "save-folder");
		}),
		saveLabel: t.procedure
			.input(saveMailLabelInput)
			.mutation(({ input }) => save(labels, input, "save-label")),
		saveRule: t.procedure.input(saveMailRuleInput).mutation(({ input }) => {
			for (const action of input.actions)
				if (
					action.type === "folder"
						? !folders.some((item) => item.id === action.folderId)
						: action.type === "label"
							? !labels.some((item) => item.id === action.labelId)
							: false
				)
					throw new TRPCError({
						code: "NOT_FOUND",
						message: "A referenced folder or label no longer exists.",
					});
			return save(rules, input, "save-rule");
		}),
		saveBlacklist: t.procedure
			.input(saveMailBlacklistInput)
			.mutation(({ input }) =>
				save(
					blacklist,
					{ ...input, value: input.value.toLowerCase() },
					"save-blacklist",
				),
			),
		remove: t.procedure
			.input(deleteMailOrganizationInput)
			.mutation(({ input }) => {
				mutation();
				const rows: Setting[] =
					input.kind === "folder"
						? folders
						: input.kind === "label"
							? labels
							: input.kind === "rule"
								? rules
								: blacklist;
				const index = rows.findIndex((item) => item.id === input.id);
				if (index < 0) throw new TRPCError({ code: "NOT_FOUND" });
				if (rows[index]?.version !== input.version) stale();
				rows.splice(index, 1);
				if (input.kind === "folder")
					for (const folder of folders)
						if (folder.parentId === input.id) folder.parentId = null;
				calls.push({ operation: `remove-${input.kind}`, id: input.id });
				return { removed: true };
			}),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL("./mail-workflows.browser.tsx", import.meta.url).pathname.replace(
			/^\/([A-Z]:)/,
			"$1",
		),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const script = build.outputs.find((output) => output.path.endsWith(".js"));
if (!script) throw new Error("Workflow fixture browser bundle missing.");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		if (
			[
				"/",
				"/import",
				"/queue",
				"/bulk",
				"/organization",
				"/recovery",
				"/notifications",
			].includes(url.pathname)
		) {
			const page = url.pathname === "/" ? "import" : url.pathname.slice(1);
			const language = url.searchParams.get("lang") === "en" ? "en" : "zh";
			const mode = ["uploading", "error"].includes(
				url.searchParams.get("mode") ?? "",
			)
				? url.searchParams.get("mode")
				: "normal";
			return new Response(
				`<!doctype html><html lang="${language}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mail workflows memory fixture</title>${stylesheetPath ? '<link rel="stylesheet" href="/style.css">' : ""}<body><div id="root" data-page="${page}" data-language="${language}" data-mode="${mode}"></div><script type="module" src="/bundle.js"></script></body></html>`,
				{
					headers: {
						"content-type": "text/html;charset=utf-8",
						"cache-control": "no-store",
					},
				},
			);
		}
		if (url.pathname === "/bundle.js")
			return new Response(script, {
				headers: { "content-type": "application/javascript" },
			});
		if (url.pathname === "/style.css" && stylesheetPath)
			return new Response(Bun.file(stylesheetPath), {
				headers: { "content-type": "text/css;charset=utf-8" },
			});
		if (url.pathname === "/probe")
			return Response.json({
				sourceRevoked,
				listError,
				attemptsRemoved,
				notificationsEnabled,
				notificationVersion,
				notificationMessages,
				attempts: attempts.map(presentAttempt),
				calls,
				counters: Object.fromEntries(
					[...new Set(calls.map((call) => call.operation))].map((operation) => [
						operation,
						calls.filter((call) => call.operation === operation).length,
					]),
				),
				jobs: jobs.map(presentJob),
				bulks: bulks.map(presentBulk),
				organization: organization(),
				database: "none",
				providerSending: false,
				filesWritten: [],
			});
		if (url.pathname === "/read-only" && request.method === "POST") {
			restricted = true;
			return Response.json({ restricted });
		}
		if (url.pathname === "/version-change" && request.method === "POST") {
			const row = attempts[0];
			if (!row) throw new Error("Recovery fixture attempt missing.");
			row.version++;
			calls.push({ operation: "version-change", id: row.id });
			return Response.json({ attemptId: row.id, version: row.version });
		}
		if (url.pathname === "/new-mail" && request.method === "POST") {
			const id = `fixture-arrival-${notificationMessages.length + 1}`;
			notificationMessages.push({
				id,
				threadId: `thread-${id}`,
				fromEmail: "buyer@example.test",
				fromName: "内存客户",
				subject: `内存报价邮件 ${notificationMessages.length + 1}`,
				arrivedAt: new Date().toISOString(),
			});
			return Response.json({
				arrived: true,
				database: "none",
				providerSending: false,
			});
		}
		if (
			["/notifications-off", "/notifications-on"].includes(url.pathname) &&
			request.method === "POST"
		) {
			notificationsEnabled = url.pathname === "/notifications-on";
			notificationVersion++;
			return Response.json({ notificationsEnabled, notificationVersion });
		}
		if (
			["/revoke", "/restore", "/list-error", "/disappear"].includes(
				url.pathname,
			) &&
			request.method === "POST"
		) {
			if (url.pathname === "/list-error") listError = true;
			else if (url.pathname === "/disappear") attemptsRemoved = true;
			else {
				sourceRevoked = url.pathname === "/revoke";
				listError = false;
				attemptsRemoved = false;
			}
			calls.push({ operation: url.pathname.slice(1) });
			return Response.json({ sourceRevoked, listError, attemptsRemoved });
		}
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		if (url.pathname === "/shutdown" && request.method === "POST") {
			setTimeout(() => {
				server.stop(true);
				process.exit(0);
			}, 100);
			return Response.json({
				cleaned: true,
				filesWritten: [],
				database: "none",
				providerSending: false,
			});
		}
		return new Response("Not found", { status: 404 });
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none", providerSending: false, filesWritten: [] })}\n`,
);
