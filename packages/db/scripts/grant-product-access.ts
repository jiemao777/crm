import { parseGrants, RESOURCE_ACTIONS } from "../src/access-policy";
import { db } from "../src/client";

const apply = process.argv.includes("--apply");

const target = new URL(process.env.DATABASE_URL ?? "");
console.log(
	`目标库 ${target.hostname}:${target.port}${target.pathname} — ${apply ? "apply" : "dry-run"}`,
);

const productGrants = RESOURCE_ACTIONS.product.map((action) => ({
	resource: "product" as const,
	action,
	scope: "all" as const,
}));

const grantKey = (grant: { resource: string; action: string; scope: string }) =>
	`${grant.resource}:${grant.action}:${grant.scope}`;

const roles = await db.accessRole.findMany({
	orderBy: { name: "asc" },
	select: { id: true, name: true, grants: true },
});

const plans = roles.map((role) => {
	const grants = parseGrants(role.grants);
	const present = new Set(grants.map(grantKey));
	const missing = productGrants.filter(
		(grant) => !present.has(grantKey(grant)),
	);
	return { role, grants, missing };
});

const pending = plans.filter((plan) => plan.missing.length > 0);

for (const plan of plans) {
	console.log(
		plan.missing.length
			? `+ ${plan.role.name}：补 ${plan.missing.length} 项（${plan.missing.map((grant) => grant.action).join("、")}）`
			: `= ${plan.role.name}：已完整`,
	);
}

console.log(
	`需要补授权的角色 ${pending.length} 个，授权条目 ${pending.reduce((sum, plan) => sum + plan.missing.length, 0)} 条`,
);

if (pending.length === 0) {
	console.log("0 项需要补");
	await db.$disconnect();
	process.exit(0);
}

if (!apply) {
	console.log("dry-run 结束，未写入。加 --apply 才执行。");
	await db.$disconnect();
	process.exit(0);
}

const policy = await db.accessPolicy.findFirst({ select: { id: true } });
const owner = await db.member.findFirst({
	where: { role: "owner" },
	select: { userId: true },
});
const actorId = owner?.userId ?? "system:grant-product-access";

await db.$transaction(async (tx) => {
	if (policy) {
		await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${policy.id} FOR UPDATE`;
	}

	for (const plan of pending) {
		const next = [...plan.grants, ...plan.missing];
		await tx.accessRole.update({
			where: { id: plan.role.id },
			data: { grants: next, version: { increment: 1 } },
		});

		const affected = await tx.accessMember.findMany({
			where: { roleIds: { has: plan.role.id } },
			select: { userId: true },
		});
		if (affected.length)
			await tx.agentTask.updateMany({
				where: {
					userId: { in: affected.map((member) => member.userId) },
					finishedAt: null,
				},
				data: {
					finishedAt: new Date(),
					outcome: "Cancelled: permissions changed.",
				},
			});

		await tx.accessAudit.create({
			data: {
				actorId,
				action: "role.backfill-product",
				targetId: plan.role.id,
				before: { name: plan.role.name, grants: plan.grants },
				after: { name: plan.role.name, grants: next },
			},
		});
	}

	if (policy)
		await tx.accessPolicy.update({
			where: { id: policy.id },
			data: { version: { increment: 1 } },
		});
});

console.log(`已写入 ${pending.length} 个角色，审计 actorId=${actorId}`);
await db.$disconnect();
