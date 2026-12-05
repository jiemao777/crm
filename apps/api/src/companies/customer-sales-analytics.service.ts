import { type Db, Prisma } from "@crm/db";
import { Injectable, NotFoundException } from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	customerProductTrendsInput,
	customerSalesAnalyticsInput,
} from "./customer-sales-analytics.contracts";

type Totals = { currency: string; amount: string; orderCount: string };
type Trend = Totals & { period: string };
type Product = {
	sku: string | null;
	description: string;
	currency: string;
	quantity: string;
	amount: string;
	totalRows: string;
};

@Injectable()
export class CustomerSalesAnalyticsService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async productTrends(
		userId: string,
		raw: z.infer<typeof customerProductTrendsInput>,
	) {
		const input = customerProductTrendsInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx as Db, userId);
				const access = new AccessService(tx as Db);
				await access.assert(userId, "company", "read");
				const scope = await access.scope(userId, "company", "read");
				const company = await tx.company.findFirst({
					where: { id: input.companyId, poolState: "PRIVATE", AND: [scope] },
					select: { id: true },
				});
				if (!company) throw new NotFoundException("客户不存在或没有读取权限");
				const choices = input.products.map(
					(product) =>
						Prisma.sql`(i.sku IS NOT DISTINCT FROM ${product.sku}::text AND i.description = ${product.description} AND s.currency = ${product.currency})`,
				);
				const where = Prisma.sql`s."companyId" = ${company.id} AND s."legacySource" IS NULL AND c."poolState" = 'PRIVATE' AND s."createdAt" >= (${input.from}::timestamptz AT TIME ZONE 'UTC') AND s."createdAt" < (${input.until}::timestamptz AT TIME ZONE 'UTC') AND s."status"::text IN (${Prisma.join(input.statuses)}) AND (${Prisma.join(choices, " OR ")})`;
				const localTime = Prisma.sql`s."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${input.timezone}`;
				const unit = {
					WEEK: "week",
					MONTH: "month",
					QUARTER: "quarter",
					YEAR: "year",
				}[input.period];
				const shift = (input.weekStartsOn + 6) % 7;
				const bucket =
					input.period === "WEEK"
						? Prisma.sql`date_trunc('week', (${localTime}) - make_interval(days => ${shift}::int)) + make_interval(days => ${shift}::int)`
						: Prisma.sql`date_trunc(${unit}::text, ${localTime})`;
				const rows = await tx.$queryRaw<
					{
						period: string;
						sku: string | null;
						description: string;
						currency: string;
						quantity: string;
						amount: string;
						orderCount: string;
					}[]
				>(
					Prisma.sql`SELECT to_char(${bucket}, 'YYYY-MM-DD') AS period, i.sku, i.description, s.currency, SUM(i.quantity)::text AS quantity, SUM(i."totalPrice")::text AS amount, COUNT(DISTINCT s.id)::text AS "orderCount" FROM "salesOrderItem" i JOIN "salesOrder" s ON s.id = i."orderId" JOIN company c ON c.id = s."companyId" WHERE ${where} GROUP BY period, i.sku, i.description, s.currency ORDER BY period, s.currency, i.sku NULLS FIRST, i.description`,
				);
				const totals = await tx.$queryRaw<
					{
						currency: string;
						quantity: string;
						amount: string;
						orderCount: string;
					}[]
				>(
					Prisma.sql`SELECT s.currency, SUM(i.quantity)::text AS quantity, SUM(i."totalPrice")::text AS amount, COUNT(DISTINCT s.id)::text AS "orderCount" FROM "salesOrderItem" i JOIN "salesOrder" s ON s.id = i."orderId" JOIN company c ON c.id = s."companyId" WHERE ${where} GROUP BY s.currency ORDER BY s.currency`,
				);
				return {
					from: input.from,
					until: input.until,
					timezone: input.timezone,
					period: input.period,
					weekStartsOn: input.weekStartsOn,
					statuses: input.statuses,
					rows,
					totals,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	async sales(
		userId: string,
		raw: z.infer<typeof customerSalesAnalyticsInput>,
	) {
		const input = customerSalesAnalyticsInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx as Db, userId);
				const access = new AccessService(tx as Db);
				await access.assert(userId, "company", "read");
				const scope = await access.scope(userId, "company", "read");
				const company = await tx.company.findFirst({
					where: { id: input.companyId, poolState: "PRIVATE", AND: [scope] },
					select: { id: true },
				});
				if (!company) throw new NotFoundException("客户不存在或没有读取权限");
				const where = Prisma.sql`s."companyId" = ${company.id} AND s."legacySource" IS NULL AND c."poolState" = 'PRIVATE' AND s."createdAt" >= (${input.from}::timestamptz AT TIME ZONE 'UTC') AND s."createdAt" < (${input.until}::timestamptz AT TIME ZONE 'UTC') AND s."status"::text IN (${Prisma.join(input.statuses)})`;
				const localTime = Prisma.sql`s."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${input.timezone}`;
				const unit = {
					WEEK: "week",
					MONTH: "month",
					QUARTER: "quarter",
					YEAR: "year",
				}[input.period];
				const shift = (input.weekStartsOn + 6) % 7;
				const bucket =
					input.period === "WEEK"
						? Prisma.sql`date_trunc('week', (${localTime}) - make_interval(days => ${shift}::int)) + make_interval(days => ${shift}::int)`
						: Prisma.sql`date_trunc(${unit}::text, ${localTime})`;
				const [totals, trend, products] = await Promise.all([
					tx.$queryRaw<(Totals & { averageAmount: string })[]>(
						Prisma.sql`SELECT s.currency, SUM(s."totalAmount")::text AS amount, COUNT(*)::text AS "orderCount", ROUND(AVG(s."totalAmount"), 2)::text AS "averageAmount" FROM "salesOrder" s JOIN company c ON c.id = s."companyId" WHERE ${where} GROUP BY s.currency ORDER BY s.currency`,
					),
					tx.$queryRaw<Trend[]>(
						Prisma.sql`SELECT to_char(${bucket}, 'YYYY-MM-DD') AS period, s.currency, SUM(s."totalAmount")::text AS amount, COUNT(*)::text AS "orderCount" FROM "salesOrder" s JOIN company c ON c.id = s."companyId" WHERE ${where} GROUP BY period, s.currency ORDER BY period, s.currency`,
					),
					tx.$queryRaw<Product[]>(
						Prisma.sql`SELECT i.sku, i.description, s.currency, SUM(i.quantity)::text AS quantity, SUM(i."totalPrice")::text AS amount, COUNT(*) OVER()::text AS "totalRows" FROM "salesOrderItem" i JOIN "salesOrder" s ON s.id = i."orderId" JOIN company c ON c.id = s."companyId" WHERE ${where} GROUP BY i.sku, i.description, s.currency ORDER BY s.currency, SUM(i."totalPrice") DESC, i.sku NULLS FIRST, i.description LIMIT ${input.pageSize} OFFSET ${(input.page - 1) * input.pageSize}`,
					),
				]);
				const productTotal =
					products[0]?.totalRows ??
					(
						await tx.$queryRaw<{ total: string }[]>(
							Prisma.sql`SELECT COUNT(*)::text AS total FROM (SELECT i.sku, i.description, s.currency FROM "salesOrderItem" i JOIN "salesOrder" s ON s.id = i."orderId" JOIN company c ON c.id = s."companyId" WHERE ${where} GROUP BY i.sku, i.description, s.currency) grouped`,
						)
					)[0]?.total ??
					"0";
				return {
					totals,
					trend,
					products: products.map(({ totalRows, ...row }) => row),
					productTotal,
					page: input.page,
					pageSize: input.pageSize,
					period: input.period,
					timezone: input.timezone,
					weekStartsOn: input.weekStartsOn,
					from: input.from,
					until: input.until,
					statuses: input.statuses,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}
}
