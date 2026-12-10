import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { ConversationsService } from "../src/conversations/conversations.service";

const suffix = `conversations-access-${crypto.randomUUID()}`;
const sales = `sales-${suffix}`;
const other = `other-${suffix}`;
const finance = `finance-${suffix}`;
const users = [sales, other, finance];
const own = `own-${suffix}`;
const foreign = `foreign-${suffix}`;

const cache = {
	get: async () => undefined,
	set: async () => undefined,
	del: async () => true,
};
const service = new ConversationsService(accessDatabase(db), cache as never);

async function as<T>(
	userId: string,
	procedure: string,
	mutation: boolean,
	run: () => Promise<T>,
) {
	const context = await new AccessService(db).requestContext(
		userId,
		`conversations.${procedure}`,
		mutation,
	);
	expect(context).not.toBeNull();
	return withAccess(context, run);
}
const save = (
	userId: string,
	input: Parameters<ConversationsService["save"]>[0],
) => as(userId, "save", true, () => service.save(input, userId));
const list = (
	userId: string,
	input: Parameters<ConversationsService["list"]>[0],
) => as(userId, "list", false, () => service.list(input, userId));

beforeAll(async () => {
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		create: {
			id: WORKSPACE_ID,
			name: "CRM",
			slug: "crm",
			createdAt: new Date(),
		},
		update: {},
	});
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
	const salesGrants = ["read", "update"].map((action) => ({
		resource: "company",
		action,
		scope: "own",
	}));
	for (const id of users) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id,
				organizationId: WORKSPACE_ID,
				userId: id,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessRole.create({
			data: {
				id,
				name: id,
				grants:
					id === finance
						? [{ resource: "supplier", action: "read", scope: "all" }]
						: salesGrants,
			},
		});
		await db.accessMember.create({ data: { userId: id, roleIds: [id] } });
	}
	await db.company.createMany({
		data: [
			{ id: own, name: own, ownerId: sales },
			{ id: foreign, name: foreign, ownerId: other },
		],
	});
});

afterAll(async () => {
	await db.agentConversation.deleteMany({ where: { userId: { in: users } } });
	await db.company.deleteMany({ where: { id: { in: [own, foreign] } } });
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.accessRole.deleteMany({ where: { id: { in: users } } });
	await db.member.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
});

describe("conversations with access control enabled", () => {
	const sessionId = `ses-${suffix}`;

	it("saves, updates, lists and removes a customer conversation", async () => {
		const first = await save(sales, {
			companyId: own,
			sessionId,
			title: "What do they sell?",
			messageCount: 0,
		});
		const second = await save(sales, {
			companyId: own,
			sessionId,
			messageCount: 2,
		});
		expect(second.id).toBe(first.id);
		expect(await list(sales, { companyId: own })).toEqual([
			expect.objectContaining({
				sessionId,
				title: "What do they sell?",
				messageCount: 2,
			}),
		]);
		expect(await list(other, { companyId: own })).toEqual([]);
		await expect(save(other, { sessionId, messageCount: 9 })).rejects.toThrow(
			"someone else",
		);
		await expect(
			as(other, "remove", true, () => service.remove(first.id, other)),
		).rejects.toThrow();
		await as(sales, "remove", true, () => service.remove(first.id, sales));
		expect(await list(sales, { companyId: own })).toEqual([]);
	});

	it("keeps one row when the first saves arrive together", async () => {
		const concurrent = `${sessionId}-concurrent`;
		const saved = await Promise.all(
			[0, 2].map((messageCount) =>
				save(sales, { companyId: own, sessionId: concurrent, messageCount }),
			),
		);
		expect(new Set(saved.map((row) => row.id)).size).toBe(1);
	});

	it("rejects a customer the user cannot read", async () => {
		const hidden = `${sessionId}-hidden`;
		await expect(
			save(sales, { companyId: foreign, sessionId: hidden }),
		).rejects.toThrow("聊天记录未保存");
		expect(
			await db.agentConversation.count({ where: { sessionId: hidden } }),
		).toBe(0);
	});

	it("lets a role without customer editing keep its own chat", async () => {
		await save(finance, {
			sessionId: `${sessionId}-finance`,
			messageCount: 1,
		});
		expect(await list(finance, {})).toHaveLength(1);
	});
});
