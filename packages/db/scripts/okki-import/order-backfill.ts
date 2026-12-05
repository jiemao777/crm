import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";

const source = fileURLToPath(
	new URL("../../../../.scratch/okki-deals-import-20261110/", import.meta.url),
);
const previewDatabase = "crm_pangoo_fumeng_20261121";
const productionDatabase = "crm_pangoo_dealb_20261110";
const { values } = parseArgs({
	options: {
		target: { type: "string" },
		report: { type: "string" },
		apply: { type: "boolean" },
		approval: { type: "string" },
		"reviewed-links": { type: "string" },
	},
});

type OkkiOrder = {
	order_id: number;
	order_no: string;
	name: string;
	account_date?: string | null;
	currency?: string;
	amount?: number | null;
	users?: { user_id: string | number; rate?: number }[];
	handler?: (string | number)[];
};
type Plan = {
	id: string;
	orderNumber: string;
	orderDate: string | null;
	performanceOwnerId: string | null;
	merchandiserId: string | null;
	fumengContractId: string | null;
};
type ReviewedLink = { orderId: string; contractId: string };

class BackfillError extends Error {}

const digest = (value: string) =>
	createHash("sha256").update(value).digest("hex");
const hash24 = (value: string) => digest(value).slice(0, 24);
const key = (value: unknown) =>
	String(value ?? "")
		.normalize("NFKC")
		.trim()
		.toUpperCase();

function reviewedLinks(path: string | undefined) {
	const reviewed = new Map<string, string>();
	if (!path) return reviewed;
	const entries: unknown = JSON.parse(readFileSync(path, "utf8"));
	if (!Array.isArray(entries)) throw new BackfillError("复核关联应为数组");
	for (const entry of entries as ReviewedLink[]) {
		if (
			!entry ||
			!/^okki_order_[a-f0-9]{24}$/.test(entry.orderId) ||
			typeof entry.contractId !== "string" ||
			!entry.contractId.startsWith("fumeng-sales-order-") ||
			reviewed.has(entry.orderId)
		)
			throw new BackfillError("复核关联格式不符或存在重复订单");
		reviewed.set(entry.orderId, entry.contractId);
	}
	return reviewed;
}

function rows(value: unknown, depth = 0): OkkiOrder[] | null {
	if (Array.isArray(value)) return value as OkkiOrder[];
	if (value && typeof value === "object" && depth < 4)
		for (const child of Object.values(value)) {
			const found = rows(child, depth + 1);
			if (found) return found;
		}
	return null;
}

function okkiOrders() {
	const orders: OkkiOrder[] = [];
	for (let page = 1; page <= 17; page++) {
		const found = rows(
			JSON.parse(readFileSync(join(source, `orders-p${page}.json`), "utf8")),
		);
		if (!found) throw new BackfillError(`OKKI 订单第 ${page} 页格式不符`);
		orders.push(...found);
	}
	if (orders.length !== 839) throw new BackfillError("OKKI 订单总数不是 839");
	return orders;
}

async function run() {
	const destination = new URL(process.env.DATABASE_URL ?? "");
	const production = values.target === productionDatabase;
	const targetDatabase = production ? productionDatabase : previewDatabase;
	if (
		values.target !== targetDatabase ||
		destination.hostname !== "127.0.0.1" ||
		destination.port !== (production ? "55440" : "55442") ||
		destination.pathname !== `/${targetDatabase}` ||
		!values.report ||
		(production && values.apply && !values.approval)
	)
		throw new BackfillError(
			"回填要求明确的本机库、报告路径，正式写入还需 3312 审批报告",
		);
	if (existsSync(values.report))
		throw new BackfillError("报告已存在，请选择新路径");
	if (!values.apply)
		destination.searchParams.set(
			"options",
			"-c default_transaction_read_only=on",
		);
	const approval = values.approval
		? (JSON.parse(readFileSync(values.approval, "utf8")) as {
				planSha256: string;
				counts: Record<string, number>;
			})
		: null;
	const dicts = JSON.parse(
		readFileSync(join(source, "okki-dicts.json"), "utf8"),
	) as { users: [string, string, string, string][] };
	const orders = okkiOrders();
	const reviewed = reviewedLinks(values["reviewed-links"]);
	const db = new PrismaClient({
		adapter: new PrismaPg({ connectionString: destination.href }),
	});
	try {
		const [identity] = await db.$queryRaw<
			{ database: string; readonly: string }[]
		>`SELECT current_database() AS database, current_setting('transaction_read_only') AS readonly`;
		if (
			identity?.database !== targetDatabase ||
			identity.readonly !== (values.apply ? "off" : "on")
		)
			throw new BackfillError("回填目标身份或只读状态不符");
		const users = await db.user.findMany({
			select: { id: true, email: true, name: true },
		});
		const byEmail = new Map(users.map((u) => [u.email.toLowerCase(), u.id]));
		const byName = new Map(
			users.map((u) => [u.name.trim().toLowerCase(), u.id]),
		);
		const okkiUser = new Map<string, string>();
		for (const [userId, email, nickname] of dicts.users) {
			const resolved =
				byEmail.get((email ?? "").toLowerCase()) ??
				byName.get((nickname ?? "").trim().toLowerCase());
			if (resolved) okkiUser.set(String(userId), resolved);
		}
		const current = new Map(
			(
				await db.salesOrder.findMany({
					where: { legacySource: null },
					select: {
						id: true,
						orderNumber: true,
						orderName: true,
						currency: true,
						totalAmount: true,
						orderDate: true,
						performanceOwnerId: true,
						merchandiserId: true,
						fumengContractId: true,
					},
				})
			).map((row) => [row.id, row]),
		);
		const history = await db.salesOrder.findMany({
			where: { legacySource: "FUMENG" },
			select: {
				id: true,
				legacyNumber: true,
				currency: true,
				totalAmount: true,
				fumengCurrentOrder: { select: { id: true } },
			},
		});
		const historyByNumber = new Map<string, typeof history>();
		for (const row of history) {
			const number = key(row.legacyNumber);
			if (!number) continue;
			historyByNumber.set(number, [
				...(historyByNumber.get(number) ?? []),
				row,
			]);
		}
		const plans: Plan[] = [];
		const unmapped = new Map<string, number>();
		const links = { matched: 0, nameOnly: 0, ambiguous: 0, noName: 0 };
		const claimed = new Map<string, number>();
		const pending: { plan: Plan; candidate: string | null }[] = [];
		for (const order of orders) {
			const id = `okki_order_${hash24(String(order.order_id))}`;
			const row = current.get(id);
			if (!row) throw new BackfillError("OKKI 订单在目标库缺失");
			if (
				row.orderNumber !== String(order.order_no) &&
				!row.orderNumber.startsWith(`${order.order_no}-`)
			)
				throw new BackfillError("OKKI 订单号与目标库不符");
			const day =
				/^\d{4}-\d{2}-\d{2}/.exec(order.account_date ?? "")?.[0] ?? null;
			const primary = [...(order.users ?? [])].sort(
				(a, b) => (b.rate ?? 0) - (a.rate ?? 0),
			)[0];
			const owner = primary ? okkiUser.get(String(primary.user_id)) : undefined;
			if (primary && !owner)
				unmapped.set(
					String(primary.user_id),
					(unmapped.get(String(primary.user_id)) ?? 0) + 1,
				);
			const handler = order.handler?.[0];
			const merchandiser =
				handler == null ? undefined : okkiUser.get(String(handler));
			if (handler != null && !merchandiser)
				unmapped.set(String(handler), (unmapped.get(String(handler)) ?? 0) + 1);
			let candidate: string | null = null;
			const number = key(row.orderName);
			if (!number) links.noName++;
			else {
				const same = (historyByNumber.get(number) ?? []).filter(
					(h) =>
						h.currency === row.currency &&
						h.totalAmount.equals(row.totalAmount),
				);
				const [only] = same;
				if (only && same.length === 1) {
					candidate = only.id;
					claimed.set(candidate, (claimed.get(candidate) ?? 0) + 1);
				} else if (same.length > 1) links.ambiguous++;
				else if (historyByNumber.has(number)) links.nameOnly++;
			}
			pending.push({
				plan: {
					id,
					orderNumber: row.orderNumber,
					orderDate: row.orderDate ? null : day,
					performanceOwnerId: row.performanceOwnerId ? null : (owner ?? null),
					merchandiserId: row.merchandiserId ? null : (merchandiser ?? null),
					fumengContractId: null,
				},
				candidate,
			});
		}
		const linkedElsewhere = new Set(
			history.filter((h) => h.fumengCurrentOrder).map((h) => h.id),
		);
		const needsReview: ReviewedLink[] = [];
		for (const { plan, candidate } of pending) {
			const row = current.get(plan.id);
			const approved = reviewed.get(plan.id);
			if (approved) reviewed.delete(plan.id);
			const eligible =
				candidate !== null &&
				claimed.get(candidate) === 1 &&
				!linkedElsewhere.has(candidate);
			if (
				approved &&
				row?.fumengContractId !== approved &&
				(!eligible || candidate !== approved || row?.fumengContractId)
			)
				throw new BackfillError(`复核关联与订单 ${plan.orderNumber} 不符`);
			if (
				candidate &&
				eligible &&
				!row?.fumengContractId &&
				approved === candidate
			) {
				plan.fumengContractId = candidate;
				links.matched++;
			} else if (eligible && !row?.fumengContractId)
				needsReview.push({ orderId: plan.id, contractId: candidate });
			else if (candidate && claimed.get(candidate) !== 1) links.ambiguous++;
			if (
				plan.orderDate ||
				plan.performanceOwnerId ||
				plan.merchandiserId ||
				plan.fumengContractId
			)
				plans.push(plan);
		}
		if (reviewed.size) throw new BackfillError("复核清单含未知订单");
		const counts = {
			okkiOrders: orders.length,
			ordersToUpdate: plans.length,
			orderDate: plans.filter((p) => p.orderDate).length,
			performanceOwner: plans.filter((p) => p.performanceOwnerId).length,
			merchandiser: plans.filter((p) => p.merchandiserId).length,
			fumengLink: links.matched,
			fumengNeedsReview: needsReview.length,
			fumengNameOnly: links.nameOnly,
			fumengAmbiguous: links.ambiguous,
			noOrderName: links.noName,
		};
		const planSha256 = digest(JSON.stringify(plans));
		if (
			approval &&
			(approval.planSha256 !== planSha256 ||
				JSON.stringify(approval.counts) !== JSON.stringify(counts))
		)
			throw new BackfillError("正式回填计划与 3312 审批报告不一致");
		let written = 0;
		if (values.apply && plans.length)
			await db.$transaction(
				async (tx) => {
					for (const plan of plans) {
						written += await tx.$executeRaw`
							UPDATE "salesOrder" SET
								"orderDate" = COALESCE("orderDate", ${plan.orderDate ? new Date(`${plan.orderDate}T00:00:00.000Z`) : null}),
								"performanceOwnerId" = COALESCE("performanceOwnerId", ${plan.performanceOwnerId}),
								"merchandiserId" = COALESCE("merchandiserId", ${plan.merchandiserId}),
								"fumengContractId" = COALESCE("fumengContractId", ${plan.fumengContractId})
							WHERE id = ${plan.id} AND "legacySource" IS NULL
								AND (NOT ${Boolean(plan.orderDate)} OR "orderDate" IS NULL)
								AND (NOT ${Boolean(plan.performanceOwnerId)} OR "performanceOwnerId" IS NULL)
								AND (NOT ${Boolean(plan.merchandiserId)} OR "merchandiserId" IS NULL)
								AND (NOT ${Boolean(plan.fumengContractId)} OR "fumengContractId" IS NULL)`;
					}
					if (written !== plans.length)
						throw new BackfillError("实际更新行数与计划不符");
				},
				{ isolationLevel: "Serializable", timeout: 120_000 },
			);
		const report = {
			target: targetDatabase,
			mode: values.apply ? "apply" : "dry-run",
			counts,
			written,
			planSha256,
			unmappedOkkiUsers: Object.fromEntries(unmapped),
			needsReview,
			plans,
		};
		await writeFile(values.report, `${JSON.stringify(report, null, 2)}\n`, {
			flag: "wx",
		});
		console.log(
			JSON.stringify({
				mode: report.mode,
				counts,
				written,
				unmappedOkkiUsers: report.unmappedOkkiUsers,
			}),
		);
	} finally {
		await db.$disconnect();
	}
}

run().catch((error: unknown) => {
	console.error(
		error instanceof BackfillError ? error.message : "OKKI 订单回填失败",
	);
	if (!(error instanceof BackfillError) && error instanceof Error)
		console.error(
			error.message.replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted]"),
		);
	process.exitCode = 1;
});
