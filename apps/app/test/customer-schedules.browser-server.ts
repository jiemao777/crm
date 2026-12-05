import {
	customerScheduleOccurrencePage,
	nextCustomerScheduleOccurrence,
} from "../../api/src/companies/customer-schedule-occurrence-page";
import { customerScheduleUpdateInput } from "../../api/src/companies/customer-schedules.contracts";

const build = await Bun.build({
	entrypoints: [
		new URL(
			process.argv.includes("--attachment-permissions")
				? "./customer-schedule-attachment-permissions.browser.tsx"
				: "./customer-schedules.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const bundle = build.outputs.find((output) => output.path.endsWith(".js"));
if (!bundle) throw new Error("Fixture bundle missing");
const styles = Bun.file(
	new URL("../../../.scratch/customer-group-ui.css", import.meta.url),
);
if (!(await styles.exists())) throw new Error("Shared stylesheet missing");
const created = new Map<
	string,
	{
		id: string;
		title: string;
		startsAt: string;
		endsAt: string;
		isAllDay: boolean;
		source: string;
		status: string;
		companyId: string;
		timezone?: string;
		recurrence?: FixtureRecurrence | null;
		reminders?: FixtureReminder[];
	}
>();
const cancellations = new Map<string, string>();
const completions = new Map<string, string>();
if (process.argv.includes("--history")) {
	for (let index = 1; index <= 11; index++)
		completions.set(`history-${index}`, "2030-01-02T00:00:00Z");
	for (let index = 12; index <= 22; index++)
		cancellations.set(`history-${index}`, "2030-01-02T00:00:00Z");
}
const revokedUploadCompanies = new Set<string>();
let uploadRefreshFailure = false;
let uploadRequests = 0;
let documentReadAllowed = true;
const attachmentIds = new Map<string, string[]>();
const documents = new Map<
	string,
	{
		id: string;
		name: string;
		byteSize: string;
		contentType: string;
		version: number;
	}
>(
	Array.from({ length: 22 }, (_, index) => {
		const id = `document-${index}`;
		return [
			id,
			{
				id,
				name: `验收附件-${index}.txt`,
				byteSize: "4",
				contentType: "text/plain",
				version: 1,
			},
		];
	}),
);
type FixtureReminder =
	| { kind: "ALL_DAY"; daysBefore: number; time: string }
	| { kind: "BEFORE_START"; minutes: number }
	| { kind: "ABSOLUTE"; at: string };
const readNotices = new Set<string>();
let editorPreference: { defaultFullEditor: boolean; version: number | null } = {
	defaultFullEditor: false,
	version: null,
};
let editorPreferenceConflict = process.argv.includes(
	"--editor-preference-conflict",
);
let notificationPreference: {
	desktopEnabled: boolean;
	version: number | null;
} = { desktopEnabled: false, version: null };
type FixtureRecurrence = {
	unit: "DAY" | "WEEK" | "MONTH";
	interval: number;
	until: string | null;
};
const occurrenceConflictOnce = process.argv.includes("--occurrence-conflict");
const occurrenceVersions = new Map<string, number>();
const excludedOccurrences = new Map<string, number[]>();
const occurrenceEditCalls: unknown[] = [];
let scheduleEditAllowed = true;
let occurrenceRejected = 0;
let unreadableOccurrenceResponse = process.argv.includes(
	"--occurrence-unreadable-response",
);
let lineageReadable = true;
const edits = new Map<
	string,
	{
		title: string;
		description: string | null;
		startsAt: string;
		endsAt: string;
		isAllDay: boolean;
		timezone: string;
		participantIds: string[];
		version: number;
		recurrence?: FixtureRecurrence | null;
		reminders?: FixtureReminder[];
	}
>();
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		let malformedResponse = false;
		if (
			url.pathname === "/fixture/schedule-edit-permission" &&
			request.method === "POST"
		) {
			scheduleEditAllowed = !scheduleEditAllowed;
			return Response.json({ scheduleEditAllowed });
		}
		if (
			url.pathname === "/fixture/lineage-permission" &&
			request.method === "POST"
		) {
			lineageReadable = !lineageReadable;
			return Response.json({ lineageReadable });
		}
		if (url.pathname === "/probe")
			return Response.json({
				occurrenceEditCalls,
				occurrenceRejected,
				exclusions: [...excludedOccurrences],
				created: [...created.values()],
			});
		if (url.pathname === "/shutdown" && request.method === "POST") {
			setTimeout(() => {
				server.stop(true);
				process.exit(0);
			}, 25);
			return Response.json({ stopped: true });
		}
		if (
			url.pathname === "/fixture/read-permission" &&
			request.method === "POST"
		) {
			documentReadAllowed = !documentReadAllowed;
			return Response.json({ documentReadAllowed });
		}
		if (url.pathname === "/fixture/upload-status")
			return Response.json({ uploadRequests });
		if (
			url.pathname.startsWith("/api/customer-documents/private/") &&
			request.method === "POST"
		) {
			uploadRequests++;
			if (url.pathname.endsWith("/upload-revoke")) {
				revokedUploadCompanies.add("upload-revoke");
				return new Response("Fixture customer edit permission revoked", {
					status: 403,
				});
			}
			const form = await request.formData();
			const file = form.get("file");
			if (!(file instanceof File))
				return new Response("File required", { status: 400 });
			const id = `uploaded-${documents.size}`;
			documents.set(id, {
				id,
				name: file.name,
				byteSize: String(file.size),
				contentType: file.type,
				version: 1,
			});
			if (process.argv.includes("--upload-refresh-failure"))
				uploadRefreshFailure = true;
			return Response.json({ id });
		}
		if (url.pathname.startsWith("/api/trpc/")) {
			const inputs =
				request.method === "POST"
					? await request.json()
					: JSON.parse(url.searchParams.get("input") ?? "{}");
			const names = url.pathname.slice("/api/trpc/".length).split(",");
			const results = names.map((name, index) => {
				const input = inputs[index]?.json ?? inputs[index] ?? {};
				if (name === "companies.scheduleEditorPreferences")
					return { result: { data: editorPreference } };
				if (name === "companies.scheduleHistory") {
					if (!documentReadAllowed)
						return {
							error: {
								message: "History permission revoked",
								code: -32003,
								data: { code: "FORBIDDEN", httpStatus: 403, path: name },
							},
						};
					const rows = Array.from({ length: 23 }, (_, index) => ({
						id: `history-${index + 1}`,
						title: `历史日程 ${index + 1}`,
						version: 1,
						startsAt: "2030-01-01T00:00:00Z",
						endsAt: "2030-01-02T00:00:00Z",
						isAllDay: true,
						completedAt: completions.get(`history-${index + 1}`) ?? null,
						canceledAt: cancellations.get(`history-${index + 1}`) ?? null,
					})).filter((row) =>
						input.status === "COMPLETED"
							? !!row.completedAt
							: input.status === "CANCELED"
								? !!row.canceledAt
								: true,
					);
					const from = input.cursor
						? rows.findIndex((row) => row.id === input.cursor) + 1
						: 0;
					const page = rows.slice(from, from + input.pageSize);
					return {
						result: {
							data: {
								rows: page,
								total: rows.length,
								nextCursor:
									from + input.pageSize < rows.length
										? (page.at(-1)?.id ?? null)
										: null,
							},
						},
					};
				}
				if (name === "companies.completeSchedule") {
					const completedAt =
						completions.get(input.scheduleId) ?? new Date().toISOString();
					completions.set(input.scheduleId, completedAt);
					occurrenceVersions.set(input.scheduleId, input.version + 1);
					return {
						result: {
							data: {
								id: input.scheduleId,
								version: input.version + 1,
								completedAt,
							},
						},
					};
				}
				if (name === "companies.saveScheduleEditorPreferences") {
					if (editorPreferenceConflict) {
						editorPreferenceConflict = false;
						editorPreference = { defaultFullEditor: false, version: 2 };
					}
					if (input.version !== editorPreference.version)
						return {
							error: {
								message: "Editor preference changed",
								code: -32009,
								data: { code: "CONFLICT", httpStatus: 409, path: name },
							},
						};
					editorPreference = {
						defaultFullEditor: input.defaultFullEditor,
						version: (editorPreference.version ?? 0) + 1,
					};
					return { result: { data: editorPreference } };
				}
				if (name === "access.recordPermissions")
					return {
						result: {
							data: {
								read: documentReadAllowed,
								update: !revokedUploadCompanies.has(input.recordId),
								download: true,
							},
						},
					};
				if (name === "companies.documentList") {
					if (!documentReadAllowed)
						return {
							error: {
								message: "Document read permission revoked",
								code: -32003,
								data: { code: "FORBIDDEN", httpStatus: 403, path: name },
							},
						};
					if (uploadRefreshFailure) {
						uploadRefreshFailure = false;
						return {
							error: {
								message: "Fixture list refresh failed",
								code: -32603,
								data: {
									code: "INTERNAL_SERVER_ERROR",
									httpStatus: 500,
									path: name,
								},
							},
						};
					}
					const rows = [...documents.values()].filter((row) =>
						row.name.includes(input.q ?? ""),
					);
					return {
						result: {
							data: {
								rows: rows.slice(
									(input.page - 1) * input.pageSize,
									input.page * input.pageSize,
								),
								total: rows.length,
								storageAvailable: true,
							},
						},
					};
				}
				if (name === "companies.scheduleNotificationPreferences")
					return { result: { data: notificationPreference } };
				if (name === "companies.saveScheduleNotificationPreferences") {
					if (input.version !== notificationPreference.version)
						return {
							error: {
								message: "通知设置已变化，请重新读取",
								code: -32009,
								data: { code: "CONFLICT", httpStatus: 409, path: name },
							},
						};
					notificationPreference = {
						desktopEnabled: input.desktopEnabled,
						version: (notificationPreference.version ?? 0) + 1,
					};
					return { result: { data: notificationPreference } };
				}
				if (name === "companies.myScheduleReminders") {
					const rows = Array.from({ length: 8 }, (_, index) => ({
						id: `notice-${index}`,
						scheduleId: "schedule-0",
						scheduleVersion: 1,
						title: `提醒 ${index + 1}`,
						company: { id: "rows", name: "隔离测试客户" },
						reminderAt: "2026-10-10T01:00:00.000Z",
						occurrenceStartsAt: "2026-10-10T00:00:00.000Z",
						timezone: "Asia/Shanghai",
						isAllDay: true,
					})).filter((row) => !readNotices.has(row.id));
					const offset = input.cursor
						? rows.findIndex((row) => row.id === input.cursor) + 1
						: 0;
					const page = rows.slice(offset, offset + input.pageSize);
					return {
						result: {
							data: {
								rows: page,
								nextCursor:
									offset + page.length < rows.length ? page.at(-1)?.id : null,
								checkedAt: new Date().toISOString(),
							},
						},
					};
				}
				if (name === "companies.markScheduleReminderRead") {
					readNotices.add(input.id);
					return {
						result: {
							data: { id: input.id, readAt: new Date().toISOString() },
						},
					};
				}
				if (name === "access.me")
					return {
						result: {
							data: {
								userId: "fixture-user",
								enabled: true,
								systemRole: "member",
								grants: [
									...(documentReadAllowed
										? [{ resource: "company", action: "read", scope: "own" }]
										: []),
									{ resource: "company", action: "update", scope: "own" },
									{ resource: "followup", action: "create", scope: "own" },
									...(scheduleEditAllowed
										? [{ resource: "followup", action: "update", scope: "own" }]
										: []),
									{ resource: "followup", action: "assign", scope: "all" },
								],
							},
						},
					};
				if (name === "companies.scheduleParticipantOptions")
					return {
						result: {
							data: {
								rows: [
									{ id: "fixture-user", name: "测试本人" },
									{ id: "fixture-colleague", name: "测试同事" },
								].filter((row) => row.name.includes(input.search)),
								nextCursor: null,
							},
						},
					};
				if (name === "companies.scheduleDetail") {
					const edit = edits.get(input.scheduleId);
					const row = [...created.values()].find(
						(value) =>
							value.id === input.scheduleId &&
							value.companyId === input.companyId,
					);
					const recurrence =
						edit?.recurrence !== undefined
							? edit.recurrence
							: row?.recurrence !== undefined
								? row.recurrence
								: input.companyId === "recurring"
									? { unit: "DAY" as const, interval: 1, until: null }
									: null;
					const next =
						recurrence && !cancellations.has(input.scheduleId)
							? nextCustomerScheduleOccurrence(
									{
										startsAt: new Date(
											edit?.startsAt ?? row?.startsAt ?? "2026-10-10T00:00:00Z",
										),
										endsAt: new Date(
											edit?.endsAt ?? row?.endsAt ?? "2026-10-11T00:00:00Z",
										),
										isAllDay: edit?.isAllDay ?? row?.isAllDay ?? true,
										timezone: edit?.timezone ?? "Asia/Shanghai",
										recurrence,
										excludedOccurrences:
											excludedOccurrences.get(input.scheduleId) ?? [],
									},
									new Date(),
								)
							: null;
					return {
						result: {
							data: {
								id: input.scheduleId,
								...(process.argv.includes("--occurrence-lineage") &&
								lineageReadable &&
								input.scheduleId === "schedule-0"
									? {
											occurrenceEdit: {
												parentScheduleId: "original-series",
												parentTitle: "原周期客户拜访",
												occurrenceIndex: 1,
												originalStartsAt: "2026-10-11T00:00:00.000Z",
												originalEndsAt: "2026-10-12T00:00:00.000Z",
												editedAt: "2026-10-10T04:00:00.000Z",
											},
										}
									: {}),
								attachments: (attachmentIds.get(input.scheduleId) ?? [])
									.map((id) => documents.get(id))
									.filter(Boolean),
								nextOccurrence: next
									? {
											index: next.index,
											startsAt: next.startsAt.toISOString(),
											endsAt: next.endsAt.toISOString(),
										}
									: null,
								companyId: input.companyId,
								companyName: "隔离测试客户",
								title: edit?.title ?? row?.title ?? "隔离日程详情",
								description: edit?.description ?? "仅用于浏览器验收",
								startsAt:
									edit?.startsAt ?? row?.startsAt ?? "2026-10-10T00:00:00.000Z",
								endsAt:
									edit?.endsAt ?? row?.endsAt ?? "2026-10-11T00:00:00.000Z",
								isAllDay: edit?.isAllDay ?? row?.isAllDay ?? true,
								timezone: edit?.timezone ?? row?.timezone ?? "Asia/Shanghai",
								reminders: edit?.reminders ?? row?.reminders ?? [],
								canceledAt: cancellations.get(input.scheduleId) ?? null,
								completedAt: completions.get(input.scheduleId) ?? null,
								canComplete:
									!cancellations.has(input.scheduleId) &&
									!completions.has(input.scheduleId),
								version: cancellations.has(input.scheduleId)
									? Math.max(
											edit?.version ?? 1,
											occurrenceVersions.get(input.scheduleId) ?? 1,
										) + 1
									: Math.max(
											edit?.version ?? 1,
											occurrenceVersions.get(input.scheduleId) ?? 1,
										),
								canCancel:
									!cancellations.has(input.scheduleId) &&
									!completions.has(input.scheduleId),
								canEdit:
									!cancellations.has(input.scheduleId) &&
									!completions.has(input.scheduleId),
								excludedOccurrences:
									excludedOccurrences.get(input.scheduleId) ?? [],
								recurrence,
								participants: [{ id: "fixture-user", name: "测试本人" }],
							},
						},
					};
				}
				if (name === "companies.scheduleOccurrences") {
					const edit = edits.get(input.scheduleId);
					const row = [...created.values()].find(
						(value) =>
							value.id === input.scheduleId &&
							value.companyId === input.companyId,
					);
					const recurrence =
						edit?.recurrence !== undefined
							? edit.recurrence
							: row?.recurrence !== undefined
								? row.recurrence
								: input.companyId === "recurring"
									? { unit: "DAY" as const, interval: 1, until: null }
									: null;
					if (
						occurrenceConflictOnce &&
						input.cursor !== null &&
						!occurrenceVersions.has(input.scheduleId)
					)
						occurrenceVersions.set(input.scheduleId, (edit?.version ?? 1) + 1);
					const version =
						Math.max(
							edit?.version ?? 1,
							occurrenceVersions.get(input.scheduleId) ?? 1,
						) + (cancellations.has(input.scheduleId) ? 1 : 0);
					if (input.expectedVersion !== version)
						return {
							error: {
								message: "Fixture schedule changed",
								code: -32009,
								data: { code: "CONFLICT", httpStatus: 409, path: name },
							},
						};
					const page =
						cancellations.has(input.scheduleId) || !recurrence
							? { items: [], nextCursor: null }
							: customerScheduleOccurrencePage(
									{
										startsAt: new Date(
											edit?.startsAt ?? row?.startsAt ?? "2026-10-10T00:00:00Z",
										),
										endsAt: new Date(
											edit?.endsAt ?? row?.endsAt ?? "2026-10-11T00:00:00Z",
										),
										isAllDay: edit?.isAllDay ?? row?.isAllDay ?? true,
										timezone:
											edit?.timezone ?? row?.timezone ?? "Asia/Shanghai",
										recurrence,
										excludedOccurrences:
											excludedOccurrences.get(input.scheduleId) ?? [],
									},
									{
										from: new Date(input.from),
										to: new Date(input.to),
										limit: input.pageSize,
										cursor: input.cursor,
										includeOngoing: true,
									},
								);
					return {
						result: {
							data: {
								...page,
								version,
								timezone: edit?.timezone ?? "Asia/Shanghai",
								isAllDay: edit?.isAllDay ?? true,
								items: page.items.map((row) => ({
									...row,
									startsAt: row.startsAt.toISOString(),
									endsAt: row.endsAt.toISOString(),
								})),
							},
						},
					};
				}
				if (name === "companies.updateSchedule") {
					if (input.occurrenceIndex !== undefined) {
						const parsed = customerScheduleUpdateInput.safeParse(input);
						if (!parsed.success)
							return {
								error: {
									message: "单次日程配置无效",
									code: -32600,
									data: { code: "BAD_REQUEST", httpStatus: 400, path: name },
								},
							};
						occurrenceEditCalls.push(parsed.data);
						if (!scheduleEditAllowed) {
							occurrenceRejected++;
							return {
								error: {
									message: "单次修改权限已撤销",
									code: -32003,
									data: { code: "FORBIDDEN", httpStatus: 403, path: name },
								},
							};
						}
						const previous = created.get(parsed.data.requestId ?? "");
						if (previous)
							return { result: { data: { id: previous.id, version: 1 } } };
						const id = `occurrence-${created.size}`;
						created.set(parsed.data.requestId ?? id, {
							id,
							title: parsed.data.title,
							startsAt: parsed.data.startsAt,
							endsAt: parsed.data.endsAt,
							isAllDay: parsed.data.isAllDay,
							companyId: parsed.data.companyId,
							source: "NATIVE",
							status: "UPCOMING",
							timezone: parsed.data.timezone,
							recurrence: null,
							reminders: parsed.data.reminders,
						});
						excludedOccurrences.set(parsed.data.scheduleId, [
							...(excludedOccurrences.get(parsed.data.scheduleId) ?? []),
							parsed.data.occurrenceIndex ?? 0,
						]);
						occurrenceVersions.set(
							parsed.data.scheduleId,
							parsed.data.version + 1,
						);
						if (unreadableOccurrenceResponse) {
							unreadableOccurrenceResponse = false;
							malformedResponse = true;
						}
						return { result: { data: { id, version: 1 } } };
					}
					if (input.title === "模拟编辑冲突")
						return {
							error: {
								message: "Fixture schedule changed",
								code: -32009,
								data: { code: "CONFLICT", httpStatus: 409, path: name },
							},
						};
					edits.set(input.scheduleId, { ...input, version: input.version + 1 });
					if (input.documentIds)
						attachmentIds.set(input.scheduleId, input.documentIds);
					return {
						result: {
							data: { id: input.scheduleId, version: input.version + 1 },
						},
					};
				}
				if (name === "companies.cancelSchedule") {
					if (input.occurrenceIndex !== undefined) {
						const excluded = excludedOccurrences.get(input.scheduleId) ?? [];
						if (!excluded.includes(input.occurrenceIndex))
							excludedOccurrences.set(input.scheduleId, [
								...excluded,
								input.occurrenceIndex,
							]);
						occurrenceVersions.set(input.scheduleId, input.version + 1);
						return {
							result: {
								data: {
									id: input.scheduleId,
									version: input.version + 1,
									canceledAt: null,
								},
							},
						};
					}
					const canceledAt =
						cancellations.get(input.scheduleId) ?? new Date().toISOString();
					cancellations.set(input.scheduleId, canceledAt);
					return {
						result: { data: { id: input.scheduleId, version: 2, canceledAt } },
					};
				}
				if (name === "companies.createSchedule") {
					const prior = created.get(input.requestId);
					const row = prior ?? {
						...input,
						id: `created-${created.size}`,
						source: "NATIVE",
						status: "confirmed",
					};
					created.set(input.requestId, row);
					if (!prior) attachmentIds.set(row.id, input.documentIds ?? []);
					if (!prior && input.title === "模拟响应失败")
						return {
							error: {
								message: "Fixture response lost after commit",
								code: -32603,
								data: {
									code: "INTERNAL_SERVER_ERROR",
									httpStatus: 500,
									path: name,
								},
							},
						};
					return { result: { data: { id: row.id, version: 1 } } };
				}
				if (name !== "companies.schedules" || input.companyId === "error")
					return {
						error: {
							message: "Fixture denied",
							code: -32003,
							data: { code: "FORBIDDEN", httpStatus: 403, path: name },
						},
					};
				const initialTotal = input.companyId === "empty" ? 0 : 6;
				const allRows = Array.from({ length: initialTotal }, (_, i) => ({
					id: `schedule-${i}`,
					title: `日程 ${i + 1}`,
					startsAt: "2026-10-10T00:00:00.000Z",
					endsAt: "2026-10-11T00:00:00.000Z",
					isAllDay: true,
					status: "confirmed",
					source: i % 2 === 0 ? "NATIVE" : "SYNCED",
				}));
				allRows.unshift(
					...[...created.values()].filter(
						(row) => row.companyId === input.companyId,
					),
				);
				const visibleRows = allRows
					.map((row) => ({ ...row, ...(edits.get(row.id) ?? {}) }))
					.filter((row) => !cancellations.has(row.id));
				const total = visibleRows.length;
				const offset = input.cursor
					? visibleRows.findIndex((row) => row.id === input.cursor.id) + 1
					: 0;
				const rows = visibleRows.slice(offset, offset + input.pageSize);
				const last = rows.at(-1);
				const nextCursor =
					offset + rows.length < total && last
						? { id: last.id, source: last.source, startsAt: last.startsAt }
						: null;
				return {
					result: {
						data: { rows, total, nextCursor, pageSize: input.pageSize },
					},
				};
			});
			if (malformedResponse)
				return new Response("{", {
					headers: { "content-type": "application/json" },
				});
			return Response.json(
				url.searchParams.has("batch") ? results : results[0],
			);
		}
		if (url.pathname === "/bundle.js")
			return new Response(bundle, {
				headers: { "content-type": "application/javascript" },
			});
		if (url.pathname === "/styles.css")
			return new Response(styles, { headers: { "content-type": "text/css" } });
		if (url.pathname === "/")
			return new Response(
				'<!doctype html><html lang="zh"><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><title>Isolated customer schedules</title><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>',
				{
					headers: { "content-type": "text/html", "cache-control": "no-store" },
				},
			);
		return new Response("Not found", { status: 404 });
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none" })}\n`,
);
