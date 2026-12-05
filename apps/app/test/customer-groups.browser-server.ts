import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import type { z } from "zod";
import {
	companyListInput,
	companyMergeBatchInput,
	companyMergeBatchPreviewInput,
	companyUpdateArgs,
} from "../../api/src/companies/companies.contracts";
import {
	customerCommunicationAnalyticsInput,
	customerCommunicationReportInput,
} from "../../api/src/companies/customer-communication-analytics.contracts";
import { customerDocumentListInput } from "../../api/src/companies/customer-documents.contracts";
import {
	customerGroupAssignInput,
	customerGroupDeleteInput,
	customerGroupMoveInput,
	customerGroupSaveInput,
} from "../../api/src/companies/customer-groups.contracts";
import {
	customerPoolChangesInput,
	customerPoolContactsInput,
	customerPoolDetailInput,
	customerPoolFollowInput,
	customerPoolFollowupsInput,
	customerPoolHistoryInput,
	customerPoolListInput,
	customerPoolMailInput,
	customerPoolReleaseInput,
	customerPoolTimelineInput,
} from "../../api/src/companies/customer-pool.contracts";
import {
	customerProductTrendsInput,
	customerSalesAnalyticsInput,
} from "../../api/src/companies/customer-sales-analytics.contracts";
import {
	customerCompanyTagSaveInput,
	customerPrivateTagSaveInput,
	customerTagAssignInput,
	customerTagDeleteInput,
	customerTagListInput,
	type customerTagSaveInput,
} from "../../api/src/companies/customer-tags.contracts";

type Group = {
	id: string;
	name: string;
	parentId: string | null;
	position: number;
	version: number;
};
let groups: Group[] = [
	{
		id: "fixture-group",
		name: "普通测试",
		parentId: null,
		position: 0,
		version: 1,
	},
	{
		id: "fixture-group-vip",
		name: "VIP 分组",
		parentId: null,
		position: 1,
		version: 1,
	},
	{
		id: "fixture-group-sea",
		name: "东南亚分组",
		parentId: null,
		position: 2,
		version: 1,
	},
	{
		id: "fixture-group-key",
		name: "重点客户",
		parentId: null,
		position: 3,
		version: 1,
	},
];
let assigned: string[] = [];
let moveFailure = false;
const moveCalls: z.infer<typeof customerGroupMoveInput>[] = [];
type Tag = z.infer<typeof customerTagSaveInput> & {
	id: string;
	ownerId: string | null;
};
let tags: Tag[] = [
	{
		id: "fixture-tag",
		name: "测试公司标签",
		color: "#0A6AFF",
		scope: "COMPANY",
		ownerId: null,
		version: 1,
	},
	{
		id: "fixture-tag-vip",
		name: "VIP 客户",
		color: "#16A34A",
		scope: "COMPANY",
		ownerId: null,
		version: 1,
	},
	{
		id: "fixture-tag-key",
		name: "重点客户",
		color: "#DC2626",
		scope: "COMPANY",
		ownerId: null,
		version: 1,
	},
	{
		id: "fixture-tag-sea",
		name: "东南亚",
		color: "#0A6AFF",
		scope: "COMPANY",
		ownerId: null,
		version: 1,
	},
	{
		id: "fixture-tag-mine",
		name: "我的私海标签",
		color: "#A855F7",
		scope: "PRIVATE",
		ownerId: "fixture-user",
		version: 1,
	},
];
let assignedTags: string[] = [];
const poolMembers = Array.from({ length: 25 }, (_, index) => ({
	id: `fixture-member-${index + 1}`,
	name: `测试成员 ${String(index + 1).padStart(2, "0")}`,
}));
const poolReasons = [
	{ id: "fixture-reason-1", name: "价格不合适", version: 1 },
	{ id: "fixture-reason-2", name: "长期未联系", version: 1 },
	{ id: "fixture-reason-3", name: "无效线索", version: 1 },
];
let memberFailure = false;
let reasonFailure = false;
let role = "admin";
const tipReads: string[] = [];
const profileWrites: unknown[] = [];
const mergeWrites: unknown[] = [];
const mergePreviews: unknown[] = [];
const mergedIds = new Set<string>();
let mergeVersion = "2026-10-01T00:00:00.000Z";
const mergeCandidates = Array.from({ length: 23 }, (_, index) => ({
	id: `candidate-${index + 1}`,
	name: `非重复候选${index + 1}`,
}));
const editedProfile = {
	name: "隔离客户",
	shortName: null as string | null,
	customerNumber: "TEST-001",
	domain: "example.test",
	website: "https://example.test",
	industry: "测试行业",
	phone: "",
	email: "fixture@example.test",
	fax: null as string | null,
	linkedinUrl: "",
	description: "隔离资料，不连接业务库",
};
let accessFailure = false;
let documentFailure = false;
const deletedDocuments = new Set<string>();
const documentDeleteCalls: unknown[] = [];
let documentDeleteFailure = false;
const documentVersions = new Map<string, number>();
const requireAccessRead = () => {
	if (accessFailure)
		throw new TRPCError({
			code: "INTERNAL_SERVER_ERROR",
			message: "测试权限读取失败",
		});
};
let serial = 1;
const writes: { action: string; id: string }[] = [];
const poolCalls: z.infer<typeof customerPoolReleaseInput>[] = [];
let poolVersion = 1;
let poolReleased = false;
let poolFailure = false;
let poolVisibility = { contacts: true, followups: true, mail: true };
const poolFollows = new Set<string>();
const poolListCalls: z.infer<typeof customerPoolListInput>[] = [];
const manage = () => {
	if (role !== "admin")
		throw new TRPCError({ code: "FORBIDDEN", message: "没有管理权限" });
};
const editable = () => {
	if (role === "viewer")
		throw new TRPCError({ code: "FORBIDDEN", message: "没有编辑权限" });
};
const saveTag = (input: z.infer<typeof customerTagSaveInput>) => {
	input.scope === "COMPANY" ? manage() : editable();
	const ownerId = input.scope === "PRIVATE" ? "fixture-user" : null;
	const existing = tags.find(
		(tag) =>
			tag.id === input.id &&
			tag.scope === input.scope &&
			tag.ownerId === ownerId,
	);
	if (input.id && (!existing || existing.version !== input.version))
		throw new TRPCError({
			code: "CONFLICT",
			message: "标签已更新，请重新加载",
		});
	if (
		tags.some(
			(tag) =>
				tag.id !== input.id &&
				tag.scope === input.scope &&
				tag.ownerId === ownerId &&
				tag.name.toLowerCase() === input.name.toLowerCase(),
		)
	)
		throw new TRPCError({ code: "CONFLICT", message: "已存在同名标签" });
	const tag = {
		...input,
		id: input.id ?? `fixture-tag-${++serial}`,
		ownerId,
		version: (existing?.version ?? 0) + 1,
	};
	tags = [...tags.filter((row) => row.id !== tag.id), tag];
	writes.push({ action: "saveTag", id: tag.id });
	return tag;
};
const deleteTag = (
	input: z.infer<typeof customerTagDeleteInput>,
	scope: "COMPANY" | "PRIVATE",
) => {
	scope === "COMPANY" ? manage() : editable();
	const tag = tags.find(
		(row) =>
			row.id === input.id &&
			row.scope === scope &&
			row.ownerId === (scope === "PRIVATE" ? "fixture-user" : null),
	);
	if (!tag || tag.version !== input.version)
		throw new TRPCError({ code: "CONFLICT" });
	if (assignedTags.includes(tag.id))
		throw new TRPCError({ code: "CONFLICT", message: "请先移除客户标签关联" });
	tags = tags.filter((row) => row.id !== tag.id);
	writes.push({ action: "deleteTag", id: tag.id });
	return { deleted: true };
};
const t = initTRPC.create();
async function fixtureDocumentList(
	input: z.infer<typeof customerDocumentListInput>,
	publicPool: boolean,
) {
	if (publicPool && role !== "admin")
		throw new TRPCError({ code: "FORBIDDEN" });
	requireAccessRead();
	await Bun.sleep(400);
	if (documentFailure)
		throw new TRPCError({
			code: "INTERNAL_SERVER_ERROR",
			message: "测试文档读取失败",
		});
	if (
		publicPool
			? !/^pool-([1-9]|1[0-9]|2[0-5])$/.test(input.companyId)
			: input.companyId !== "fixture-company"
	)
		throw new TRPCError({ code: "NOT_FOUND" });
	const rows = Array.from({ length: 43 }, (_, index) => ({
		id: `document-${index + 1}`,
		name: `${index % 2 ? "报价" : "规格"}-${String(index + 1).padStart(2, "0")}.pdf`,
		contentType: "application/pdf",
		folder: index % 2 ? { id: "quotes", name: "报价资料" } : null,
		byteSize: "1024",
		version: documentVersions.get(`document-${index + 1}`) ?? 1,
		createdAt: "2026-10-09T00:00:00.000Z",
		updatedAt: "2026-10-09T00:00:00.000Z",
	})).filter(
		(row) =>
			!deletedDocuments.has(row.id) &&
			row.name.includes(input.q) &&
			(input.folderId === undefined ||
				(row.folder?.id ?? null) === input.folderId),
	);
	if (input.folderId && !["quotes", "empty-folder"].includes(input.folderId))
		throw new TRPCError({ code: "NOT_FOUND" });
	return {
		folders:
			input.folderId === "quotes"
				? [{ id: "empty-folder", name: "空目录", parentId: "quotes" }]
				: input.folderId === "empty-folder"
					? []
					: [{ id: "quotes", name: "报价资料", parentId: null }],
		folderTotal: input.folderId === "empty-folder" ? 0 : 1,
		folderPage: input.folderPage,
		folderPageSize: 100,
		storageAvailable: true,
		folderPath:
			input.folderId === "quotes"
				? [{ id: "quotes", name: "报价资料", parentId: null }]
				: input.folderId === "empty-folder"
					? [
							{ id: "quotes", name: "报价资料", parentId: null },
							{ id: "empty-folder", name: "空目录", parentId: "quotes" },
						]
					: [],
		folder:
			input.folderId === "quotes"
				? { id: "quotes", name: "报价资料", parentId: null }
				: input.folderId === "empty-folder"
					? { id: "empty-folder", name: "空目录", parentId: "quotes" }
					: null,
		rows: rows.slice(
			(input.page - 1) * input.pageSize,
			input.page * input.pageSize,
		),
		total: rows.length,
		page: input.page,
		pageSize: input.pageSize,
	};
}
const router = t.router({
	mailSettings: t.router({
		preferences: t.procedure
			.input((value: unknown) => value)
			.query(() => ({ effective: { timeZone: "Asia/Shanghai" } })),
	}),
	customerMailTrail: t.router({
		tips: t.procedure
			.input(
				(value: unknown) =>
					value as { companyId: string; cursor?: string | null },
			)
			.query(({ input }) => {
				tipReads.push("reply");
				if (["no-mail", "no-company", "none"].includes(role))
					throw new TRPCError({ code: "FORBIDDEN" });
				const row = (id: string, day: number) => ({
					threadId: id,
					needsReply: true,
					overdue: false,
					followUpAt: null,
					message: {
						subject: `隔离待回复-${id}`,
						sentAt: new Date(Date.UTC(2026, 9, day)).toISOString(),
						fromName: "测试发件人",
					},
				});
				return {
					rows: input.cursor
						? [row("reply-1", 7), row("reply-2", 9)]
						: [row("reply-1", 7)],
					nextCursor: input.cursor ? null : "next",
					total: 2,
				};
			}),
		unopenedTips: t.procedure
			.input((value: unknown) => value)
			.query(() => {
				tipReads.push("unopened");
				if (["no-mail", "no-company", "none"].includes(role))
					throw new TRPCError({ code: "FORBIDDEN" });
				return {
					rows: [
						{
							trackingId: "tracking-1",
							threadId: "tracked-thread",
							subject: "隔离未读邮件",
							sentAt: "2026-10-10T00:00:00.000Z",
							recipients: ["fixture@example.test"],
						},
					],
					nextCursor: null,
					total: 1,
				};
			}),
	}),
	deals: t.router({
		orders: t.procedure
			.input((value: unknown) => value as { id?: string; companyId?: string })
			.query(({ input }) => {
				if (role !== "admin")
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "隔离场景：订单读取权限已撤销",
					});
				if (!input.id) return [];
				return Array.from({ length: 23 }, (_, index) => ({
					id: `isolated-order-${index}`,
					dealId: input.id,
					orderNumber: `TEST-ONLY-${index + 1}`,
					status: "CONFIRMED",
					totalCents: (index + 1) * 10000,
					currency: "USD",
					createdAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
					items: [
						{
							id: `isolated-item-${index}`,
							description: `隔离测试产品${index + 1}`,
							quantity: index + 1,
						},
					],
				}));
			}),
	}),
	access: t.router({
		me: t.procedure.query(() => {
			requireAccessRead();
			return {
				userId: "fixture-user",
				systemRole: role === "admin" ? "admin" : "member",
				enabled: true,
				grants: [
					...(poolVisibility.contacts && !["no-contact", "none"].includes(role)
						? [{ resource: "contact", action: "read", scope: "all" }]
						: []),
					...(poolVisibility.followups
						? [{ resource: "followup", action: "read", scope: "all" }]
						: []),
					...(poolVisibility.mail && !["no-mail", "none"].includes(role)
						? [{ resource: "mail", action: "read", scope: "own" }]
						: []),
					...(role === "admin"
						? [
								{ resource: "customer_pool", action: "read", scope: "all" },
								{ resource: "customer_pool", action: "update", scope: "all" },
							]
						: []),
					...(!["no-company", "none"].includes(role)
						? [{ resource: "company", action: "read", scope: "all" }]
						: []),
					...(role === "admin"
						? [
								{
									resource: "company",
									action: "delete_document",
									scope: "all",
								},
								{ resource: "company", action: "merge", scope: "all" },
							]
						: []),
					...(role === "sales" || role === "admin"
						? [{ resource: "company", action: "update", scope: "all" }]
						: []),
					...(role !== "sales"
						? [{ resource: "settings", action: "read", scope: "all" }]
						: []),
					...(role === "admin"
						? [{ resource: "settings", action: "manage", scope: "all" }]
						: []),
				],
			};
		}),
		recordPermissions: t.procedure
			.input((value: unknown) => value as { recordId: string })
			.query(({ input }) => {
				requireAccessRead();
				return {
					read: true,
					update: role !== "viewer",
					merge: role === "admin" && input.recordId !== "candidate-13",
					delete: false,
					assign: false,
					release: role === "admin",
					download: false,
					delete_document: role === "admin",
				};
			}),
	}),
	customerPool: t.router({
		groupOptions: t.procedure.query(() => {
			manage();
			return groups;
		}),
		moveGroups: t.procedure
			.input(customerGroupMoveInput)
			.mutation(async ({ input }) => {
				manage();
				moveCalls.push(input);
				await Bun.sleep(800);
				if (moveFailure)
					throw new TRPCError({
						code: "CONFLICT",
						message: "测试公海批量移动失败",
					});
				manage();
				if (
					input.companyIds.some(
						(id) => !/^pool-([1-9]|1[0-9]|2[0-5])$/.test(id),
					) ||
					(input.groupId && !groups.some((group) => group.id === input.groupId))
				)
					throw new TRPCError({ code: "NOT_FOUND" });
				assigned = input.groupId ? [input.groupId] : [];
				writes.push({
					action: "poolMoveGroups",
					id: input.companyIds.join(","),
				});
				return { ...input, changed: input.companyIds.length };
			}),
		documentList: t.procedure
			.input(customerDocumentListInput)
			.query(({ input }) => fixtureDocumentList(input, true)),
		timeline: t.procedure
			.input(customerPoolTimelineInput)
			.query(async ({ input }) => {
				await Bun.sleep(500);
				manage();
				if (poolFailure)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "测试统一操作历史查询失败",
					});
				if (!/^pool-([1-9]|1[0-9]|2[0-5])$/.test(input.companyId))
					throw new TRPCError({ code: "NOT_FOUND" });
				const rows = Array.from({ length: 63 }, (_, index) => {
					const createdAt = new Date(
						Date.UTC(2026, 9, 9, 0, 0, 63 - index),
					).toISOString();
					const id = `timeline-${String(index + 1).padStart(3, "0")}`;
					if (index % 3 === 0)
						return {
							source: "POOL" as const,
							id,
							kind: "RELEASE" as const,
							createdAt,
							actorName: "流转操作人快照",
							reason: "历史移入原因",
							previousOwnerName: "原跟进人",
							nextOwnerName: null,
						};
					return {
						source: "CUSTOMER" as const,
						id,
						kind:
							index % 3 === 1
								? ("COMPANY_EDIT" as const)
								: ("CONTACT_CREATE" as const),
						createdAt,
						actorName: `统一历史操作人${String(index + 1).padStart(2, "0")}`,
						changes:
							index % 3 === 1
								? [
										{
											field: "stage",
											before: "旧阶段快照",
											after: "新阶段快照",
										},
									]
								: [
										{
											field: "email",
											before: null,
											after: `unified${index + 1}@example.test`,
										},
									],
					};
				}).filter(
					(row) =>
						(poolVisibility.contacts || row.kind !== "CONTACT_CREATE") &&
						(!input.cursor ||
							row.createdAt < input.cursor.createdAt ||
							(row.createdAt === input.cursor.createdAt &&
								(row.source < input.cursor.source ||
									(row.source === input.cursor.source &&
										row.id < input.cursor.id)))),
				);
				const page = rows.slice(0, input.pageSize);
				const last = page.at(-1);
				return {
					rows: page,
					nextCursor:
						rows.length > input.pageSize && last
							? { createdAt: last.createdAt, source: last.source, id: last.id }
							: null,
				};
			}),
		contactHistory: t.procedure
			.input(customerPoolChangesInput)
			.query(async ({ input }) => {
				await Bun.sleep(500);
				manage();
				if (poolFailure)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "测试联系人创建历史查询失败",
					});
				if (!/^pool-([1-9]|1[0-9]|2[0-5])$/.test(input.companyId))
					throw new TRPCError({ code: "NOT_FOUND" });
				const rows = poolVisibility.contacts
					? Array.from({ length: 23 }, (_, index) => ({
							id: `contact-history-${index + 1}`,
							actorName: `联系人历史操作人${String(index + 1).padStart(2, "0")}`,
							changes: [
								{
									field: "firstName",
									before: null,
									after: `创建姓名快照${index + 1}`,
								},
								{
									field: "email",
									before: null,
									after: `historical${index + 1}@example.test`,
								},
							],
							createdAt: "2026-10-09T00:00:00.000Z",
						}))
					: [];
				return {
					visible: poolVisibility.contacts,
					rows: rows.slice(
						(input.page - 1) * input.pageSize,
						input.page * input.pageSize,
					),
					total: rows.length,
					page: input.page,
					pageSize: input.pageSize,
				};
			}),
		changes: t.procedure
			.input(customerPoolChangesInput)
			.query(async ({ input }) => {
				await Bun.sleep(500);
				manage();
				if (poolFailure)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "测试客户编辑记录查询失败",
					});
				if (!/^pool-([1-9]|1[0-9]|2[0-5])$/.test(input.companyId))
					throw new TRPCError({ code: "NOT_FOUND" });
				const rows = Array.from({ length: 23 }, (_, index) => ({
					id: `detail-change-${index + 1}`,
					actorName: `历史操作人${String(index + 1).padStart(2, "0")}`,
					changes: [
						{ field: "stage", before: "旧阶段快照", after: "新阶段快照" },
						{ field: "groups", before: ["旧分组快照"], after: ["新分组快照"] },
					],
					createdAt: "2026-10-09T00:00:00.000Z",
				}));
				return {
					rows: rows.slice(
						(input.page - 1) * input.pageSize,
						input.page * input.pageSize,
					),
					total: rows.length,
					page: input.page,
					pageSize: input.pageSize,
				};
			}),
		history: t.procedure
			.input(customerPoolHistoryInput)
			.query(async ({ input }) => {
				await Bun.sleep(500);
				manage();
				if (poolFailure)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "测试公海流转记录查询失败",
					});
				if (!/^pool-([1-9]|1[0-9]|2[0-5])$/.test(input.companyId))
					throw new TRPCError({ code: "NOT_FOUND" });
				const rows = Array.from({ length: 23 }, (_, index) => ({
					id: `detail-event-${index + 1}`,
					kind: ["RELEASE", "CLAIM", "AUTO_RELEASE"][index % 3],
					reason: `历史原因${String(index + 1).padStart(2, "0")}`,
					actorName: "测试操作人",
					previousOwnerName: index % 3 === 1 ? null : "原跟进人测试",
					nextOwnerName: index % 3 === 1 ? "测试领取人" : null,
					createdAt: "2026-10-09T00:00:00.000Z",
				})).filter((row) => input.kind === "all" || row.kind === input.kind);
				return {
					rows: rows.slice(
						(input.page - 1) * input.pageSize,
						input.page * input.pageSize,
					),
					total: rows.length,
					page: input.page,
					pageSize: input.pageSize,
				};
			}),
		mail: t.procedure.input(customerPoolMailInput).query(async ({ input }) => {
			await Bun.sleep(500);
			manage();
			if (!poolVisibility.mail)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "没有读取公海邮件动态的权限",
				});
			if (poolFailure)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "测试公海邮件动态查询失败",
				});
			if (!/^pool-([1-9]|1[0-9]|2[0-5])$/.test(input.companyId))
				throw new TRPCError({ code: "NOT_FOUND" });
			const rows = Array.from({ length: 23 }, (_, index) => ({
				id: `detail-mail-${index + 1}`,
				direction: index % 2 === 0 ? "INBOUND" : "OUTBOUND",
				subject: `隔离邮件动态${String(index + 1).padStart(2, "0")}`,
				snippet: "隔离邮件摘要",
				fromEmail: "sender@example.test",
				fromName: "测试发件人",
				sentAt: "2026-10-09T00:00:00.000Z",
			})).filter(
				(row) => input.direction === "all" || row.direction === input.direction,
			);
			return {
				rows: rows.slice(
					(input.page - 1) * input.pageSize,
					input.page * input.pageSize,
				),
				total: rows.length,
				page: input.page,
				pageSize: input.pageSize,
			};
		}),
		followups: t.procedure
			.input(customerPoolFollowupsInput)
			.query(async ({ input }) => {
				await Bun.sleep(500);
				manage();
				if (!poolVisibility.followups)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "没有读取公海跟进记录的权限",
					});
				if (poolFailure)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "测试公海跟进查询失败",
					});
				if (!/^pool-([1-9]|1[0-9]|2[0-5])$/.test(input.companyId))
					throw new TRPCError({ code: "NOT_FOUND" });
				const rows = Array.from({ length: 23 }, (_, index) => ({
					id: `detail-followup-${index + 1}`,
					type: ["NOTE", "CALL", "MEETING"][index % 3],
					subject: `隔离跟进${String(index + 1).padStart(2, "0")}`,
					body:
						index === 0
							? '<img src="invalid" onerror="alert(1)">仅显示文本'
							: "隔离跟进内容",
					createdAt: "2026-10-09T00:00:00.000Z",
					occurredAt: null,
					createdBy: { id: "fixture-user", name: "测试记录人" },
				})).filter((row) => input.kind === "all" || row.type === input.kind);
				return {
					rows: rows.slice(
						(input.page - 1) * input.pageSize,
						input.page * input.pageSize,
					),
					total: rows.length,
					page: input.page,
					pageSize: input.pageSize,
				};
			}),
		contacts: t.procedure
			.input(customerPoolContactsInput)
			.query(async ({ input }) => {
				await Bun.sleep(500);
				manage();
				if (poolFailure)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "测试公海联系人查询失败",
					});
				if (!/^pool-([1-9]|1[0-9]|2[0-5])$/.test(input.companyId))
					throw new TRPCError({ code: "NOT_FOUND" });
				const rows = poolVisibility.contacts
					? Array.from({ length: 23 }, (_, index) => ({
							id: `detail-contact-${index + 1}`,
							firstName: `详情联系人${String(index + 1).padStart(2, "0")}`,
							lastName: "测试",
							email: `contact${index + 1}@example.test`,
							phone: null,
							title: "测试职位",
							primary: index === 0,
						}))
					: [];
				return {
					visible: poolVisibility.contacts,
					rows: rows.slice(
						(input.page - 1) * input.pageSize,
						input.page * input.pageSize,
					),
					total: rows.length,
					page: input.page,
					pageSize: input.pageSize,
				};
			}),
		byId: t.procedure
			.input(customerPoolDetailInput)
			.query(async ({ input }) => {
				await Bun.sleep(500);
				manage();
				if (poolFailure)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "测试公海详情查询失败",
					});
				if (!/^pool-([1-9]|1[0-9]|2[0-5])$/.test(input.companyId))
					throw new TRPCError({
						code: "NOT_FOUND",
						message: "公海客户不存在或已移出公海",
					});
				return {
					id: input.companyId,
					name: "公海详情隔离测试客户",
					domain: "example.test",
					website: "https://example.test",
					description: "仅供公海详情浏览器验收",
					industry: "测试行业",
					city: "测试城市",
					country: "中国",
					countryCode: "CN",
					customerStarRating: 3,
					purchaseIntent: null,
					annualPurchaseBand: null,
					productInterest: null,
					leadSource: "网站",
					source: "MANUAL",
					createdAt: "2026-10-01T00:00:00.000Z",
					updatedAt: "2026-10-09T00:00:00.000Z",
					poolEnteredAt: "2026-10-09T00:00:00.000Z",
					poolVersion: 3,
					poolEntryMethod: "RULE",
					customerStage: {
						id: "fixture-stage",
						name: "测试阶段",
						color: "#0A6AFF",
					},
					businessType: { id: "fixture-type", name: "测试类型" },
					groups: [{ id: "fixture-group", name: "测试分组", parentId: null }],
					tags: [
						{
							id: "pool-tag",
							name: "公海测试标签",
							color: "#0A6AFF",
							scope: "COMPANY",
						},
					],
					followed: poolFollows.has(input.companyId),
					previousOwner: { id: "old-owner", name: "原跟进人测试" },
					recordedReleaseCount: 2,
					lastClaimAt: "2026-10-02T00:00:00.000Z",
					releaseReason: "测试移入原因",
					lastContactAt: poolVisibility.mail
						? "2026-10-08T12:00:00.000Z"
						: poolVisibility.followups
							? "2026-10-08T10:00:00.000Z"
							: null,
					lastFollowupAt: poolVisibility.followups
						? "2026-10-08T11:00:00.000Z"
						: null,
				};
			}),
		setFollow: t.procedure
			.input(customerPoolFollowInput)
			.mutation(async ({ input }) => {
				await Bun.sleep(500);
				manage();
				if (poolFailure)
					throw new TRPCError({ code: "FORBIDDEN", message: "测试关注失败" });
				if (!/^pool-([1-9]|1[0-9]|2[0-5])$/.test(input.companyId))
					throw new TRPCError({ code: "NOT_FOUND" });
				if (input.followed) poolFollows.add(input.companyId);
				else poolFollows.delete(input.companyId);
				writes.push({
					action: input.followed ? "followPool" : "unfollowPool",
					id: input.companyId,
				});
				return input;
			}),
		filterOptions: t.procedure.query(() => {
			manage();
			return {
				countries: [
					{ code: "CN", name: "中国" },
					{ code: "US", name: "美国" },
				],
				stages: [{ id: "fixture-stage", name: "测试阶段", color: "#0A6AFF" }],
			};
		}),
		list: t.procedure.input(customerPoolListInput).query(async ({ input }) => {
			poolListCalls.push(input);
			if (input.contactWindow === "inquiries7days" && !poolVisibility.mail)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "没有读取询盘邮件的权限",
				});
			if (
				input.contactWindow === "last7days" &&
				!poolVisibility.followups &&
				!poolVisibility.mail
			)
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "没有读取联系记录的权限",
				});
			await Bun.sleep(500);
			manage();
			if (poolFailure)
				throw new TRPCError({ code: "FORBIDDEN", message: "测试公海查询失败" });
			const rows = Array.from({ length: 25 }, (_, index) => ({
				id: `pool-${index + 1}`,
				name: `公海测试客户${String(index + 1).padStart(2, "0")}`,
				followed: poolFollows.has(`pool-${index + 1}`),
				poolEntryMethod: [
					"MANUAL",
					"RULE",
					"WORKFLOW",
					"CUSTOMER_CONNECT",
					null,
				][index % 5],
				country: index % 2 === 0 ? "中国" : "美国",
				countryCode: index % 2 === 0 ? "CN" : "US",
				leadSource: "网站",
				poolVersion: 1,
				customerStageId: index % 2 === 0 ? "fixture-stage" : null,
				poolEnteredAt: "2026-10-09T00:00:00.000Z",
				poolPreviousOwnerId: "old-owner",
				lastContactAt:
					poolVisibility.followups && index % 2 === 0
						? "2026-10-08T10:00:00.000Z"
						: null,
				latestFollowup:
					poolVisibility.followups && index % 2 === 0
						? {
								id: `pool-note-${index + 1}`,
								text: "公海跟进测试",
								createdAt: "2026-10-08T11:00:00.000Z",
							}
						: null,
				latestDynamic:
					poolVisibility.mail && index % 2 === 0
						? {
								id: `pool-message-${index + 1}`,
								subject: "公海邮件主题测试",
								sentAt: "2026-10-08T12:00:00.000Z",
							}
						: null,
				previousOwner: { id: "old-owner", name: "原跟进人测试" },
				tags: [
					{
						id: "pool-tag",
						name: "公海测试标签",
						color: "#0A6AFF",
						scope: "COMPANY",
					},
				],
				primaryContact: poolVisibility.contacts
					? {
							id: `pool-contact-${index + 1}`,
							firstName: "主要",
							lastName: "联系人测试",
						}
					: null,
			})).filter(
				(row) =>
					(input.contactWindow !== "inquiries7days" ||
						(poolVisibility.mail && Number(row.id.split("-")[1]) % 3 === 1)) &&
					(input.contactWindow !== "last7days" ||
						row.lastContactAt !== null ||
						row.latestDynamic !== null) &&
					(input.entryMethod === undefined ||
						row.poolEntryMethod === input.entryMethod) &&
					(input.scope !== "followed" || row.followed) &&
					row.name.includes(input.q) &&
					(!input.countryCode || row.countryCode === input.countryCode) &&
					(input.stageId === undefined ||
						row.customerStageId === input.stageId),
			);
			const field = {
				releasedAt: "poolEnteredAt",
				name: "name",
				country: "country",
				source: "leadSource",
			} as const;
			rows.sort((left, right) => {
				const primary = left[field[input.sort ?? "releasedAt"]].localeCompare(
					right[field[input.sort ?? "releasedAt"]],
				);
				return primary
					? primary * ((input.direction ?? "desc") === "asc" ? 1 : -1)
					: left.id.localeCompare(right.id);
			});
			return {
				rows: rows.slice(
					(input.page - 1) * input.pageSize,
					input.page * input.pageSize,
				),
				total: rows.length,
				page: input.page,
				pageSize: input.pageSize,
			};
		}),
	}),
	companies: t.router({
		list: t.procedure.input(companyListInput).query(({ input }) => {
			if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
			const rows = mergeCandidates.filter(
				(row) => !mergedIds.has(row.id) && row.name.includes(input.q),
			);
			return {
				rows: rows.slice(
					(input.page - 1) * input.pageSize,
					input.page * input.pageSize,
				),
				total: rows.length,
				facetCounts: {},
			};
		}),
		mergeBatchPreview: t.procedure
			.input(companyMergeBatchPreviewInput)
			.query(({ input }) => {
				if (role !== "admin" || input.mergeIds.includes("candidate-13"))
					throw new TRPCError({ code: "FORBIDDEN" });
				mergePreviews.push(input);
				const companies = [
					{ id: input.keepId, name: "隔离保留客户" },
					...mergeCandidates.filter((row) => input.mergeIds.includes(row.id)),
				];
				return {
					keep: companies[0],
					companies,
					expected: companies.map((row) => ({
						companyId: row.id,
						updatedAt: mergeVersion,
					})),
					fields: [
						{
							field: "description",
							defaultSourceId: input.keepId,
							values: companies.map((row) => ({
								companyId: row.id,
								value: `资料-${row.name}`,
							})),
						},
					],
					following: { followers: [], groupCheck: false },
				};
			}),
		mergeBatch: t.procedure
			.input(companyMergeBatchInput)
			.mutation(async ({ input }) => {
				if (role !== "admin" || input.mergeIds.includes("candidate-13"))
					throw new TRPCError({ code: "FORBIDDEN" });
				if (
					input.expected.some(
						(row) => row.updatedAt.toISOString() !== mergeVersion,
					)
				)
					throw new TRPCError({
						code: "CONFLICT",
						message: "隔离资料已变化，请重新读取",
					});
				await Bun.sleep(200);
				mergeWrites.push(input);
				for (const id of input.mergeIds) mergedIds.add(id);
				return { id: input.keepId };
			}),
		communicationReport: t.procedure
			.input(customerCommunicationReportInput)
			.query(async ({ input }) => {
				await Bun.sleep(400);
				if (input.scope === "CUSTOMER" && input.companyId !== "fixture-company")
					throw new TRPCError({ code: "NOT_FOUND" });
				if (poolFailure)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "测试沟通分析失败",
					});
				const multiplier = input.scope === "ALL" ? 2 : 1;
				const totals = [
					...(poolVisibility.followups
						? [
								{ metric: "FOLLOWUP_NOTE", count: String(1001 * multiplier) },
								{ metric: "FOLLOWUP_CALL", count: String(2 * multiplier) },
							]
						: []),
					...(poolVisibility.mail
						? [
								{ metric: "EMAIL_INBOUND", count: String(3 * multiplier) },
								{ metric: "EMAIL_OUTBOUND", count: String(multiplier) },
							]
						: []),
				];
				return {
					...input,
					authors: totals
						.filter((row) => row.metric !== "EMAIL_INBOUND")
						.map((row) => ({
							...row,
							actorId: row.metric === "EMAIL_OUTBOUND" ? null : "fixture-user",
							actorName: row.metric === "EMAIL_OUTBOUND" ? null : "测试跟进人",
						})),
					authorCustomerTotals: [
						{
							actorId: "fixture-user",
							sentEmailCustomers: "0",
							followupCustomers: String(multiplier),
						},
						{
							actorId: null,
							sentEmailCustomers: String(multiplier),
							followupCustomers: "0",
						},
					],
					availability: {
						followups: poolVisibility.followups,
						mail: poolVisibility.mail,
					},
					totals,
					trend: totals.map((row) => ({ ...row, period: "2026-10-01" })),
				};
			}),
		communicationAnalytics: t.procedure
			.input(customerCommunicationAnalyticsInput)
			.query(async ({ input }) => {
				await Bun.sleep(400);
				if (input.companyId !== "fixture-company")
					throw new TRPCError({ code: "NOT_FOUND" });
				if (poolFailure)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "测试沟通分析失败",
					});
				const totals = [
					...(poolVisibility.followups
						? [
								{ metric: "FOLLOWUP_NOTE", count: "1001" },
								{ metric: "FOLLOWUP_CALL", count: "2" },
							]
						: []),
					...(poolVisibility.mail
						? [
								{ metric: "EMAIL_INBOUND", count: "3" },
								{ metric: "EMAIL_OUTBOUND", count: "1" },
							]
						: []),
				];
				return {
					...input,
					authors: totals
						.filter((row) => row.metric !== "EMAIL_INBOUND")
						.map((row) => ({
							...row,
							actorId: row.metric === "EMAIL_OUTBOUND" ? null : "fixture-user",
							actorName: row.metric === "EMAIL_OUTBOUND" ? null : "测试跟进人",
						})),
					availability: {
						followups: poolVisibility.followups,
						mail: poolVisibility.mail,
					},
					totals,
					trend: totals.map((row) => ({ ...row, period: "2026-10-01" })),
				};
			}),
		productTrends: t.procedure
			.input(customerProductTrendsInput)
			.query(async ({ input }) => {
				await Bun.sleep(400);
				if (input.companyId !== "fixture-company")
					throw new TRPCError({ code: "NOT_FOUND" });
				if (poolFailure)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "测试产品趋势失败",
					});
				const empty =
					input.statuses.length === 1 && input.statuses[0] === "CANCELLED";
				return {
					...input,
					rows: empty
						? []
						: input.products.map((product) => ({
								...product,
								period: "2026-10-01",
								quantity: "1.000",
								amount: product.currency === "EUR" ? "1.00" : "0.30",
								orderCount: "1",
							})),
					totals: empty
						? []
						: [
								...new Set(input.products.map((product) => product.currency)),
							].map((currency) => {
								const count = input.products.filter(
									(product) => product.currency === currency,
								).length;
								return {
									currency,
									quantity: `${count}.000`,
									amount:
										currency === "EUR"
											? `${count}.00`
											: `${Math.floor((count * 30) / 100)}.${String((count * 30) % 100).padStart(2, "0")}`,
									orderCount: "1",
								};
							}),
				};
			}),
		salesAnalytics: t.procedure
			.input(customerSalesAnalyticsInput)
			.query(async ({ input }) => {
				await Bun.sleep(400);
				if (input.companyId !== "fixture-company")
					throw new TRPCError({ code: "NOT_FOUND" });
				if (poolFailure)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "测试销售分析失败",
					});
				const orders = [
					{
						currency: "USD",
						amount: "0.30",
						orderCount: "2",
						averageAmount: "0.15",
					},
					{
						currency: "EUR",
						amount: "1.00",
						orderCount: "1",
						averageAmount: "1.00",
					},
				];
				const allProducts = Array.from({ length: 23 }, (_, index) => ({
					sku: index === 1 ? null : `sales-sku-${index + 1}`,
					description: `销售测试产品${index + 1}`,
					currency: index === 1 ? "EUR" : "USD",
					quantity: "1.000",
					amount: index === 1 ? "1.00" : "0.30",
				}));
				const empty =
					input.statuses.length === 1 && input.statuses[0] === "CANCELLED";
				return {
					...input,
					totals: empty ? [] : orders,
					trend: empty
						? []
						: orders.map((order) => ({ ...order, period: "2026-10-01" })),
					products: empty
						? []
						: allProducts.slice(
								(input.page - 1) * input.pageSize,
								input.page * input.pageSize,
							),
					productTotal: empty ? "0" : "23",
				};
			}),
		operationHistory: t.procedure
			.input(customerPoolTimelineInput)
			.query(({ input }) => {
				tipReads.push("history");
				if (["no-company", "no-contact", "none"].includes(role))
					throw new TRPCError({ code: "FORBIDDEN" });
				if (input.companyId !== "fixture-company")
					throw new TRPCError({ code: "NOT_FOUND" });
				const rows = Array.from({ length: 23 }, (_, index) => ({
					source: "CUSTOMER" as const,
					id: `private-history-${String(index + 1).padStart(2, "0")}`,
					kind:
						process.argv.includes("--tips") && (index === 0 || index === 22)
							? ("CONTACT_CREATE" as const)
							: ("COMPANY_EDIT" as const),
					actorName: `私海历史操作人${index + 1}`,
					createdAt: new Date(
						Date.UTC(2026, 9, 8, 0, 0, 23 - index),
					).toISOString(),
					changes:
						process.argv.includes("--classification") && index === 0
							? [
									{
										field: "customerType" as const,
										before: "LEAD",
										after: "BUYER",
									},
									{
										field: "name" as const,
										before: "修改前1",
										after: "修改后1",
									},
								]
							: [
									{
										field: "name",
										before: `修改前${index + 1}`,
										after: `修改后${index + 1}`,
									},
								],
				})).filter(
					(row) =>
						!input.cursor ||
						row.createdAt < input.cursor.createdAt ||
						(row.createdAt === input.cursor.createdAt &&
							row.id < input.cursor.id),
				);
				const page = rows.slice(0, input.pageSize);
				const last = page.at(-1);
				return {
					rows: page,
					nextCursor:
						rows.length > input.pageSize && last
							? { createdAt: last.createdAt, source: last.source, id: last.id }
							: null,
				};
			}),
		documentList: t.procedure
			.input(customerDocumentListInput)
			.query(({ input }) => fixtureDocumentList(input, false)),
		poolReleaseOptions: t.procedure
			.input((value: unknown) => value)
			.query(() => {
				manage();
				return {
					companyId: "fixture-company",
					version: poolVersion,
					reasonRequired: true,
					reasons: [{ id: "fixture-reason", name: "无效线索" }],
				};
			}),
		releaseToPool: t.procedure
			.input(customerPoolReleaseInput)
			.mutation(async ({ input }) => {
				poolCalls.push(input);
				await Bun.sleep(1200);
				manage();
				if (poolFailure)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "测试拒绝，未移入公海",
					});
				if (poolReleased || input.version !== poolVersion)
					throw new TRPCError({
						code: "CONFLICT",
						message: "测试客户状态已变化",
					});
				if (input.reasonId !== "fixture-reason")
					throw new TRPCError({ code: "BAD_REQUEST", message: "请选择原因" });
				poolReleased = true;
				poolVersion += 1;
				writes.push({ action: "releaseToPool", id: input.companyId });
				return {
					eventId: "fixture-event",
					companyId: input.companyId,
					poolVersion,
					kind: "RELEASE",
				};
			}),
		update: t.procedure.input(companyUpdateArgs).mutation(async ({ input }) => {
			if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
			if (input.data.name === "模拟失败")
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "隔离保存失败",
				});
			await Bun.sleep(200);
			profileWrites.push(structuredClone(input));
			Object.assign(editedProfile, input.data);
			return { id: input.id, ...editedProfile };
		}),
		byId: t.procedure
			.input((value: unknown) => value)
			.query(() => ({
				...editedProfile,
				id: "fixture-company",
				tags: tags.filter((tag) => assignedTags.includes(tag.id)),
				groups: groups
					.filter((group) => assigned.includes(group.id))
					.map(({ id, name }) => ({ id, name })),
			})),
	}),
	customerSettings: t.router({
		poolMembers: t.procedure
			.input(
				(value: unknown) =>
					value as { q?: string; page: number; pageSize: number },
			)
			.query(({ input }) => {
				if (memberFailure)
					throw new TRPCError({
						code: "INTERNAL_SERVER_ERROR",
						message: "成员读取失败，请重试",
					});
				const q = (input.q ?? "").trim().toLowerCase();
				const rows = poolMembers.filter((member) =>
					member.name.toLowerCase().includes(q),
				);
				const start = (input.page - 1) * input.pageSize;
				return {
					rows: rows.slice(start, start + input.pageSize),
					total: rows.length,
				};
			}),
		poolReasons: t.procedure
			.input(
				(value: unknown) =>
					value as { page: number; pageSize: number; q?: string },
			)
			.query(({ input }) => {
				if (reasonFailure)
					throw new TRPCError({
						code: "INTERNAL_SERVER_ERROR",
						message: "原因读取失败，请重试",
					});
				const start = (input.page - 1) * input.pageSize;
				return {
					rows: poolReasons.slice(start, start + input.pageSize),
					total: poolReasons.length,
				};
			}),
		savePoolReason: t.procedure
			.input(
				(value: unknown) =>
					value as { id?: string; name: string; version?: number },
			)
			.mutation(({ input }) => {
				editable();
				if (!input.name.trim()) throw new TRPCError({ code: "BAD_REQUEST" });
				if (input.id) {
					const row = poolReasons.find((reason) => reason.id === input.id);
					if (!row) throw new TRPCError({ code: "NOT_FOUND" });
					row.name = input.name.trim();
					row.version += 1;
					return row;
				}
				const created = {
					id: `pool-reason-${poolReasons.length + 1}`,
					name: input.name.trim(),
					version: 1,
				};
				poolReasons.push(created);
				return created;
			}),
		deletePoolReason: t.procedure
			.input((value: unknown) => value as { id: string; version?: number })
			.mutation(({ input }) => {
				editable();
				const index = poolReasons.findIndex((reason) => reason.id === input.id);
				if (index < 0) throw new TRPCError({ code: "NOT_FOUND" });
				poolReasons.splice(index, 1);
				return { id: input.id };
			}),
		tags: t.procedure.input(customerTagListInput).query(({ input }) => {
			const rows = tags.filter(
				(tag) =>
					tag.scope === input.scope &&
					tag.name.toLowerCase().includes(input.q.toLowerCase()),
			);
			return {
				rows: rows.slice(
					(input.page - 1) * input.pageSize,
					input.page * input.pageSize,
				),
				total: rows.length,
			};
		}),
		tagOptions: t.procedure.query(() => tags),
		saveCompanyTag: t.procedure
			.input(customerCompanyTagSaveInput)
			.mutation(({ input }) => saveTag(input)),
		savePrivateTag: t.procedure
			.input(customerPrivateTagSaveInput)
			.mutation(({ input }) => saveTag(input)),
		deleteCompanyTag: t.procedure
			.input(customerTagDeleteInput)
			.mutation(({ input }) => deleteTag(input, "COMPANY")),
		deletePrivateTag: t.procedure
			.input(customerTagDeleteInput)
			.mutation(({ input }) => deleteTag(input, "PRIVATE")),
		assignTags: t.procedure
			.input(customerTagAssignInput)
			.mutation(({ input }) => {
				editable();
				if (
					JSON.stringify([...input.expectedTagIds].sort()) !==
					JSON.stringify([...assignedTags].sort())
				)
					throw new TRPCError({
						code: "CONFLICT",
						message: "客户标签已更新，请重新加载",
					});
				if (input.tagIds.some((id) => !tags.some((tag) => tag.id === id)))
					throw new TRPCError({ code: "BAD_REQUEST" });
				assignedTags = [...new Set(input.tagIds)];
				writes.push({ action: "assignTags", id: input.companyId });
				return { companyId: input.companyId, tagIds: assignedTags };
			}),
		groups: t.procedure.query(() => {
			if (role === "sales") throw new TRPCError({ code: "FORBIDDEN" });
			return groups;
		}),
		groupOptions: t.procedure.query(() => groups),
		moveGroups: t.procedure
			.input(customerGroupMoveInput)
			.mutation(async ({ input }) => {
				editable();
				moveCalls.push(input);
				await Bun.sleep(800);
				if (moveFailure)
					throw new TRPCError({
						code: "CONFLICT",
						message: "测试批量移动失败",
					});
				if (
					input.groupId &&
					!groups.some((group) => group.id === input.groupId)
				)
					throw new TRPCError({ code: "NOT_FOUND", message: "测试分组不存在" });
				assigned = input.groupId ? [input.groupId] : [];
				writes.push({ action: "moveGroups", id: input.companyIds.join(",") });
				return { ...input, changed: input.companyIds.length };
			}),
		saveGroup: t.procedure
			.input(customerGroupSaveInput)
			.mutation(({ input }) => {
				manage();
				const existing = groups.find((group) => group.id === input.id);
				if (input.id && (!existing || existing.version !== input.version))
					throw new TRPCError({
						code: "CONFLICT",
						message: "分组已更新，请刷新后重试",
					});
				if (
					groups.some(
						(group) =>
							group.id !== input.id &&
							group.parentId === input.parentId &&
							group.name.toLowerCase() === input.name.toLowerCase(),
					)
				)
					throw new TRPCError({
						code: "CONFLICT",
						message: "同一层级已存在同名分组",
					});
				const row = {
					...input,
					id: input.id ?? `fixture-group-${++serial}`,
					version: (existing?.version ?? 0) + 1,
				};
				groups = [...groups.filter((group) => group.id !== row.id), row];
				writes.push({ action: "save", id: row.id });
				return row;
			}),
		deleteGroup: t.procedure
			.input(customerGroupDeleteInput)
			.mutation(({ input }) => {
				manage();
				if (
					assigned.includes(input.id) ||
					groups.some((group) => group.parentId === input.id)
				)
					throw new TRPCError({
						code: "CONFLICT",
						message: "请先移除子分组和客户关联",
					});
				const existing = groups.find((group) => group.id === input.id);
				if (!existing || existing.version !== input.version)
					throw new TRPCError({ code: "CONFLICT" });
				groups = groups.filter((group) => group.id !== input.id);
				writes.push({ action: "delete", id: input.id });
				return { deleted: true };
			}),
		assignGroups: t.procedure
			.input(customerGroupAssignInput)
			.mutation(({ input }) => {
				if (role === "viewer") throw new TRPCError({ code: "FORBIDDEN" });
				if (
					JSON.stringify([...input.expectedGroupIds].sort()) !==
					JSON.stringify([...assigned].sort())
				)
					throw new TRPCError({
						code: "CONFLICT",
						message: "客户分组已更新，请刷新后重试",
					});
				assigned = input.groupIds;
				writes.push({ action: "assign", id: input.companyId });
				return { companyId: input.companyId, groupIds: assigned };
			}),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL("./customer-groups.browser.tsx", import.meta.url).pathname.replace(
			/^\/([A-Z]:)/,
			"$1",
		),
	],
	target: "browser",
	define: {
		"process.env.NODE_ENV": JSON.stringify("production"),
		"process.env": "{}",
	},
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const script = build.outputs.find((output) => output.path.endsWith(".js"));
if (!script) throw new Error("Missing browser bundle");
const componentStyles = (
	await Promise.all(
		build.outputs
			.filter((output) => output.path.endsWith(".css"))
			.map((output) => output.text()),
	)
).join("\n");
const stylesheet = Bun.file(
	new URL("../../../.scratch/customer-group-ui.css", import.meta.url),
);
if (!(await stylesheet.exists()))
	throw new Error("Build current shared UI stylesheet first.");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: Number(
		process.argv.find((argument) => argument.startsWith("--port="))?.slice(7) ??
			0,
	),
	async fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/fixture/tip-reads") return Response.json(tipReads);
		if (url.pathname === "/fixture/profile-writes")
			return Response.json(profileWrites);
		if (url.pathname === "/fixture/merge-evidence")
			return Response.json({ previews: mergePreviews, writes: mergeWrites });
		if (
			url.pathname === "/fixture/merge-conflict" &&
			request.method === "POST"
		) {
			mergeVersion = "2026-10-02T00:00:00.000Z";
			return Response.json({ changed: true });
		}
		if (
			url.pathname === "/fixture/document-version" &&
			request.method === "POST"
		) {
			const value: unknown = await request.json();
			if (
				!value ||
				typeof value !== "object" ||
				!("id" in value) ||
				typeof value.id !== "string" ||
				Object.keys(value).length !== 1 ||
				!/^document-([1-9]|[1-3][0-9]|4[0-3])$/.test(value.id) ||
				deletedDocuments.has(value.id)
			)
				return new Response("Invalid document", { status: 400 });
			const version = (documentVersions.get(value.id) ?? 1) + 1;
			documentVersions.set(value.id, version);
			return Response.json({ id: value.id, version, database: "none" });
		}
		if (url.pathname === "/fixture/document-delete-state")
			return Response.json({
				documentDeleteCalls,
				deleted: [...deletedDocuments],
				database: "none",
			});
		if (
			url.pathname === "/fixture/document-delete-failure" &&
			request.method === "POST"
		) {
			const value: unknown = await request.json();
			if (
				!value ||
				typeof value !== "object" ||
				!("failed" in value) ||
				typeof value.failed !== "boolean" ||
				Object.keys(value).length !== 1
			)
				return new Response("Invalid failure", { status: 400 });
			documentDeleteFailure = value.failed;
			return Response.json({ documentDeleteFailure, database: "none" });
		}
		if (
			url.pathname.startsWith(
				"/api/customer-documents/private/fixture-company/",
			) &&
			request.method === "DELETE"
		) {
			if (role !== "admin" || accessFailure)
				return new Response("Denied", { status: 403 });
			const id = decodeURIComponent(url.pathname.split("/").at(-1)!);
			const value: unknown = await request.json();
			if (
				!value ||
				typeof value !== "object" ||
				!("version" in value) ||
				!Number.isInteger(value.version) ||
				Object.keys(value).length !== 1
			)
				return new Response("Conflict", { status: 409 });
			documentDeleteCalls.push({ id, version: value.version });
			if (value.version !== (documentVersions.get(id) ?? 1))
				return new Response("Version conflict", { status: 409 });
			await Bun.sleep(500);
			if (documentDeleteFailure)
				return new Response("Fixture failure", { status: 500 });
			if (
				!/^document-([1-9]|[1-3][0-9]|4[0-3])$/.test(id) ||
				deletedDocuments.has(id)
			)
				return new Response("Not found", { status: 404 });
			deletedDocuments.add(id);
			return Response.json({ id, deleted: true });
		}
		if (
			url.pathname === "/" ||
			url.pathname === "/documents" ||
			url.pathname === "/private-history" ||
			url.pathname === "/customer-business" ||
			url.pathname === "/customer-tips" ||
			url.pathname === "/customer-edit" ||
			url.pathname === "/customer-merge" ||
			url.pathname === "/sales-analytics" ||
			url.pathname === "/continent-filter" ||
			url.pathname === "/communication-report" ||
			url.pathname === "/access-status" ||
			url.pathname === "/group-move" ||
			url.pathname === "/pool-release" ||
			url.pathname === "/pool-list" ||
			url.pathname === "/member-picker" ||
			url.pathname === "/member-picker-readonly" ||
			url.pathname === "/pool-reasons" ||
			url.pathname === "/pool-detail" ||
			url.pathname === "/ingcho/companies/public" ||
			url.pathname.startsWith("/ingcho/companies/public/")
		)
			return new Response(
				`<!doctype html><html lang="zh" data-color-theme="okki-blue"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"><title>Isolated customer group UI</title><body><div id="root" data-language="${url.searchParams.get("lang") === "en" ? "en" : "zh"}"></div><script type="module" src="/bundle.js"></script></body></html>`,
				{
					headers: {
						"content-type": "text/html; charset=utf-8",
						"cache-control": "no-store",
					},
				},
			);
		if (url.pathname === "/bundle.js")
			return new Response(script, {
				headers: { "content-type": "application/javascript" },
			});
		if (url.pathname === "/styles.css")
			return new Response((await stylesheet.text()) + "\n" + componentStyles, {
				headers: { "content-type": "text/css; charset=utf-8" },
			});
		if (
			url.pathname === "/fixture/pool-settings-failure" &&
			request.method === "POST"
		) {
			const value = (await request.json()) as {
				members?: boolean;
				reasons?: boolean;
			};
			memberFailure = value.members === true;
			reasonFailure = value.reasons === true;
			return Response.json({ memberFailure, reasonFailure });
		}
		if (url.pathname === "/fixture/conflict" && request.method === "POST") {
			const input = (await request.json()) as { id: string };
			const group = groups.find((row) => row.id === input.id);
			if (!group) return new Response("Missing group", { status: 404 });
			group.version += 1;
			return Response.json({ id: group.id, version: group.version });
		}
		if (url.pathname === "/fixture/tag-conflict" && request.method === "POST") {
			const input = (await request.json()) as { id: string };
			const tag = tags.find((row) => row.id === input.id);
			if (!tag) return new Response("Missing tag", { status: 404 });
			tag.version += 1;
			return Response.json({ id: tag.id, version: tag.version });
		}
		if (url.pathname === "/probe")
			return Response.json({
				role,
				groups,
				assigned,
				tags,
				assignedTags,
				writes,
				moveCalls,
				poolCalls,
				poolListCalls,
				poolVersion,
				poolReleased,
				poolVisibility,
				poolFollows: [...poolFollows],
				database: "none",
			});
		if (url.pathname === "/fixture/move-setup" && request.method === "POST") {
			const value = (await request.json()) as { failed: boolean };
			moveFailure = value.failed === true;
			groups = [
				{
					id: "fixture-group",
					name: "普通测试",
					parentId: null,
					position: 0,
					version: 1,
				},
				{
					id: "fixture-child",
					name: "子组测试",
					parentId: "fixture-group",
					position: 0,
					version: 1,
				},
				{
					id: "fixture-other",
					name: "意向测试",
					parentId: null,
					position: 1,
					version: 1,
				},
			];
			return Response.json({ moveFailure });
		}
		if (
			url.pathname === "/fixture/pool-visibility" &&
			request.method === "POST"
		) {
			const value = (await request.json()) as Record<string, unknown>;
			if (
				["contacts", "followups", "mail"].some(
					(key) => typeof value[key] !== "boolean",
				)
			)
				return new Response("Invalid visibility", { status: 400 });
			poolVisibility = {
				contacts: value.contacts === true,
				followups: value.followups === true,
				mail: value.mail === true,
			};
			return Response.json(poolVisibility);
		}
		if (url.pathname === "/fixture/pool-failure" && request.method === "POST") {
			const value = (await request.json()) as { failed: boolean };
			poolFailure = value.failed === true;
			return Response.json({ poolFailure });
		}
		if (url.pathname === "/fixture/role" && request.method === "POST") {
			const value = (await request.json()) as { role: string };
			if (
				![
					"admin",
					"viewer",
					"sales",
					"no-mail",
					"no-contact",
					"no-company",
					"none",
				].includes(value.role)
			)
				return new Response("Invalid role", { status: 400 });
			role = value.role;
			return Response.json({ role });
		}
		if (
			url.pathname === "/fixture/access-failure" &&
			request.method === "POST"
		) {
			const value: unknown = await request.json();
			if (
				!value ||
				typeof value !== "object" ||
				!("failed" in value) ||
				typeof value.failed !== "boolean" ||
				Object.keys(value).length !== 1
			)
				return new Response("Invalid failure", { status: 400 });
			accessFailure = value.failed;
			return Response.json({ accessFailure, database: "none" });
		}
		if (
			url.pathname === "/fixture/document-failure" &&
			request.method === "POST"
		) {
			const value: unknown = await request.json();
			if (
				!value ||
				typeof value !== "object" ||
				!("failed" in value) ||
				typeof value.failed !== "boolean" ||
				Object.keys(value).length !== 1
			)
				return new Response("Invalid failure", { status: 400 });
			documentFailure = value.failed;
			return Response.json({ documentFailure, database: "none" });
		}
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		return new Response("Not found", { status: 404 });
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none", providerSending: false })}\n`,
);
