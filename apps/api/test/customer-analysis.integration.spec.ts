import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { analysisMaterial } from "@crm/db/customer-analysis";
import { accessDatabase } from "../src/access/access-database";
import { CustomerAnalysisService } from "../src/companies/customer-analysis.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();

test("saved analysis cites accessible sources, survives failed regeneration and disappears when a source is revoked", async () => {
	const suffix = randomUUID();
	const userId = `analyst-${suffix}`,
		other = `other-${suffix}`;
	const now = new Date(Date.now() - 60000);
	await db.organization.upsert({
		where: { id: "workspace" },
		update: {},
		create: {
			id: "workspace",
			name: "Test",
			slug: "analysis-fixture",
			createdAt: now,
		},
	});
	for (const id of [userId, other]) {
		await db.user.create({
			data: { id, email: `${id}@example.test`, name: id },
		});
		await db.member.create({
			data: {
				id: randomUUID(),
				organizationId: "workspace",
				userId: id,
				role: "owner",
				createdAt: now,
			},
		});
	}
	const company = await db.company.create({
		data: { name: "Fixture customer", ownerId: userId },
	});
	const thread = await db.emailThread.create({
		data: {
			companyId: company.id,
			rootMessageId: suffix,
			firstMessageAt: now,
			lastMessageAt: now,
		},
	});
	async function mail(owner: string, body: string, daysAgo = 0) {
		return db.emailMessage.create({
			data: {
				threadId: thread.id,
				rfcMessageId: randomUUID(),
				syncedByUserId: owner,
				direction: "INBOUND",
				fromEmail: "buyer@example.test",
				recipients: [],
				subject: "Quote",
				body,
				sentAt: new Date(now.getTime() - daysAgo * 86400000),
			},
		});
	}
	const visible = await mail(userId, "Please quote a sample.");
	await mail(other, "Private colleague correspondence");
	await mail(userId, "Expired excerpt", 181);
	const service = new CustomerAnalysisService(accessDatabase(db));
	const input = { id: company.id, language: "en" as const };
	let invalid = false;
	let received: unknown;
	const bridge = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		async fetch(req) {
			if (
				req.headers.get("authorization") !== "Bearer test-bridge" ||
				new URL(req.url).pathname !== "/internal/crm/customer-analysis"
			)
				return new Response(null, { status: 403 });
			received = await req.json();
			return Response.json({
				summary: [
					{ text: "Requested a sample quote.", sources: [invalid ? 999 : 1] },
				],
				interactions: [],
				value: [],
				nextSteps: [],
			});
		},
	});
	const previousUrl = process.env.AGENT_URL,
		previousSecret = process.env.AGENT_BRIDGE_SECRET;
	try {
		process.env.AGENT_URL = bridge.url.origin;
		process.env.AGENT_BRIDGE_SECRET = "test-bridge";
		expect(await service.read(userId, input)).toBeNull();
		await service.generate(userId, input);
		const material = analysisMaterial.parse(received);
		expect(material.mailCount).toBe(1);
		expect(material.activeDays).toBe(1);
		expect(material.evidence.map((s) => s.id)).toEqual([visible.id]);
		const saved = await service.read(userId, input);
		expect(saved?.sources[0]).toMatchObject({
			id: visible.id,
			threadId: thread.id,
		});
		expect(await service.read(other, input)).toBeNull();
		invalid = true;
		await expect(service.generate(userId, input)).rejects.toThrow();
		expect(await service.read(userId, input)).toEqual(saved);
		invalid = false;
		await service.generate(userId, input);
		expect((await service.read(userId, input))?.updatedAt).not.toBe(
			saved?.updatedAt,
		);
		await db.emailMessage.update({
			where: { id: visible.id },
			data: { syncedByUserId: other },
		});
		expect(await service.read(userId, input)).toBeNull();
		await expect(service.generate(userId, input)).rejects.toThrow(
			"NO_ANALYSIS_EVIDENCE",
		);
		const quote = await db.quotation.create({
			data: {
				companyId: company.id,
				quoteNumber: suffix,
				version: 1,
				total: "350",
				currency: "EUR",
			},
		});
		const order = await db.salesOrder.create({
			data: {
				companyId: company.id,
				orderNumber: suffix,
				totalAmount: "310",
				currency: "EUR",
			},
		});
		await db.payment.createMany({
			data: [
				{ orderId: order.id, amount: "75", receivedAt: now },
				{ orderId: order.id, amount: "235", expectedAt: now },
			],
		});
		await service.generate(userId, input);
		const financial = (await service.read(userId, input))?.sources;
		expect(financial).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					kind: "quote",
					id: quote.id,
					transaction: "DRAFT 350 EUR v1",
				}),
				expect.objectContaining({
					kind: "order",
					id: order.id,
					transaction: "DRAFT 310 EUR",
				}),
				expect.objectContaining({
					kind: "payment",
					id: order.id,
					transaction: "75 EUR",
				}),
			]),
		);
		expect(financial).toHaveLength(3);
	} finally {
		if (previousUrl === undefined) delete process.env.AGENT_URL;
		else process.env.AGENT_URL = previousUrl;
		if (previousSecret === undefined) delete process.env.AGENT_BRIDGE_SECRET;
		else process.env.AGENT_BRIDGE_SECRET = previousSecret;
		bridge.stop(true);
	}
}, 30000);
