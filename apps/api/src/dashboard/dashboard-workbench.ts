const DAY_MS = 24 * 60 * 60 * 1000;

export function nextLocalDay(now: Date, timeZone: string): Date {
	const formatter = new Intl.DateTimeFormat("en-CA", {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	});
	const today = formatter.format(now);
	let start = now.getTime();
	let end = start + 2 * DAY_MS;
	while (end - start > 1) {
		const middle = Math.floor((start + end) / 2);
		if (formatter.format(new Date(middle)) === today) start = middle;
		else end = middle;
	}
	return new Date(end);
}

type PriorityCustomer = {
	id: string;
	name: string;
	nextDueAt: string | null;
	nextDeliveryDate: string | null;
};

export function comparePriorityCustomers(
	a: PriorityCustomer,
	b: PriorityCustomer,
): number {
	if (a.nextDueAt && !b.nextDueAt) return -1;
	if (!a.nextDueAt && b.nextDueAt) return 1;
	const aDate = a.nextDueAt ?? a.nextDeliveryDate;
	const bDate = b.nextDueAt ?? b.nextDeliveryDate;
	if (aDate && !bDate) return -1;
	if (!aDate && bDate) return 1;
	return (
		(aDate && bDate ? aDate.localeCompare(bDate) : 0) ||
		a.name.localeCompare(b.name) ||
		a.id.localeCompare(b.id)
	);
}

export const BUSINESS_TIME_ZONE = "Asia/Shanghai";
const BUSINESS_OFFSET_MS = 8 * 60 * 60 * 1000;

const businessCalendar = new Intl.DateTimeFormat("en-CA", {
	timeZone: BUSINESS_TIME_ZONE,
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
});

export function businessDay(now: Date): Date {
	return new Date(`${businessCalendar.format(now)}T00:00:00.000Z`);
}

export function businessMonth(now: Date): {
	dateStart: Date;
	dateEnd: Date;
	instantStart: Date;
} {
	const today = businessDay(now);
	const year = today.getUTCFullYear();
	const month = today.getUTCMonth();
	const dateStart = new Date(Date.UTC(year, month, 1));
	return {
		dateStart,
		dateEnd: new Date(Date.UTC(year, month + 1, 1)),
		instantStart: new Date(dateStart.getTime() - BUSINESS_OFFSET_MS),
	};
}
