import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { db } from "@crm/db";

const dir = path.resolve(".scratch/okki-deals-import-20261110");
const dryRun = process.argv.includes("--dry-run");

type OrderProduct = {
	id: number;
	sku_code?: string;
	product_no?: string;
	product_name?: string;
	product_model?: string;
	unit?: string;
	count?: number;
	unit_price?: number;
	amount?: number;
	currency?: string;
	description?: string;
};

type Order = {
	order_id: number;
	order_no: string;
	name: string;
	company_id: number;
	create_user: number;
	status: number;
	create_time: string;
	update_time: string;
	account_date?: string;
	amount: number;
	currency: string;
	remark?: string;
	delete_flag?: number;
	company?: { serial_id?: string | number | null } | null;
	products: OrderProduct[];
};

function hash24(value: string): string {
	return crypto.createHash("sha256").update(value).digest("hex").slice(0, 24);
}

function readPages(): Order[] {
	const files = fs
		.readdirSync(dir)
		.filter((f) => /^orders-p\d+\.json$/.test(f))
		.sort(
			(a, b) => Number(a.replace(/\D/g, "")) - Number(b.replace(/\D/g, "")),
		);
	const orders: Order[] = [];
	for (const file of files) {
		const page = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
		orders.push(...(page.list as Order[]));
	}
	return orders;
}

const STAGE: Record<number, string> = {
	2820888757: "NEW_INQUIRY",
	7335436190: "PROFORMA_INVOICE",
	21975785078: "PROFORMA_INVOICE",
	2820888760: "WON",
	2820888758: "WON",
	2820888764: "WON",
	2820888765: "WON",
	2820888766: "WON",
	21974093003: "WON",
	21974103035: "WON",
	21974461225: "WON",
	2820888768: "WON",
	2820888771: "WON",
	2820888759: "LOST",
};

const ORDER_STATUS: Record<number, string> = {
	2820888757: "DRAFT",
	7335436190: "CONFIRMED",
	21975785078: "CONFIRMED",
	2820888760: "CONFIRMED",
	2820888758: "IN_PRODUCTION",
	2820888764: "IN_PRODUCTION",
	2820888765: "IN_PRODUCTION",
	2820888766: "READY_TO_SHIP",
	21974093003: "SHIPPED",
	21974103035: "SHIPPED",
	21974461225: "SHIPPED",
	2820888768: "SHIPPED",
	2820888771: "COMPLETED",
	2820888759: "CANCELLED",
};

function localDate(value: string | undefined | null): Date | null {
	if (!value) return null;
	const parsed = new Date(value.replace(" ", "T"));
	return Number.isNaN(parsed.getTime()) ? null : parsed;
}

async function main() {
	const orders = readPages();
	const companies = JSON.parse(
		fs.readFileSync(path.join(dir, "companies-needed.json"), "utf8"),
	) as Array<[number, string, string, string, string]>;
	const dicts = JSON.parse(
		fs.readFileSync(path.join(dir, "okki-dicts.json"), "utf8"),
	) as { users: Array<[string, string, string, string]> };

	const companyByOkkiId = new Map<number, string>();
	for (const [companyId, serialId] of companies) {
		companyByOkkiId.set(
			companyId,
			`okki_full_company_${hash24(String(serialId))}`,
		);
	}
	for (const order of orders) {
		const serialId = order.company?.serial_id;
		if (companyByOkkiId.has(order.company_id) || serialId == null) continue;
		if (String(serialId).trim() === "") continue;
		companyByOkkiId.set(
			order.company_id,
			`okki_full_company_${hash24(String(serialId))}`,
		);
	}

	const users = await db.user.findMany({
		select: { id: true, email: true, name: true },
	});
	const userByEmail = new Map(
		users.map((u) => [u.email.toLowerCase(), u.id] as const),
	);
	const userByName = new Map(
		users.map((u) => [u.name.trim().toLowerCase(), u.id] as const),
	);
	const boss = userByEmail.get("info@pangoogroup.com") ?? users[0]?.id ?? null;
	if (!boss) throw new Error("no CRM user found");

	const ownerByOkkiUser = new Map<number, string>();
	for (const [userId, email, nickname] of dicts.users) {
		const byEmail = userByEmail.get((email ?? "").toLowerCase());
		const byName = userByName.get((nickname ?? "").trim().toLowerCase());
		const resolved = byEmail ?? byName;
		if (resolved) ownerByOkkiUser.set(Number(userId), resolved);
	}

	const existingCompanies = new Set(
		(
			await db.company.findMany({
				where: { id: { in: [...companyByOkkiId.values()] } },
				select: { id: true },
			})
		).map((c) => c.id),
	);

	let planned = 0;
	let skippedNoCompany = 0;
	let skippedExisting = 0;
	let imported = 0;
	const failures: Array<{ order: string; error: string }> = [];

	for (const order of orders) {
		const companyId = companyByOkkiId.get(order.company_id);
		if (!companyId || !existingCompanies.has(companyId)) {
			skippedNoCompany += 1;
			continue;
		}
		planned += 1;
		if (dryRun) continue;

		const dealId = `okki_deal_${hash24(String(order.order_id))}`;
		const orderId = `okki_order_${hash24(String(order.order_id))}`;
		const ownerId = ownerByOkkiUser.get(order.create_user) ?? boss;
		const stage = (STAGE[order.status] ?? "NEW_INQUIRY") as never;
		const status = (ORDER_STATUS[order.status] ?? "DRAFT") as never;
		const receivedAt = localDate(order.create_time) ?? new Date();
		const updatedAt = localDate(order.update_time) ?? receivedAt;
		const closedAt =
			stage === "WON" || stage === "LOST"
				? (localDate(order.account_date) ?? updatedAt)
				: null;
		const products = order.products ?? [];
		const summary = products
			.map((p) => p.product_name || p.product_no || p.sku_code || "")
			.filter(Boolean)
			.join(", ")
			.slice(0, 300);

		try {
			const exists = await db.deal.findUnique({
				where: { id: dealId },
				select: { id: true },
			});
			if (exists) {
				skippedExisting += 1;
				continue;
			}

			await db.$transaction(async (tx) => {
				const taken = await tx.deal.findUnique({
					where: { inquiryNo: order.order_no },
					select: { id: true },
				});
				await tx.deal.create({
					data: {
						id: dealId,
						name: (order.name || `SC${order.order_no}`).trim().slice(0, 200),
						companyId,
						ownerId,
						stage,
						amount: order.amount == null ? null : String(order.amount),
						currency: order.currency || "USD",
						inquiryNo: taken
							? `${order.order_no}-${order.order_id}`
							: order.order_no,
						inquiryReceivedAt: receivedAt,
						productSummary: summary || null,
						closedAt,
						lastActivityAt: updatedAt,
						createdAt: receivedAt,
						updatedAt,
					},
				});
				const orderNumberTaken = await tx.salesOrder.findUnique({
					where: { orderNumber: order.order_no },
					select: { id: true },
				});
				await tx.salesOrder.create({
					data: {
						id: orderId,
						orderNumber: orderNumberTaken
							? `${order.order_no}-${order.order_id}`
							: order.order_no,
						companyId,
						dealId,
						status,
						currency: order.currency || "USD",
						totalAmount: String(order.amount ?? 0),
						notes: order.remark?.trim() ? order.remark.trim() : null,
						createdAt: receivedAt,
						updatedAt,
					},
				});
				if (products.length > 0) {
					await tx.salesOrderItem.createMany({
						data: products.map((p, index) => ({
							id: `okki_item_${hash24(`${order.order_id}:${index}:${p.id ?? "x"}`)}`,
							orderId,
							sku: p.product_no || p.sku_code || null,
							description:
								[p.product_name, p.product_model]
									.filter(Boolean)
									.join(" / ")
									.slice(0, 500) || "Imported item",
							quantity: String(p.count ?? 0),
							unitPrice: String(p.unit_price ?? 0),
							totalPrice: String(p.amount ?? 0),
							createdAt: receivedAt,
						})),
					});
				}
			});
			imported += 1;
		} catch (error) {
			failures.push({
				order: order.order_no,
				error:
					error instanceof Error ? error.message.slice(0, 1600) : "unknown",
			});
		}
	}

	console.log(
		JSON.stringify(
			{
				orders: orders.length,
				planned,
				imported,
				skippedNoCompany,
				skippedExisting,
				failures: failures.length,
				sample: failures.slice(0, 5),
			},
			null,
			2,
		),
	);
	await db.$disconnect();
}

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
