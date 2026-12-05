import { afterEach, expect, mock, spyOn, test } from "bun:test";
import type { Db, Prisma } from "@crm/db";
import { ConfigService } from "@nestjs/config";
import type { EnvironmentVariables } from "../src/config/env.validation";
import {
	BOC_SPOT_BUY_SOURCE,
	BOC_SPOT_BUY_URL,
	exchangeRateShanghaiTime,
	parseBocSpotBuyingRates,
} from "../src/deals/boc-spot-buying";
import {
	ExchangeRateSyncScheduler,
	ExchangeRateSyncService,
} from "../src/deals/exchange-rate-sync.service";
import type { QuotationFxAlertService } from "../src/quotations/quotation-fx-alert.service";

const now = new Date("2026-12-01T02:30:00Z");
const day = "2026-12-01";
const page = `<table><tr><th>栏目</th></tr></table><table>
<tr><th>货币名称</th><th>现汇买入价</th><th>现钞买入价</th><th>发布日期</th><th>发布时间</th></tr>
<tr><td><span>美元</span></td><td>665.2</td><td>661.4</td><td>2026/12/01 10:29:00</td><td>10:29:00</td></tr>
<tr><td>美元</td><td>661.0</td><td>655.4</td><td>2026/12/01 10:26:00</td><td>10:26:00</td></tr>
<tr><td>欧元</td><td>725.04</td><td>720.00</td><td>2026/12/01</td><td>10:29:00</td></tr>
<tr><td>英镑</td><td>868.23</td><td>864.00</td><td>2026/12/01</td><td>10:29:00</td></tr>
<tr><td>日元</td><td>4.154</td><td>4.1</td><td>2026/11/30</td><td>10:29:00</td></tr>
<tr><td>巴西雷亚尔</td><td>&nbsp;</td><td>114.17</td><td>2026/12/01</td><td>10:29:00</td></tr>
</table>`;

afterEach(() => mock.restore());

function respondWith(body: string | null, init?: ResponseInit): typeof fetch {
	return Object.assign(async () => new Response(body, init), {
		preconnect: globalThis.fetch.preconnect,
	});
}

test("reads the official spot buying column without rescaling and rejects stale or cash-only rows", () => {
	expect(parseBocSpotBuyingRates(page, day)).toEqual([
		{
			currency: "USD",
			rate: "665.2",
			publishedAt: new Date("2026-12-01T02:29:00Z"),
		},
		{
			currency: "EUR",
			rate: "725.04",
			publishedAt: new Date("2026-12-01T02:29:00Z"),
		},
		{
			currency: "GBP",
			rate: "868.23",
			publishedAt: new Date("2026-12-01T02:29:00Z"),
		},
	]);
	expect(parseBocSpotBuyingRates(page, "2026-12-02")).toEqual([]);
	expect(() => parseBocSpotBuyingRates("<h1>Server error</h1>", day)).toThrow();
	expect(exchangeRateShanghaiTime(new Date("2026-11-30T16:05:00Z"))).toEqual({
		date: day,
		hour: 0,
	});
});

test("inserts a day's rates with provenance while preserving existing rows", async () => {
	const fetchRates = spyOn(globalThis, "fetch").mockImplementation(
		respondWith(page),
	);
	const createMany = mock(
		async (_args: Prisma.OrderExchangeRateCreateManyArgs) => ({ count: 1 }),
	);
	const scan = mock(async () => ({ created: 0 }));
	const service = new ExchangeRateSyncService(
		{ orderExchangeRate: { createMany } } as unknown as Db,
		{ scan } as unknown as QuotationFxAlertService,
	);
	expect(await service.syncToday(now)).toEqual({
		date: day,
		inserted: 1,
		available: 3,
		status: "synced",
	});
	expect(fetchRates.mock.calls[0]?.[0]).toBe(BOC_SPOT_BUY_URL);
	expect(createMany).toHaveBeenCalledWith({
		data: [
			{
				currency: "USD",
				rate: "665.2",
				effectiveDate: new Date(day),
				source: BOC_SPOT_BUY_SOURCE,
				sourcePublishedAt: new Date("2026-12-01T02:29:00Z"),
			},
			{
				currency: "EUR",
				rate: "725.04",
				effectiveDate: new Date(day),
				source: BOC_SPOT_BUY_SOURCE,
				sourcePublishedAt: new Date("2026-12-01T02:29:00Z"),
			},
			{
				currency: "GBP",
				rate: "868.23",
				effectiveDate: new Date(day),
				source: BOC_SPOT_BUY_SOURCE,
				sourcePublishedAt: new Date("2026-12-01T02:29:00Z"),
			},
		],
		skipDuplicates: true,
	});
	expect(scan).toHaveBeenCalledWith(now);
});

test("preserves a manual rate and leaves an already-imported row unchanged on repeat", async () => {
	const rates = new Map([["USD", { rate: "660.5", source: "MANUAL" }]]);
	spyOn(globalThis, "fetch").mockImplementation(respondWith(page));
	const createMany = mock(
		async ({
			data,
			skipDuplicates,
		}: Prisma.OrderExchangeRateCreateManyArgs) => {
			let count = 0;
			for (const row of Array.isArray(data) ? data : [data]) {
				if (skipDuplicates && rates.has(row.currency)) continue;
				rates.set(row.currency, {
					rate: String(row.rate),
					source: row.source ?? "MANUAL",
				});
				count++;
			}
			return { count };
		},
	);
	const service = new ExchangeRateSyncService(
		{ orderExchangeRate: { createMany } } as unknown as Db,
		{
			scan: async () => ({ created: 0 }),
		} as unknown as QuotationFxAlertService,
	);
	expect((await service.syncToday(now)).inserted).toBe(2);
	expect((await service.syncToday(now)).inserted).toBe(0);
	expect([...rates.entries()]).toEqual([
		["USD", { rate: "660.5", source: "MANUAL" }],
		["EUR", { rate: "725.04", source: BOC_SPOT_BUY_SOURCE }],
		["GBP", { rate: "868.23", source: BOC_SPOT_BUY_SOURCE }],
	]);
});

test("does not populate today from yesterday's page or a source error", async () => {
	const fetchRates = spyOn(globalThis, "fetch").mockImplementation(
		respondWith(page),
	);
	const createMany = mock(async () => ({ count: 0 }));
	const scan = mock(async () => ({ created: 0 }));
	const service = new ExchangeRateSyncService(
		{ orderExchangeRate: { createMany } } as unknown as Db,
		{ scan } as unknown as QuotationFxAlertService,
	);
	expect(await service.syncToday(new Date("2026-12-02T02:30:00Z"))).toEqual({
		date: "2026-12-02",
		inserted: 0,
		available: 0,
		status: "unpublished",
	});
	fetchRates.mockImplementation(respondWith(null, { status: 503 }));
	await expect(service.syncToday(now)).rejects.toThrow("暂时无法同步");
	fetchRates.mockImplementation(
		respondWith(page.replace(/<tr><td>(欧元|英镑)<\/td>.*?<\/tr>/g, "")),
	);
	await expect(service.syncToday(now)).rejects.toThrow("暂时无法同步");
	expect(createMany).not.toHaveBeenCalled();
	expect(scan).not.toHaveBeenCalled();
});

test("retries when rates are unpublished and skips future fetches once the day was imported", async () => {
	const rule = mock(async () => ({ autoSyncEnabled: true }));
	const existing = mock(async () => null);
	const importToday = mock(async () => ({ status: "synced" }));
	importToday.mockResolvedValueOnce({ status: "unpublished" });
	const scanAlerts = mock(async () => {});
	const scheduler = new ExchangeRateSyncScheduler(
		{
			orderExchangeRateRule: { findUnique: rule },
			orderExchangeRate: { findFirst: existing },
		} as unknown as Db,
		{
			syncToday: importToday,
			scanAlerts,
		} as unknown as ExchangeRateSyncService,
		new ConfigService<EnvironmentVariables, true>({}),
	);
	await scheduler.runDue(new Date("2026-12-01T01:59:00Z"));
	expect(importToday).not.toHaveBeenCalled();
	await scheduler.runDue(now);
	await scheduler.runDue(new Date("2026-12-01T03:00:00Z"));
	await scheduler.runDue(new Date("2026-12-01T03:30:00Z"));
	expect(importToday).toHaveBeenCalledTimes(2);
	expect(scanAlerts).toHaveBeenCalledTimes(3);
	await scheduler.runDue(new Date("2026-12-02T02:00:00Z"));
	expect(importToday).toHaveBeenCalledTimes(3);
});
