import { type DefaultTreeAdapterTypes, parse } from "parse5";

export const BOC_SPOT_BUY_SOURCE = "BOC_SPOT_BUY";
export const BOC_SPOT_BUY_URL = "https://www.boc.cn/sourcedb/whpj/";

const currencies = new Map([
	["阿联酋迪拉姆", "AED"],
	["澳大利亚元", "AUD"],
	["文莱元", "BND"],
	["巴西雷亚尔", "BRL"],
	["加拿大元", "CAD"],
	["瑞士法郎", "CHF"],
	["捷克克朗", "CZK"],
	["丹麦克朗", "DKK"],
	["欧元", "EUR"],
	["英镑", "GBP"],
	["港币", "HKD"],
	["匈牙利福林", "HUF"],
	["印尼卢比", "IDR"],
	["以色列谢克尔", "ILS"],
	["印度卢比", "INR"],
	["日元", "JPY"],
	["柬埔寨瑞尔", "KHR"],
	["韩国元", "KRW"],
	["科威特第纳尔", "KWD"],
	["哈萨克斯坦坚戈", "KZT"],
	["蒙古图格里克", "MNT"],
	["澳门元", "MOP"],
	["毛里求斯卢比", "MUR"],
	["墨西哥比索", "MXN"],
	["林吉特", "MYR"],
	["挪威克朗", "NOK"],
	["尼泊尔卢比", "NPR"],
	["新西兰元", "NZD"],
	["菲律宾比索", "PHP"],
	["巴基斯坦卢比", "PKR"],
	["波兰兹罗提", "PLN"],
	["卡塔尔里亚尔", "QAR"],
	["罗马尼亚列伊", "RON"],
	["塞尔维亚第纳尔", "RSD"],
	["卢布", "RUB"],
	["沙特里亚尔", "SAR"],
	["瑞典克朗", "SEK"],
	["新加坡元", "SGD"],
	["泰国铢", "THB"],
	["土耳其里拉", "TRY"],
	["新台币", "TWD"],
	["美元", "USD"],
	["越南盾", "VND"],
	["南非兰特", "ZAR"],
	["赞比亚克瓦查", "ZMW"],
]);

const shanghai = new Intl.DateTimeFormat("en-CA", {
	timeZone: "Asia/Shanghai",
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
	hour: "2-digit",
	hourCycle: "h23",
});

export function exchangeRateShanghaiTime(now: Date) {
	const parts = shanghai.formatToParts(now);
	const year = parts.find(({ type }) => type === "year")?.value;
	const month = parts.find(({ type }) => type === "month")?.value;
	const day = parts.find(({ type }) => type === "day")?.value;
	const hour = parts.find(({ type }) => type === "hour")?.value;
	return { date: `${year}-${month}-${day}`, hour: Number(hour) };
}

type Node = DefaultTreeAdapterTypes.Node;
type Element = DefaultTreeAdapterTypes.Element;

function hasTag(node: Node, tagName: string): node is Element {
	return "tagName" in node && node.tagName === tagName;
}

function* elements(node: Node, tagName: string): Generator<Element> {
	if (hasTag(node, tagName)) yield node;
	if ("childNodes" in node) {
		for (const child of node.childNodes) yield* elements(child, tagName);
	}
}

function cellText(node: Node): string {
	if ("value" in node) return node.value;
	return "childNodes" in node ? node.childNodes.map(cellText).join("") : "";
}

export type BocSpotRate = {
	currency: string;
	rate: string;
	publishedAt: Date;
};

export function parseBocSpotBuyingRates(
	html: string,
	date: string,
): BocSpotRate[] {
	for (const table of elements(parse(html), "table")) {
		const rows = [...elements(table, "tr")];
		const headerIndex = rows.findIndex((row) =>
			row.childNodes.some((cell) => hasTag(cell, "th")),
		);
		if (headerIndex < 0) continue;
		const headers = rows[headerIndex]?.childNodes
			.filter((cell) => hasTag(cell, "th"))
			.map((cell) => cellText(cell).trim());
		const currencyIndex = headers?.indexOf("货币名称") ?? -1;
		const spotIndex = headers?.indexOf("现汇买入价") ?? -1;
		const dateIndex = headers?.indexOf("发布日期") ?? -1;
		const timeIndex = headers?.indexOf("发布时间") ?? -1;
		if (Math.min(currencyIndex, spotIndex, dateIndex, timeIndex) < 0) continue;

		const rates = new Map<string, BocSpotRate>();
		for (const row of rows.slice(headerIndex + 1)) {
			const cells = row.childNodes
				.filter((cell) => hasTag(cell, "td"))
				.map((cell) => cellText(cell).trim());
			const currency = currencies.get(cells[currencyIndex] ?? "");
			const rate = cells[spotIndex] ?? "";
			const publishedDay = (cells[dateIndex] ?? "")
				.split(/\s+/)[0]
				?.replaceAll("/", "-");
			const publishedTime = cells[timeIndex] ?? "";
			if (
				!currency ||
				!/^\d{1,9}(?:\.\d{1,4})?$/.test(rate) ||
				Number(rate) <= 0 ||
				publishedDay !== date ||
				!/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(publishedTime)
			)
				continue;
			const publishedAt = new Date(`${publishedDay}T${publishedTime}+08:00`);
			if (!Number.isFinite(publishedAt.getTime())) continue;
			const current = rates.get(currency);
			if (!current || current.publishedAt < publishedAt)
				rates.set(currency, { currency, rate, publishedAt });
		}
		return [...rates.values()];
	}
	throw new Error("Bank of China spot buying rate table was not found");
}
