import fs from "node:fs";
import { db } from "@crm/db";
import {
	downloadableMailMessages,
	readableMailMessages,
} from "@crm/db/mail-access";
import { AccessService } from "../src/access/access.service";

const u = new URL(process.env.DATABASE_URL!);
if (u.port !== "55440" || u.pathname !== "/crm_ingcho_preview_pangoo_20261021")
	throw Error("Wrong source");
try {
	const owner = "52b38094-089e-453e-852e-997a95b412f2";
	const preview = await new AccessService(db).preview(owner);
	const result = await db.$transaction(
		async (tx) => {
			await tx.$executeRaw`SET TRANSACTION READ ONLY`;
			const members = await tx.member.findMany({
				where: { organizationId: "workspace" },
				include: { user: { select: { name: true, disabledAt: true } } },
			});
			const policy = await tx.accessPolicy.findUnique({
				where: { id: "workspace" },
			});
			if (!policy?.enabled) throw Error("Policy must be enabled");
			const jack = members.find((m) => m.user.name === "Jack")!.userId;
			const boss = members.find((m) => m.user.name === "老板")!.userId;
			const rows = [];
			for (const m of members) {
				if (m.user.disabledAt) {
					rows.push({ name: m.user.name, disabled: true });
					continue;
				}
				const phases: Record<
					string,
					{
						privateCustomers: number;
						jackCustomers: number;
						messages: number;
						distributedTotal: number;
						distributedReadable: number;
						distributedDownloadable: number;
						subordinates: string[];
						bossIsSubordinate: boolean;
					}
				> = {};
				for (const [key, database] of [
					["current", tx],
					["enabled", tx],
				] as const) {
					const access = new AccessService(database as any);
					const scope = await access.scope(m.userId, "company");
					const ctx = await access.requestContext(
						m.userId,
						"google.list",
						false,
					);
					const mail =
						ctx?.scopes?.EmailMessage ?? readableMailMessages(m.userId);
					const distributed = await tx.mailDistribution.findMany({
						where: { recipientId: m.userId },
						select: { messageId: true },
					});
					const ids = distributed.map((d) => d.messageId);
					const subs = await access.subordinateMailOwners(m.userId, "read");
					phases[key] = {
						privateCustomers: await tx.company.count({
							where: { AND: [scope, { recycleEntry: null }] },
						}),
						jackCustomers: await tx.company.count({
							where: {
								AND: [scope, { ownerId: jack, recycleEntry: null }],
							},
						}),
						messages: await tx.emailMessage.count({ where: mail }),
						distributedTotal: ids.length,
						distributedReadable: await tx.emailMessage.count({
							where: { AND: [mail, { id: { in: ids } }] },
						}),
						distributedDownloadable: await tx.emailMessage.count({
							where: {
								AND: [
									downloadableMailMessages(m.userId, []),
									{ id: { in: ids } },
								],
							},
						}),
						subordinates: subs.map((s) => s.name),
						bossIsSubordinate: subs.some((s) => s.id === boss),
					};
				}
				rows.push({ name: m.user.name, phases });
			}
			const anna = rows.find((r) => r.name === "Anna")!,
				bryan = rows.find((r) => r.name === "Bryan")!,
				cindy = rows.find((r) => r.name === "Cindy")!;
			if (
				anna.phases!.enabled!.jackCustomers !== 1479 ||
				bryan.phases!.enabled!.jackCustomers !== 0 ||
				cindy.phases!.enabled!.bossIsSubordinate
			)
				throw Error("Boundary failed");
			for (const n of ["Anna", "Jack", "Bryan"]) {
				const a = rows.find((r) => r.name === n)!.phases!.enabled!;
				if (
					a.distributedTotal !== a.distributedReadable ||
					a.distributedTotal !== a.distributedDownloadable
				)
					throw Error("Mail lost");
			}
			const cindyId = members.find((m) => m.user.name === "Cindy")!.userId;
			const service = new AccessService(tx as any);
			let denied = false;
			try {
				await service.assertSubordinateMailbox(cindyId, boss, "read");
			} catch (e) {
				if ((e as { getStatus?: () => number }).getStatus?.() === 403)
					denied = true;
				else throw e;
			}
			if (!denied) throw Error("Cindy boss mailbox not denied");
			const audit = await tx.accessAudit.findMany({
				where: { action: "policy.enable" },
				orderBy: { createdAt: "desc" },
				take: 1,
			});
			return {
				cindyBossMailboxDenied: denied,
				audit,
				at: new Date().toISOString(),
				policy,
				rows,
				readOnly: await tx.$queryRawUnsafe("SHOW transaction_read_only"),
			};
		},
		{ isolationLevel: "RepeatableRead", timeout: 120000 },
	);
	fs.writeFileSync(
		"F:/AIcrm/.scratch/pangoo-reconciliation-20261026/task-k-enabled-verification-20261027.json",
		JSON.stringify({ preview, ...result }, null, 2),
	);
	console.log(JSON.stringify({ policy: result.policy, rows: result.rows }));
} finally {
	await db.$disconnect();
}
