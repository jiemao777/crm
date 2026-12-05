import { z } from "zod";
import {
	assertStoredCustomerPoolOwnership,
	readCustomerDuplicateScope,
} from "./customer-duplicate-scope";
import { cancelCustomerRecycleTasks } from "./customer-recycle-tasks";
import type { Prisma } from "./generated/prisma/client";

const identity = z
	.string()
	.min(1)
	.max(100)
	.refine((value) => value.trim() === value);
const transitionInput = z
	.object({
		actorId: identity,
		companyId: identity,
		requestId: z
			.string()
			.regex(
				/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
			),
		operation: z.enum(["RECYCLE", "RESTORE"]),
		expectedVersion: z.number().int().min(1).max(2147483646),
	})
	.strict();

export type CustomerRecycleTransitionInput = z.infer<typeof transitionInput>;

export class CustomerRecycleTransitionConflict extends Error {
	constructor() {
		super("客户回收状态或请求版本已变化，请刷新后重试");
		this.name = "CustomerRecycleTransitionConflict";
	}
}

export async function applyCustomerRecycleTransition(
	tx: Prisma.TransactionClient,
	raw: CustomerRecycleTransitionInput,
	authorize: (
		tx: Prisma.TransactionClient,
		input: CustomerRecycleTransitionInput,
	) => Promise<void>,
	beforeMutation?: (
		tx: Prisma.TransactionClient,
		input: CustomerRecycleTransitionInput,
	) => Promise<void>,
) {
	const input = transitionInput.parse(raw);
	await readCustomerDuplicateScope(tx);
	await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`customer-recycle:${input.actorId}`}), hashtext(${input.requestId}))`;
	await authorize(tx, input);
	await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`customer-task-lifecycle:${input.companyId}`}))`;
	const receiptWhere = {
		actorId_requestId: { actorId: input.actorId, requestId: input.requestId },
	};
	const replay = async () => {
		const receipt = await tx.customerRecycleReceipt.findUnique({
			where: receiptWhere,
		});
		if (!receipt) return null;
		if (
			receipt.companyId !== input.companyId ||
			receipt.operation !== input.operation ||
			receipt.expectedVersion !== input.expectedVersion
		)
			throw new CustomerRecycleTransitionConflict();
		return receipt;
	};
	const existing = await replay();
	if (existing) return existing;
	await tx.customerRecycleState.createMany({
		data: [{ companyId: input.companyId }],
		skipDuplicates: true,
	});
	const changed = await tx.customerRecycleState.updateMany({
		where: {
			companyId: input.companyId,
			version: input.expectedVersion,
			company: {
				is: {
					recycleEntry:
						input.operation === "RECYCLE" ? { is: null } : { isNot: null },
				},
			},
		},
		data: { version: { increment: 1 } },
	});
	if (changed.count !== 1) {
		const concurrent = await replay();
		if (concurrent) return concurrent;
		throw new CustomerRecycleTransitionConflict();
	}
	const resultVersion = input.expectedVersion + 1;
	if (beforeMutation) await beforeMutation(tx, input);
	if (input.operation === "RECYCLE") {
		await cancelCustomerRecycleTasks(tx, input.companyId);
		await tx.customerRecycleEntry.create({
			data: {
				companyId: input.companyId,
				deletedById: input.actorId,
				version: resultVersion,
			},
		});
	} else {
		await tx.customerRecycleEntry.delete({
			where: { companyId: input.companyId },
		});
		await assertStoredCustomerPoolOwnership(tx, input.companyId);
	}
	await tx.accessAudit.create({
		data: {
			actorId: input.actorId,
			targetId: input.companyId,
			action: `customer.${input.operation.toLowerCase()}`,
			before: {
				recycled: input.operation === "RESTORE",
				version: input.expectedVersion,
			},
			after: {
				recycled: input.operation === "RECYCLE",
				version: resultVersion,
				requestId: input.requestId,
			},
		},
	});
	return tx.customerRecycleReceipt.create({
		data: { ...input, resultVersion },
	});
}
