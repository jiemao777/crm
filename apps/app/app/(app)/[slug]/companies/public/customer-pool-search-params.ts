import { createParser, parseAsStringLiteral } from "nuqs/server";

const boundedString = (valid: (value: string) => boolean) =>
	createParser({
		parse: (value) => (valid(value) ? value : null),
		serialize: (value) => value,
	});

export const customerPoolPageSizes = [10, 20, 30, 40, 50, 100] as const;

export const customerPoolSearchParams = {
	scope: parseAsStringLiteral(["all", "followed"] as const).withDefault("all"),
	contactWindow: parseAsStringLiteral([
		"all",
		"last7days",
		"inquiries7days",
	] as const).withDefault("all"),
	entryMethod: parseAsStringLiteral([
		"all",
		"none",
		"MANUAL",
		"RULE",
		"WORKFLOW",
		"CUSTOMER_CONNECT",
	] as const).withDefault("all"),
	q: boundedString((value) => value.length <= 50).withDefault(""),
	pageSize: createParser({
		parse: (value) =>
			customerPoolPageSizes.find((size) => String(size) === value) ?? null,
		serialize: String,
	}).withDefault(20),
	page: createParser({
		parse: (value) =>
			/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 100000
				? Number(value)
				: null,
		serialize: String,
	}).withDefault(1),
	sort: parseAsStringLiteral([
		"releasedAt",
		"name",
		"country",
		"source",
	] as const).withDefault("releasedAt"),
	direction: parseAsStringLiteral(["asc", "desc"] as const).withDefault("desc"),
	country: boundedString(
		(value) => value === "__all__" || /^[A-Z]{2}$/.test(value),
	).withDefault("__all__"),
	stage: boundedString(
		(value) => value.trim().length > 0 && value.length <= 100,
	).withDefault("__all__"),
};
