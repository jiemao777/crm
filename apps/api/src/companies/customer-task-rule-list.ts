import { Prisma } from "@crm/db";
import { customerFollowTaskTarget } from "@crm/db/customer-follow-task-contracts";

export async function listCustomerTaskRules(
	tx: Prisma.TransactionClient,
	input: { page: number; pageSize: number; q: string },
) {
	const search = input.q
		? Prisma.sql`AND ("name" ILIKE ${`%${input.q}%`} OR "description" ILIKE ${`%${input.q}%`})`
		: Prisma.empty;
	const candidates = Prisma.sql`
		SELECT "id", "createdAt", 'FOLLOW_CUSTOMER' AS "taskType"
		FROM "customerFollowTaskRule" WHERE "deletedAt" IS NULL ${search}
		UNION ALL
		SELECT "id", "createdAt", 'REPLY_EMAIL' AS "taskType"
		FROM "customerMailReplyTaskRule" WHERE "deletedAt" IS NULL ${search}
	`;
	const [keys, counts] = await Promise.all([
		tx.$queryRaw<{ id: string; taskType: "FOLLOW_CUSTOMER" | "REPLY_EMAIL" }[]>(
			Prisma.sql`SELECT "id", "taskType" FROM (${candidates}) AS rules
			ORDER BY "createdAt" DESC, "id" DESC, "taskType" DESC
			LIMIT ${input.pageSize} OFFSET ${(input.page - 1) * input.pageSize}`,
		),
		tx.$queryRaw<{ total: bigint }[]>(
			Prisma.sql`SELECT count(*) AS total FROM (${candidates}) AS rules`,
		),
	]);
	const [follow, mail] = await Promise.all([
		tx.customerFollowTaskRule.findMany({
			where: {
				id: {
					in: keys
						.filter((key) => key.taskType === "FOLLOW_CUSTOMER")
						.map((key) => key.id),
				},
			},
		}),
		tx.customerMailReplyTaskRule.findMany({
			where: {
				id: {
					in: keys
						.filter((key) => key.taskType === "REPLY_EMAIL")
						.map((key) => key.id),
				},
			},
		}),
	]);
	const creators = await tx.user.findMany({
		where: {
			id: {
				in: [...new Set([...follow, ...mail].map((row) => row.createdById))],
			},
		},
		select: { id: true, name: true },
	});
	const creatorsById = new Map(
		creators.map((creator) => [creator.id, creator]),
	);
	const project = (row: { target: unknown; createdById: string }) => {
		const target = customerFollowTaskTarget.safeParse(row.target);
		return {
			creator: creatorsById.get(row.createdById) ?? null,
			target: target.success ? target.data : null,
			targetInvalid: !target.success,
		};
	};
	const positions = new Map(
		keys.map((key, index) => [`${key.taskType}:${key.id}`, index]),
	);
	const rows = [
		...follow.map((rule) => ({
			taskType: "FOLLOW_CUSTOMER" as const,
			rule: { ...rule, ...project(rule) },
		})),
		...mail.map((rule) => ({
			taskType: "REPLY_EMAIL" as const,
			rule: {
				...rule,
				...project(rule),
				effectiveTime: rule.effectiveTime as unknown,
			},
		})),
	].sort(
		(left, right) =>
			(positions.get(`${left.taskType}:${left.rule.id}`) ?? 0) -
			(positions.get(`${right.taskType}:${right.rule.id}`) ?? 0),
	);
	return { rows, total: Number(counts[0]?.total ?? 0) };
}
