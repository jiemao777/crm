import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import type { z } from "zod";
import { customerBulkFieldInput } from "../../api/src/companies/customer-bulk-fields.contracts";
import {
	customerBusinessTypeDeleteInput,
	customerBusinessTypeListInput,
	customerBusinessTypeSaveInput,
} from "../../api/src/companies/customer-business-types.contracts";
import { customerGroupAssignInput } from "../../api/src/companies/customer-groups.contracts";
import {
	customerPoolClaimLimitSaveInput,
	customerPoolConfigListInput,
	customerPoolReasonSaveInput,
	customerPoolSettingsSaveInput,
	customerPoolVersionedId,
	customerPoolWhitelistInput,
} from "../../api/src/companies/customer-pool.contracts";
import {
	customerPoolRuleSaveInput,
	type customerPoolRuleTarget,
	customerPoolRuleToggleInput,
} from "../../api/src/companies/customer-pool-rules.contracts";
import {
	customerStageDeleteInput,
	customerStageListInput,
	customerStageSaveInput,
} from "../../api/src/companies/customer-stages.contracts";
import {
	customerTagAssignInput,
	customerTagBulkInput,
} from "../../api/src/companies/customer-tags.contracts";

const trpc = initTRPC.create();
const calls: unknown[] = [];
let fail = false;
let readOnly = false;
let tagRead = true;
let nextType = 1;
let nextStage = 1;
const stages = [
	{ id: "stage-new", name: "NEW", color: "#4aa8eb", position: 0, version: 1 },
	{
		id: "stage-focus",
		name: "及时关注",
		color: "#e43e3e",
		position: 1,
		version: 1,
	},
];
const types = [
	{ id: "business-distributor", name: "分销商", position: 0, version: 1 },
	{ id: "business-wholesaler", name: "批发商", position: 1, version: 1 },
];
let poolSettings:
	| (z.infer<typeof customerPoolSettingsSaveInput> & {
			id: string;
			version: number;
	  })
	| null = {
	id: "workspace",
	version: 1,
	cooldownEnabled: false,
	cooldownDays: null,
	showHistoricalDealsAfterClaim: false,
	showContactsInPool: true,
	releaseReasonRequired: false,
	notificationLeadDays: null,
	hideDisabledWhitelistMembers: true,
	timezone: "Asia/Shanghai",
};
const poolReasons: {
	id: string;
	name: string;
	version: number;
	position: number;
}[] = [];
let nextPoolReason = 1;
const poolMembers = Array.from({ length: 25 }, (_, index) => ({
	id: `member-${index + 1}`,
	name: `测试成员${String(index + 1).padStart(2, "0")}`,
	disabledAt: null,
}));
const poolClaimLimits: {
	id: string;
	userId: string;
	quantity: number;
	period: "DAY" | "WEEK" | "MONTH" | "YEAR";
	version: number;
	user: (typeof poolMembers)[number];
}[] = [];
let nextPoolLimit = 1;
const poolWhitelist: { userId: string; user: (typeof poolMembers)[number] }[] =
	[];
const poolRules: {
	id: string;
	version: number;
	name: string;
	enabled: boolean;
	target: z.infer<typeof customerPoolRuleTarget>;
	targetName: string | null;
	condition: string;
	days: number;
	startsAt: string;
}[] = [];
let nextPoolRule = 1;
function requirePoolWrite() {
	if (fail || readOnly)
		throw new TRPCError({ code: "FORBIDDEN", message: "模拟：配置权限已撤销" });
}
const router = trpc.router({
	companies: trpc.router({
		applyBulkField: trpc.procedure
			.input(customerBulkFieldInput)
			.mutation(async ({ input }) => {
				calls.push(input);
				await Bun.sleep(1200);
				if (fail || readOnly)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "模拟：修改权限已撤销",
					});
				return { ...input, updated: input.companyIds.length };
			}),
	}),
	access: trpc.router({
		recordPermissions: trpc.procedure.query(() => ({
			read: tagRead,
			update: tagRead && !readOnly,
		})),
		me: trpc.procedure.query(() => ({
			enabled: true,
			grants: [
				{ resource: "settings", action: "read", scope: "all" },
				...(readOnly
					? []
					: [{ resource: "settings", action: "manage", scope: "all" }]),
				{ resource: "company", action: "read", scope: "all" },
				...(readOnly
					? []
					: [{ resource: "company", action: "update", scope: "own" }]),
			],
		})),
	}),
	customerSettings: trpc.router({
		assignGroups: trpc.procedure
			.input(customerGroupAssignInput)
			.mutation(({ input }) => {
				calls.push(input);
				if (!tagRead || readOnly)
					throw new TRPCError({ code: "FORBIDDEN", message: "分组权限已撤销" });
				return { companyId: input.companyId, groupIds: input.groupIds };
			}),
		assignTags: trpc.procedure
			.input(customerTagAssignInput)
			.mutation(({ input }) => {
				calls.push(input);
				if (!tagRead || readOnly)
					throw new TRPCError({ code: "FORBIDDEN", message: "标签权限已撤销" });
				return { updated: true };
			}),
		poolRules: trpc.procedure
			.input(customerPoolConfigListInput)
			.query(({ input }) => {
				const rows = poolRules.filter((row) => row.name.includes(input.q));
				return {
					rows: rows.slice(
						(input.page - 1) * input.pageSize,
						input.page * input.pageSize,
					),
					total: rows.length,
				};
			}),
		savePoolRule: trpc.procedure
			.input(customerPoolRuleSaveInput)
			.mutation(async ({ input }) => {
				calls.push(input);
				await Bun.sleep(1200);
				requirePoolWrite();
				const target = input.target;
				const targetName =
					target.kind === "GROUP"
						? target.groupId === null
							? null
							: target.groupId === "group-test"
								? "测试分组"
								: undefined
						: target.kind === "STAGE"
							? target.stageId === null
								? null
								: stages.find((row) => row.id === target.stageId)?.name
							: undefined;
				if (targetName === undefined)
					throw new TRPCError({ code: "NOT_FOUND", message: "生效范围不可用" });
				const data = {
					name: input.name,
					enabled: input.enabled,
					target: input.target,
					targetName,
					condition: input.condition.kind,
					days: input.condition.days,
					startsAt: input.startsAt,
				};
				if (input.mode === "create") {
					const row = {
						...data,
						id: `pool-rule-${nextPoolRule++}`,
						version: 1,
					};
					poolRules.push(row);
					return row;
				}
				const row = poolRules.find(
					(entry) => entry.id === input.id && entry.version === input.version,
				);
				if (!row)
					throw new TRPCError({ code: "CONFLICT", message: "规则已变更" });
				Object.assign(row, data, { version: row.version + 1 });
				return row;
			}),
		togglePoolRule: trpc.procedure
			.input(customerPoolRuleToggleInput)
			.mutation(async ({ input }) => {
				calls.push(input);
				await Bun.sleep(1200);
				requirePoolWrite();
				const row = poolRules.find(
					(entry) => entry.id === input.id && entry.version === input.version,
				);
				if (!row)
					throw new TRPCError({ code: "CONFLICT", message: "规则已变更" });
				row.enabled = input.enabled;
				row.version += 1;
				return { id: row.id, version: row.version, enabled: row.enabled };
			}),
		deletePoolRule: trpc.procedure
			.input(customerPoolVersionedId)
			.mutation(async ({ input }) => {
				calls.push(input);
				await Bun.sleep(1200);
				requirePoolWrite();
				const index = poolRules.findIndex(
					(row) => row.id === input.id && row.version === input.version,
				);
				if (index < 0)
					throw new TRPCError({ code: "CONFLICT", message: "规则已变更" });
				poolRules.splice(index, 1);
				return { deleted: true };
			}),
		groupOptions: trpc.procedure.query(() => [
			{
				id: "group-test",
				name: "测试分组",
				parentId: null,
				position: 0,
				version: 1,
			},
		]),
		poolWhitelist: trpc.procedure
			.input(customerPoolConfigListInput)
			.query(({ input }) => {
				const rows = poolWhitelist.filter((row) =>
					row.user.name.includes(input.q),
				);
				return {
					rows: rows.slice(
						(input.page - 1) * input.pageSize,
						input.page * input.pageSize,
					),
					total: rows.length,
				};
			}),
		changePoolWhitelist: trpc.procedure
			.input(customerPoolWhitelistInput)
			.mutation(async ({ input }) => {
				calls.push(input);
				await Bun.sleep(1200);
				if (fail || readOnly)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "模拟：配置权限已撤销",
					});
				if (input.mode === "add") {
					const members = input.userIds.map((id) =>
						poolMembers.find((member) => member.id === id),
					);
					if (members.some((member) => !member))
						throw new TRPCError({ code: "FORBIDDEN", message: "成员无效" });
					let changed = 0;
					for (const member of members) {
						if (
							member &&
							!poolWhitelist.some((row) => row.userId === member.id)
						) {
							poolWhitelist.push({ userId: member.id, user: member });
							changed += 1;
						}
					}
					return { changed };
				}
				let changed = 0;
				for (let index = poolWhitelist.length - 1; index >= 0; index -= 1) {
					if (input.userIds.includes(poolWhitelist[index]!.userId)) {
						poolWhitelist.splice(index, 1);
						changed += 1;
					}
				}
				return { changed };
			}),
		poolMembers: trpc.procedure
			.input(customerPoolConfigListInput)
			.query(({ input }) => {
				const filtered = poolMembers.filter((member) =>
					member.name.includes(input.q),
				);
				return {
					rows: filtered
						.slice(
							(input.page - 1) * input.pageSize,
							input.page * input.pageSize,
						)
						.map(({ id, name }) => ({ id, name })),
					total: filtered.length,
				};
			}),
		poolClaimLimits: trpc.procedure
			.input(customerPoolConfigListInput)
			.query(({ input }) => ({
				rows: poolClaimLimits.slice(
					(input.page - 1) * input.pageSize,
					input.page * input.pageSize,
				),
				total: poolClaimLimits.length,
			})),
		savePoolClaimLimit: trpc.procedure
			.input(customerPoolClaimLimitSaveInput)
			.mutation(async ({ input }) => {
				calls.push(input);
				await Bun.sleep(1200);
				if (fail || readOnly)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "模拟：配置权限已撤销",
					});
				if (input.mode === "create") {
					const members = input.userIds.map((id) =>
						poolMembers.find((member) => member.id === id),
					);
					if (
						members.some((member) => !member) ||
						poolClaimLimits.some((row) => input.userIds.includes(row.userId))
					)
						throw new TRPCError({
							code: "CONFLICT",
							message: "成员无效或已有领取上限",
						});
					const rows = members.map((member) => {
						if (!member) throw new Error("Invalid fixture member");
						return {
							id: `pool-limit-${nextPoolLimit++}`,
							userId: member.id,
							user: member,
							quantity: input.quantity,
							period: input.period,
							version: 1,
						};
					});
					poolClaimLimits.push(...rows);
					return { rows };
				}
				const row = poolClaimLimits.find(
					(candidate) =>
						candidate.id === input.id && candidate.version === input.version,
				);
				if (!row)
					throw new TRPCError({ code: "CONFLICT", message: "领取上限已变更" });
				row.quantity = input.quantity;
				row.period = input.period;
				row.version += 1;
				return { rows: [row] };
			}),
		deletePoolClaimLimit: trpc.procedure
			.input(customerPoolVersionedId)
			.mutation(async ({ input }) => {
				calls.push(input);
				await Bun.sleep(1200);
				if (fail || readOnly)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "模拟：配置权限已撤销",
					});
				const index = poolClaimLimits.findIndex(
					(row) => row.id === input.id && row.version === input.version,
				);
				if (index < 0)
					throw new TRPCError({ code: "CONFLICT", message: "领取上限已变更" });
				poolClaimLimits.splice(index, 1);
				return { deleted: true };
			}),
		poolSettings: trpc.procedure.query(() => poolSettings),
		poolReasons: trpc.procedure
			.input(customerPoolConfigListInput)
			.query(({ input }) => {
				const filtered = [...poolReasons]
					.filter((row) => row.name.includes(input.q))
					.sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
				return {
					rows: filtered.slice(
						(input.page - 1) * input.pageSize,
						input.page * input.pageSize,
					),
					total: filtered.length,
				};
			}),
		savePoolReason: trpc.procedure
			.input(customerPoolReasonSaveInput)
			.mutation(async ({ input }) => {
				calls.push(input);
				await Bun.sleep(1200);
				if (readOnly || fail)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "模拟：原因管理权限已撤销",
					});
				if (input.mode === "create") {
					const row = {
						id: `pool-reason-${nextPoolReason++}`,
						name: input.name,
						version: 1,
						position:
							Math.max(-1, ...poolReasons.map((row) => row.position)) + 1,
					};
					poolReasons.push(row);
					return row;
				}
				const row = poolReasons.find((row) => row.id === input.id);
				if (!row || row.version !== input.version)
					throw new TRPCError({
						code: "CONFLICT",
						message: "模拟：原因版本过期",
					});
				row.name = input.name;
				row.version++;
				return row;
			}),
		deletePoolReason: trpc.procedure
			.input(customerPoolVersionedId)
			.mutation(async ({ input }) => {
				calls.push(input);
				await Bun.sleep(1200);
				if (readOnly || fail)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "模拟：原因管理权限已撤销",
					});
				const index = poolReasons.findIndex(
					(row) => row.id === input.id && row.version === input.version,
				);
				if (index < 0)
					throw new TRPCError({
						code: "CONFLICT",
						message: "模拟：原因版本过期",
					});
				poolReasons.splice(index, 1);
				return { deleted: true };
			}),
		savePoolSettings: trpc.procedure
			.input(customerPoolSettingsSaveInput)
			.mutation(async ({ input }) => {
				calls.push(input);
				await Bun.sleep(1200);
				if (readOnly || fail)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "模拟：公海配置权限已撤销",
					});
				if (
					poolSettings
						? poolSettings.version !== input.version
						: input.version !== null
				)
					throw new TRPCError({ code: "CONFLICT", message: "模拟：版本过期" });
				poolSettings = {
					...input,
					id: "workspace",
					version: (poolSettings?.version ?? 0) + 1,
				};
				return poolSettings;
			}),
		businessTypes: trpc.procedure
			.input(customerBusinessTypeListInput)
			.query(({ input }) => {
				const filtered = types
					.filter((row) => row.name.includes(input.q))
					.sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
				return {
					rows: filtered.slice(
						(input.page - 1) * input.pageSize,
						input.page * input.pageSize,
					),
					total: filtered.length,
				};
			}),
		saveBusinessType: trpc.procedure
			.input(customerBusinessTypeSaveInput)
			.mutation(async ({ input }) => {
				calls.push(input);
				await Bun.sleep(1200);
				if (readOnly || fail)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "模拟：配置权限已撤销",
					});
				if (input.mode === "create") {
					const row = {
						id: `fixture-type-${nextType++}`,
						name: input.name,
						position: input.position,
						version: 1,
					};
					types.push(row);
					return row;
				}
				const row = types.find((type) => type.id === input.id);
				if (!row || row.version !== input.version)
					throw new TRPCError({
						code: "CONFLICT",
						message: "模拟：配置版本过期",
					});
				row.name = input.name;
				row.position = input.position;
				row.version++;
				return row;
			}),
		deleteBusinessType: trpc.procedure
			.input(customerBusinessTypeDeleteInput)
			.mutation(async ({ input }) => {
				calls.push(input);
				await Bun.sleep(1200);
				if (readOnly || fail)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "模拟：配置权限已撤销",
					});
				const index = types.findIndex(
					(type) => type.id === input.id && type.version === input.version,
				);
				if (index < 0)
					throw new TRPCError({
						code: "CONFLICT",
						message: "模拟：配置版本过期",
					});
				types.splice(index, 1);
				return { deleted: true };
			}),
		businessTypeOptions: trpc.procedure.query(() =>
			[...types]
				.sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
				.map(({ id, name }) => ({ id, name })),
		),
		stages: trpc.procedure.input(customerStageListInput).query(({ input }) => {
			const filtered = stages
				.filter((row) => row.name.includes(input.q))
				.sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
			return {
				rows: filtered.slice(
					(input.page - 1) * input.pageSize,
					input.page * input.pageSize,
				),
				total: filtered.length,
			};
		}),
		saveStage: trpc.procedure
			.input(customerStageSaveInput)
			.mutation(async ({ input }) => {
				calls.push(input);
				await Bun.sleep(1200);
				if (readOnly || fail)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "模拟：配置权限已撤销",
					});
				if (input.mode === "create") {
					const row = {
						id: `fixture-stage-${nextStage++}`,
						name: input.name,
						color: input.color,
						position: Math.max(-1, ...stages.map((item) => item.position)) + 1,
						version: 1,
					};
					stages.push(row);
					return row;
				}
				const row = stages.find((type) => type.id === input.id);
				if (!row || row.version !== input.version)
					throw new TRPCError({
						code: "CONFLICT",
						message: "模拟：配置版本过期",
					});
				row.name = input.name;
				row.color = input.color;
				row.version++;
				return row;
			}),
		deleteStage: trpc.procedure
			.input(customerStageDeleteInput)
			.mutation(async ({ input }) => {
				calls.push(input);
				await Bun.sleep(1200);
				if (readOnly || fail)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "模拟：配置权限已撤销",
					});
				const index = stages.findIndex(
					(type) => type.id === input.id && type.version === input.version,
				);
				if (index < 0)
					throw new TRPCError({
						code: "CONFLICT",
						message: "模拟：配置版本过期",
					});
				stages.splice(index, 1);
				return { deleted: true };
			}),
		stageOptions: trpc.procedure.query(() =>
			[...stages]
				.sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
				.map(({ id, name, color }) => ({ id, name, color })),
		),
		tagOptions: trpc.procedure.query(() => [
			{ id: "company-tag", name: "公司标签", scope: "COMPANY" },
			{ id: "private-tag", name: "私人标签", scope: "PRIVATE" },
		]),
		applyBulkTags: trpc.procedure
			.input(customerTagBulkInput)
			.mutation(async ({ input }) => {
				calls.push(input);
				await Bun.sleep(1200);
				if (fail)
					throw new TRPCError({
						code: "FORBIDDEN",
						message: "模拟：修改权限已撤销",
					});
				return {
					companyIds: input.companyIds,
					mode: input.mode,
					changedAssignments: input.companyIds.length,
				};
			}),
	}),
});
const build = await Bun.build({
	entrypoints: [
		new URL(
			"./customer-bulk-tags.browser.tsx",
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
const stylesheet = Bun.file(
	new URL("../../../.scratch/customer-group-ui.css", import.meta.url),
);
if (!(await stylesheet.exists())) throw new Error("Fixture stylesheet missing");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: Number(
		process.argv.find((value) => value.startsWith("--port="))?.slice(7) ?? 0,
	),
	fetch(request) {
		const url = new URL(request.url);
		if (url.pathname.startsWith("/api/trpc"))
			return fetchRequestHandler({
				endpoint: "/api/trpc",
				req: request,
				router,
				createContext: () => ({}),
			});
		if (url.pathname === "/state")
			return Response.json({
				calls,
				fail,
				types,
				stages,
				poolSettings,
				poolReasons,
				poolClaimLimits,
				poolWhitelist,
				poolRules,
				readOnly,
				database: "none",
			});
		if (url.pathname === "/tag-access" && request.method === "POST") {
			tagRead = url.searchParams.get("read") !== "0";
			readOnly = url.searchParams.get("update") === "0";
			return Response.json({ tagRead, readOnly });
		}
		if (url.pathname === "/shutdown" && request.method === "POST") {
			setTimeout(() => {
				server.stop(true);
				process.exit(0);
			}, 100);
			return Response.json({ stopped: true });
		}
		if (url.pathname === "/bundle.js")
			return new Response(bundle, {
				headers: { "content-type": "application/javascript" },
			});
		if (url.pathname === "/styles.css")
			return new Response(stylesheet, {
				headers: { "content-type": "text/css" },
			});
		if (
			url.pathname === "/" ||
			url.pathname === "/tag-editor" ||
			url.pathname === "/group-editor" ||
			url.pathname === "/settings" ||
			url.pathname === "/stages" ||
			url.pathname === "/public-pool"
		) {
			fail = url.searchParams.get("failure") === "1";
			readOnly = url.searchParams.get("readonly") === "1";
			return new Response(
				'<!doctype html><html lang="zh"><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><title>Isolated bulk tags</title><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>',
				{
					headers: { "content-type": "text/html", "cache-control": "no-store" },
				},
			);
		}
		return new Response("Not found", { status: 404 });
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none" })}\n`,
);
