import fs from "node:fs";
import { db } from "@crm/db";
import { canReadAllCustomerPool, parseGrants } from "@crm/db/access-policy";
import {
	downloadableMailMessages,
	readableMailMessages,
} from "@crm/db/mail-access";
import { AccessService } from "../src/access/access.service";

const output = "F:/AIcrm/.scratch/pangoo-reconciliation-20261026";
const url = new URL(process.env.DATABASE_URL!);
if (
	url.hostname !== "127.0.0.1" ||
	url.port !== "55440" ||
	url.pathname !== "/crm_ingcho_preview_pangoo_20261021"
)
	throw Error("Wrong read-only source");
const grants = (resource: string, actions: string[], scope = "own") =>
	actions.map((action) => ({ resource, action, scope }));
const ordinary = parseGrants([
	...grants("company", [
		"read",
		"create",
		"update",
		"assign",
		"cancel_following",
		"share",
		"merge",
		"bulk_followup",
		"download",
		"delete_document",
	]),
	...grants(
		"company",
		["duplicate_search", "create_public_group_customer"],
		"all",
	),
	...grants("contact", ["read", "create", "update", "delete", "assign"]),
	...grants("followup", ["read", "create", "update", "delete", "complete"]),
	...grants("mail", [
		"read",
		"create",
		"update",
		"delete",
		"send",
		"download",
		"intake",
		"purge",
		"export",
	]),
	...grants("user", ["read"], "all"),
	...grants("product", ["read"], "all"),
	...grants(
		"customer_pool",
		["read", "create", "update", "claim", "download", "delete_document"],
		"all",
	),
]);
const manager = parseGrants([
	...grants(
		"company",
		[
			"read",
			"create",
			"update",
			"assign",
			"reassign",
			"remove_follower",
			"release",
			"cancel_following",
			"share",
			"merge",
			"bulk_followup",
			"download",
			"delete_document",
		],
		"managed_department_tree",
	),
	...grants(
		"contact",
		["read", "create", "update", "assign"],
		"managed_department_tree",
	),
	...grants(
		"followup",
		["read", "create", "update"],
		"managed_department_tree",
	),
	...grants("mail", ["read", "download"], "managed_department_tree"),
	...grants(
		"customer_pool",
		[
			"read",
			"create",
			"update",
			"delete",
			"assign",
			"claim",
			"download",
			"delete_document",
		],
		"all",
	),
]);
try {
	await db.$transaction(
		async (tx) => {
			await tx.$executeRaw`SET TRANSACTION READ ONLY`;
			const members = await tx.member.findMany({
				where: { organizationId: "workspace" },
				include: {
					user: { select: { id: true, name: true, disabledAt: true } },
				},
			});
			const assignments = await tx.accessMember.findMany();
			const roles = await tx.accessRole.findMany();
			const policy = await tx.accessPolicy.findUnique({
				where: { id: "workspace" },
			});
			const teams = await tx.accessTeam.findMany();
			const byName = new Map(members.map((m) => [m.user.name, m.userId]));
			const targetTeams = [
				{ id: "k-root", name: "我的企业", parentId: null },
				{ id: "k-probiotics", name: "Probiotics", parentId: "k-root" },
				{ id: "k-yuejin", name: "跃进", parentId: "k-probiotics" },
			];
			const candidateRoles = [
				...roles,
				{ id: "k-ordinary", name: "普通用户", grants: ordinary },
				{ id: "k-manager", name: "部门管理员", grants: manager },
			];
			const candidateMembers = assignments.map((m) => {
				const name = members.find((x) => x.userId === m.userId)?.user.name;
				const team = ["Anna", "Jack"].includes(name ?? "")
					? "k-yuejin"
					: ["Bryan", "Cindy", "Ming", "老板"].includes(name ?? "")
						? "k-probiotics"
						: null;
				return {
					...m,
					teamIds: team ? [team] : m.teamIds,
					managedTeamIds:
						name === "Anna"
							? ["k-yuejin"]
							: name === "Cindy"
								? ["k-probiotics"]
								: m.managedTeamIds,
					roleIds: ["Anna", "Cindy"].includes(name ?? "")
						? ["k-ordinary", "k-manager"]
						: ["Jack", "Bryan"].includes(name ?? "")
							? ["k-ordinary"]
							: m.roleIds,
				};
			});
			const view = (phase: string) => {
				if (phase === "before") return tx;
				return new Proxy(tx, {
					get(target, key) {
						if (key === "accessPolicy")
							return {
								findUnique: async () => ({
									...policy,
									enabled: phase.startsWith("enabled"),
								}),
							};
						if (key === "accessRole")
							return {
								findMany: async (a?: { where?: { id?: { in?: string[] } } }) =>
									candidateRoles.filter(
										(r) => !a?.where?.id?.in || a.where.id.in.includes(r.id),
									),
							};
						if (key === "accessTeam")
							return { findMany: async () => targetTeams };
						const scopedMembers =
							phase === "enabledBossRoot"
								? candidateMembers.map((m) =>
										m.userId === byName.get("老板")
											? { ...m, teamIds: ["k-root"] }
											: m,
									)
								: candidateMembers;
						if (key === "accessMember")
							return {
								findUnique: async (a: { where: { userId: string } }) =>
									scopedMembers.find((m) => m.userId === a.where.userId),
								findMany: async (a?: {
									where?: {
										teamIds?: { hasSome: string[] };
										managedTeamIds?: { hasSome: string[] };
									};
								}) =>
									scopedMembers.filter(
										(m) =>
											(!a?.where?.teamIds?.hasSome ||
												m.teamIds.some((t) =>
													a.where?.teamIds?.hasSome.includes(t),
												)) &&
											(!a?.where?.managedTeamIds?.hasSome ||
												m.managedTeamIds.some((t) =>
													a.where?.managedTeamIds?.hasSome.includes(t),
												)),
									),
							};
						return Reflect.get(target, key);
					},
				});
			};
			const rows = [];
			for (const member of members) {
				if (member.user.disabledAt) {
					rows.push({ name: member.user.name, disabled: true });
					continue;
				}
				const phases: Record<
					string,
					{
						roles: string[];
						privateCustomers: number;
						jackCustomers: number;
						publicCustomers: number;
						mailMessages: number;
						mailThreads: number;
						distributedTotal: number;
						distributedVisible: number;
						distributedDownloadable: number;
						downloadGrant: boolean;
						subordinateOwners: string[];
					}
				> = {};
				for (const phase of [
					"before",
					"configured",
					"enabled",
					"enabledBossRoot",
				]) {
					const service = new AccessService(view(phase) as any);
					const eff = await service.effective(member.userId);
					const company = await service.scope(member.userId, "company", "read");
					const base = { AND: [company, { recycleEntry: null }] };
					const ctx = await service.requestContext(
						member.userId,
						"google.list",
						false,
					);
					const mail =
						ctx?.scopes?.EmailMessage ?? readableMailMessages(member.userId);
					const distributed = await tx.mailDistribution.findMany({
						where: { recipientId: member.userId },
						select: { messageId: true },
					});
					const ids = distributed.map((d) => d.messageId);
					const attachmentScope = downloadableMailMessages(member.userId, []);
					phases[phase] = {
						roles: eff.roles.map((r) => r.name),
						privateCustomers: await tx.company.count({ where: base }),
						jackCustomers: await tx.company.count({
							where: { AND: [base, { ownerId: byName.get("Jack") }] },
						}),
						publicCustomers: canReadAllCustomerPool(eff)
							? await tx.company.count({
									where: { poolState: "PUBLIC", recycleEntry: null },
								})
							: 0,
						mailMessages: await tx.emailMessage.count({ where: mail }),
						mailThreads: await tx.emailThread.count({
							where: { messages: { some: mail } },
						}),
						distributedTotal: ids.length,
						distributedVisible: await tx.emailMessage.count({
							where: { AND: [mail, { id: { in: ids } }] },
						}),
						distributedDownloadable: await tx.emailMessage.count({
							where: { AND: [{ id: { in: ids } }, attachmentScope] },
						}),
						downloadGrant: eff.grants.some(
							(g) => g.resource === "mail" && g.action === "download",
						),
						subordinateOwners: (
							await service.subordinateMailOwners(member.userId, "read")
						).map((u) => u.name),
					};
				}
				rows.push({ name: member.user.name, systemRole: member.role, phases });
			}
			const anna = rows.find((r) => r.name === "Anna")!;
			const bryan = rows.find((r) => r.name === "Bryan")!;
			if (
				anna.phases!.enabled!.jackCustomers !== 1479 ||
				bryan.phases!.enabled!.jackCustomers !== 0
			)
				throw Error("Customer boundary failed");
			for (const n of ["Anna", "Jack", "Bryan"]) {
				const row = rows.find((r) => r.name === n)!;
				const a = row.phases!.enabled!;
				if (
					a.distributedTotal !== a.distributedVisible ||
					a.distributedTotal !== a.distributedDownloadable ||
					!a.downloadGrant
				)
					throw Error("Distribution access lost");
			}
			const readOnly = await tx.$queryRawUnsafe("SHOW transaction_read_only");
			const result = {
				readOnly,
				at: new Date().toISOString(),
				method:
					"RepeatableRead READ ONLY transaction with in-memory role/team overlays; no database mutations",
				baseline: { policy, roles, assignments, teams },
				proposal: {
					teams: targetTeams,
					roles: candidateRoles.filter((r) => r.id.startsWith("k-")),
					assignments: candidateMembers,
				},
				rows,
			};
			fs.writeFileSync(
				`${output}/task-k-real-preview-20261027.json`,
				JSON.stringify(result, null, 2),
			);
			console.log(JSON.stringify(rows));
		},
		{ isolationLevel: "RepeatableRead", timeout: 180000, maxWait: 10000 },
	);
} finally {
	await db.$disconnect();
}
