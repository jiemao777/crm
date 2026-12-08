import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { db } from "@crm/db";
import { DIRECT_KINDS, isDirectKind, PRIORITY } from "@crm/db/agent-tasks";
import { APP_AUTH } from "../agent/lib/app-auth";
import { claimDue, MAX_ATTEMPTS } from "../agent/lib/tasks";
import dispatch from "../agent/schedules/dispatch";

const REASON = "lane-test";

const VISIBLE = { only: DIRECT_KINDS } as const;
const RESEARCH = { except: DIRECT_KINDS } as const;

async function clear() {
	await db.agentTask.deleteMany({ where: { reason: REASON } });
}

beforeEach(clear);
afterEach(clear);

async function queue(kind: string, priority: number) {
	return db.agentTask.create({
		data: {
			kind,
			reason: REASON,
			dueAt: new Date(Date.now() - 1000),
			priority,
			budget: 2,
		},
		select: { id: true },
	});
}

describe("dispatch lanes", () => {
	it("dispatches only OCR and retires only exhausted OCR leases with automatic tasks off", async () => {
		const previous = process.env.AGENT_BACKGROUND_TASKS_ENABLED;
		process.env.AGENT_BACKGROUND_TASKS_ENABLED = "false";
		try {
			const ocr = await queue("pdf-ocr", 0);
			const exhaustedOcr = await queue("pdf-ocr", 0);
			const exhaustedResearch = await queue("identify", 0);
			await db.agentTask.updateMany({
				where: { id: { in: [exhaustedOcr.id, exhaustedResearch.id] } },
				data: { attempts: MAX_ATTEMPTS },
			});
			const other = await Promise.all(
				[
					"identify",
					"mail-intake",
					"inquiry-intelligence",
					"company-profile",
					"brand",
					"portrait",
				].map((kind) => queue(kind, 10)),
			);
			const pending: Promise<unknown>[] = [];
			await dispatch.run({
				appAuth: APP_AUTH,
				waitUntil: (work) => pending.push(work),
				to: () => {
					throw new Error("Unexpected Agent session");
				},
			});
			await Promise.all(pending);
			const rows = await db.agentTask.findMany({ where: { reason: REASON } });
			expect(rows.find((row) => row.id === ocr.id)).toMatchObject({
				attempts: 1,
				outcome: "OCR_UNAVAILABLE",
				finishedAt: expect.any(Date),
			});
			expect(rows.find((row) => row.id === exhaustedOcr.id)).toMatchObject({
				attempts: MAX_ATTEMPTS,
				outcome: "OCR_FAILED",
				finishedAt: expect.any(Date),
			});
			for (const { id } of [...other, exhaustedResearch]) {
				expect(rows.find((row) => row.id === id)).toMatchObject({
					attempts: id === exhaustedResearch.id ? MAX_ATTEMPTS : 0,
					startedAt: null,
					leasedUntil: null,
					finishedAt: null,
				});
			}
		} finally {
			if (previous === undefined)
				delete process.env.AGENT_BACKGROUND_TASKS_ENABLED;
			else process.env.AGENT_BACKGROUND_TASKS_ENABLED = previous;
		}
	});

	it("keeps a logo out of the research lane and a brief out of the visible one", async () => {
		const brand = await queue("brand", PRIORITY.brand);
		const profile = await queue("company-profile", PRIORITY.companyProfile);

		const visible = await claimDue(10, VISIBLE);
		const research = await claimDue(10, RESEARCH);

		const visibleIds = visible.map((t) => t.id);
		const researchIds = research.map((t) => t.id);

		expect(visibleIds).toContain(brand.id);
		expect(visibleIds).not.toContain(profile.id);

		expect(researchIds).toContain(profile.id);
		expect(researchIds).not.toContain(brand.id);
	});

	it("a logo is never starved by a queue full of research", async () => {
		for (let i = 0; i < 30; i += 1) {
			await queue("identify", PRIORITY.identify);
		}

		const brand = await queue("brand", PRIORITY.brand);

		const visible = await claimDue(5, VISIBLE);

		expect(visible.map((t) => t.id)).toContain(brand.id);
	});

	it("takes the visible work in priority order", async () => {
		const portrait = await queue("portrait", PRIORITY.portrait);
		const brand = await queue("brand", PRIORITY.brand);

		const claimed = await claimDue(10, VISIBLE);
		const ordered = claimed
			.filter((t) => t.id === brand.id || t.id === portrait.id)
			.map((t) => t.id);

		expect(ordered).toEqual([brand.id, portrait.id]);
	});

	it("sends the who-are-we pass to the research lane, ahead of the contacts", async () => {
		const identify = await queue("identify", PRIORITY.identify);
		const us = await queue("workspace-profile", PRIORITY.workspace);

		const visible = await claimDue(10, VISIBLE);
		const research = await claimDue(10, RESEARCH);

		expect(visible.map((t) => t.id)).not.toContain(us.id);

		const ordered = research
			.filter((t) => t.id === us.id || t.id === identify.id)
			.map((t) => t.id);

		expect(ordered).toEqual([us.id, identify.id]);
	});

	it("leases the two lanes independently", async () => {
		const brand = await queue("brand", PRIORITY.brand);

		await claimDue(10, VISIBLE);
		const again = await claimDue(10, RESEARCH);

		expect(again.map((t) => t.id)).not.toContain(brand.id);
	});
});

describe("kind vocabulary", () => {
	it("agrees on which kinds skip the model", () => {
		expect(isDirectKind("brand")).toBe(true);
		expect(isDirectKind("portrait")).toBe(true);
		expect(isDirectKind("company-profile")).toBe(false);
		expect(isDirectKind("identify")).toBe(false);
		expect(isDirectKind("workspace-profile")).toBe(false);
	});

	it("puts what a rep sees first above what they have to click for", () => {
		expect(PRIORITY.brand).toBeGreaterThan(PRIORITY.requested);
		expect(PRIORITY.portrait).toBeGreaterThan(PRIORITY.requested);
		expect(PRIORITY.requested).toBeGreaterThan(PRIORITY.companyProfile);
		expect(PRIORITY.companyProfile).toBeGreaterThan(PRIORITY.recheck);
	});
});
