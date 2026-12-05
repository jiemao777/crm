import { z } from "zod";

const pendingSchema = z
	.object({
		userId: z.string().min(1),
		targetName: z.string(),
		request: z
			.object({
				requestId: z.uuid(),
				retainPreviousOwnerMail: z.boolean().optional(),
				mode: z.enum(["TRANSFER", "REASSIGN"]),
				targetUserId: z.string().min(1),
				companies: z
					.array(
						z
							.object({
								id: z.string().min(1),
								ownerId: z.string().nullable(),
								updatedAt: z.iso.datetime({ offset: true }),
							})
							.strict(),
					)
					.min(1)
					.max(200),
				sharing: z
					.object({
						orders: z.boolean(),
						mail: z.boolean(),
						calendar: z.boolean(),
					})
					.strict(),
			})
			.strict(),
	})
	.strict();

export type CustomerOwnerPending = z.infer<typeof pendingSchema>;
type PendingStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const key = (userId: string) =>
	`crm.customer-owner-pending.v1:${encodeURIComponent(userId)}`;

export function readCustomerOwnerPending(
	storage: PendingStorage,
	userId: string,
): CustomerOwnerPending | null {
	const raw = storage.getItem(key(userId));
	if (!raw) return null;
	const parsed = pendingSchema.safeParse(JSON.parse(raw));
	if (!parsed.success || parsed.data.userId !== userId)
		throw new Error("未决归属请求格式无效");
	return parsed.data;
}

export function saveCustomerOwnerPending(
	storage: PendingStorage,
	value: CustomerOwnerPending,
) {
	const parsed = pendingSchema.parse(value);
	const previous = readCustomerOwnerPending(storage, parsed.userId);
	if (
		previous &&
		JSON.stringify(previous.request) !== JSON.stringify(parsed.request)
	)
		throw new Error("请先恢复当前未决归属请求");
	storage.setItem(key(parsed.userId), JSON.stringify(parsed));
}

export function clearCustomerOwnerPending(
	storage: PendingStorage,
	userId: string,
	requestId: string,
) {
	const previous = readCustomerOwnerPending(storage, userId);
	if (previous?.request.requestId === requestId)
		storage.removeItem(key(userId));
}
