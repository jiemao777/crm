import type { Db, Prisma } from "@crm/db";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { z } from "zod";

export const customFieldColumn = z
	.string()
	.regex(/^custom_[A-Za-z0-9_-]{1,100}$/);
export const customerFieldSnapshot = z
	.object({
		id: z.string().min(1).max(100),
		name: z.string().min(1).max(1000),
		type: z.enum(["TEXT", "NUMBER", "DATE"]),
		required: z.boolean(),
		version: z.number().int().positive(),
	})
	.strict();
export type CustomerFieldSnapshot = z.infer<typeof customerFieldSnapshot>;
const select = {
	id: true,
	name: true,
	type: true,
	required: true,
	version: true,
} as const;

export function visibleTransferFields(
	db: Pick<Db, "customerFieldDefinition"> | Prisma.TransactionClient,
) {
	return db.customerFieldDefinition.findMany({
		where: { visible: true },
		select,
		orderBy: [{ position: "asc" }, { id: "asc" }],
	});
}

export async function exportCustomFields(
	db: Pick<Db, "customerFieldDefinition"> | Prisma.TransactionClient,
	columns: readonly string[] | undefined,
	expected?: CustomerFieldSnapshot[],
) {
	const ids = (columns ?? [])
		.filter((column) => column.startsWith("custom_"))
		.map((column) => column.slice(7));
	if (!ids.length) {
		if (expected?.length)
			throw new ConflictException("自定义字段快照无效，请重新导出");
		return [];
	}
	const fields = await db.customerFieldDefinition.findMany({
		where: { id: { in: ids }, visible: true },
		select,
	});
	const byId = new Map(fields.map((field) => [field.id, field]));
	const ordered = ids.map((id) => {
		const field = byId.get(id);
		if (!field)
			throw new BadRequestException(
				"自定义字段不存在或已隐藏，请重新选择导出字段",
			);
		return field;
	});
	if (expected && JSON.stringify(ordered) !== JSON.stringify(expected))
		throw new ConflictException("自定义字段已变更，请重新导出");
	return ordered;
}

export function customFieldExportValues(
	stored: unknown,
	fields: CustomerFieldSnapshot[],
) {
	const values =
		stored && typeof stored === "object" && !Array.isArray(stored)
			? (stored as Record<string, unknown>)
			: {};
	return Object.fromEntries(
		fields.map((field) => {
			const value = values[field.id];
			return [
				`custom_${field.id}`,
				typeof value === "string" || typeof value === "number"
					? String(value)
					: null,
			];
		}),
	);
}
