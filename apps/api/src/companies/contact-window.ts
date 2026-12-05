import type { Prisma } from "@crm/db";
import { companyRecentContactWhere } from "./company-recent-contact";

export const CONTACT_WINDOW_DAYS = {
	all: 0,
	last7days: 7,
	last14days: 14,
	last30days: 30,
	last90days: 90,
} as const;

export const CONTACT_WINDOWS = [
	"all",
	"last7days",
	"last14days",
	"last30days",
	"last90days",
] as const;

export type ContactWindow = (typeof CONTACT_WINDOWS)[number];

export function contactWindowDays(value: string): number | null {
	const days = CONTACT_WINDOW_DAYS[value as ContactWindow];
	return days && days > 0 ? days : null;
}

export function contactWindowWhere(
	value: string,
	userId: string | undefined,
	now: Date,
): Prisma.CompanyWhereInput | null {
	const days = contactWindowDays(value);
	return days ? companyRecentContactWhere(userId, now, days) : null;
}
