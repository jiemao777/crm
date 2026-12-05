import { z } from "zod";

const id = z.string().trim().min(1).max(100);
const version = z.number().int().positive().max(2147483647);

export const customerCapacitySettingsSaveInput = z
	.object({
		version: version.nullable(),
		overflow: z.enum(["KEEP_OWNER", "ASSIGN_USER", "PUBLIC_POOL", "REJECT"]),
		fallbackUserId: id.nullable(),
	})
	.strict()
	.refine(
		(value) =>
			value.overflow === "ASSIGN_USER"
				? value.fallbackUserId !== null
				: value.fallbackUserId === null,
		{
			path: ["fallbackUserId"],
			message: "指定成员模式需要选择成员；其他模式不保留指定成员",
		},
	);

export const customerCapacityLimitSaveInput = z
	.object({
		members: z
			.array(z.object({ userId: id, version: version.nullable() }).strict())
			.min(1)
			.max(200)
			.refine(
				(members) =>
					new Set(members.map((member) => member.userId)).size ===
					members.length,
			),
		quantity: z.number().int().min(0).max(2147483647).nullable(),
	})
	.strict();

export const customerCapacityListInput = z
	.object({
		q: z.string().trim().max(100).default(""),
		page: z.number().int().min(1).max(100000).default(1),
		pageSize: z.number().int().min(1).max(100).default(20),
	})
	.strict();
