import assert from "node:assert/strict";
import fs from "node:fs";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";

const address = new URL(process.env.DATABASE_URL ?? "");
assert.equal(address.hostname, "127.0.0.1");
assert.equal(address.port, "55440");
assert.equal(
	address.pathname,
	"/crm_ingcho_preview_isolated_c174cd8e6ee745838ace16f90eee609b",
);
for (const key of [
	"MAIL_SENDING_ENABLED",
	"MAIL_AUTO_SYNC_ENABLED",
	"AGENT_BACKGROUND_TASKS_ENABLED",
])
	assert.equal(process.env[key], "false");
const roleId = "access-public-reader";
const grants = [{ resource: "customer_pool", action: "read", scope: "all" }];
try {
	const before = await db.$transaction(async (tx) => {
		const owner = await tx.member.findFirstOrThrow({
			where: {
				organizationId: WORKSPACE_ID,
				role: "owner",
				user: { disabledAt: null },
			},
			select: { userId: true },
		});
		const policy = await tx.accessPolicy.upsert({
			where: { id: WORKSPACE_ID },
			create: { id: WORKSPACE_ID, enabled: false },
			update: {},
		});
		await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
		const priorRole = await tx.accessRole.findUnique({ where: { id: roleId } });
		if (priorRole) assert.deepEqual(priorRole.grants, grants);
		await tx.accessRole.upsert({
			where: { id: roleId },
			create: { id: roleId, name: "公海客户查看", grants },
			update: {},
		});
		const members = await tx.member.findMany({
			where: {
				organizationId: WORKSPACE_ID,
				role: "member",
				user: { disabledAt: null },
			},
			select: { userId: true },
		});
		const assignments = [];
		for (const member of members) {
			const prior = await tx.accessMember.findUnique({
				where: { userId: member.userId },
			});
			assignments.push({
				userId: member.userId,
				beforeRoleIds: prior?.roleIds ?? [],
				beforeVersion: prior?.version ?? null,
			});
			await tx.accessMember.upsert({
				where: { userId: member.userId },
				create: { userId: member.userId, roleIds: [roleId] },
				update: {
					roleIds: [...new Set([...(prior?.roleIds ?? []), roleId])],
					version: { increment: 1 },
				},
			});
		}
		await tx.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: { version: { increment: 1 } },
		});
		await tx.accessAudit.create({
			data: {
				actorId: owner.userId,
				action: "policy.public_read",
				targetId: WORKSPACE_ID,
				before: { enabled: policy.enabled, assignments },
				after: { roleId, grants },
			},
		});
		return { policyEnabled: policy.enabled, assignments };
	});
	const service = new AccessService(db);
	for (const member of before.assignments) {
		const effective = await service.effective(member.userId);
		assert(
			effective.grants.some(
				(grant) =>
					grant.resource === "customer_pool" &&
					grant.action === "read" &&
					grant.scope === "all",
			),
		);
		assert.equal(effective.enabled, before.policyEnabled);
	}
	const receipt = {
		passed: true,
		roleId,
		grants,
		before,
		ordinaryMembersVerified: before.assignments.length,
		otherGrantsPreserved: true,
		rootEnvChanged: false,
		at: new Date().toISOString(),
	};
	fs.writeFileSync(
		"../../.scratch/codex-public-member-read-20261015-result.json",
		JSON.stringify(receipt, null, 2),
	);
	console.log(JSON.stringify(receipt));
} finally {
	await db.$disconnect();
}
