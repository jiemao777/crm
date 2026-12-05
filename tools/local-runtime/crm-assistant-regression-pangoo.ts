import assert from "node:assert/strict";
import type { BrowserContext, Page } from "playwright-core";
import type { Db } from "../../packages/db/src/client";
import { fixtureTransactionTimeout } from "./crm-assistant-regression-db";

export async function verifyDisabledMail(
	context: BrowserContext,
	base: string,
) {
	const response = await context.request.get(
		`${base}/api/trpc/google.mailRuntime`,
		{ maxRedirects: 0 },
	);
	assert(response.ok(), "Unable to read the Pangoo mail runtime");
	assert.equal(
		(await response.json()).result?.data?.sendingEnabled,
		false,
		"This regression requires server-side sending to be disabled",
	);
}

export async function installReviewCapabilities(
	page: Page,
	base: string,
	account: { id: string; email: string },
) {
	await page.route("**/api/trpc/**", async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		const methods = decodeURIComponent(
			url.pathname.slice("/api/trpc/".length),
		).split(",");
		const runtime = methods.includes("google.mailRuntime");
		const mailboxes = methods.includes("mailAccounts.list");
		if (
			request.method() !== "GET" ||
			url.origin !== base ||
			(!runtime && !mailboxes)
		)
			return route.fallback();
		const response = await route.fetch({ maxRedirects: 0 });
		if (!response.ok()) return route.fulfill({ response });
		const adjust = (_key: string, value: unknown) => {
			if (!value || typeof value !== "object") return value;
			if (
				runtime &&
				"aiAvailable" in value &&
				"sendingEnabled" in value &&
				value.sendingEnabled === false
			)
				return { ...value, sendingEnabled: true };
			if (
				mailboxes &&
				"id" in value &&
				value.id === account.id &&
				"owned" in value &&
				value.owned === true &&
				"email" in value &&
				value.email === account.email &&
				"canSend" in value &&
				value.canSend === false
			)
				return { ...value, canSend: true };
			return value;
		};
		const original = await response.text();
		const body = original
			.split("\n")
			.map((line) =>
				line.trim() ? JSON.stringify(JSON.parse(line, adjust)) : line,
			)
			.join("\n");
		await route.fulfill({ response, body });
	});
}

export async function createPangooCustomers(
	db: Db,
	ownerId: string,
	marker: string,
) {
	const company = {
		id: `${marker}-a`,
		name: "Aster Sample Packaging",
		ownerId,
		description: null,
		productInterest: "Amber glass jars with cork lids",
	};
	const customerMailCompany = {
		id: `${marker}-b`,
		name: "Cedar Sample Trading",
		ownerId,
	};
	const recipient = {
		id: `${marker}-c`,
		name: "Juniper Sample Supplies",
		ownerId,
		email: `buyer+${marker}@example.test`,
	};
	await db.company.createMany({
		data: [company, customerMailCompany, recipient],
	});
	return {
		company,
		customerMailCompany,
		addressed: [
			{
				id: recipient.id,
				name: recipient.name,
				ownerId,
				expectedRecipient: recipient.email,
			},
		],
	};
}

export async function removePangooCustomers(
	db: Db,
	customers: Awaited<ReturnType<typeof createPangooCustomers>>,
) {
	const rows = [
		customers.company,
		customers.customerMailCompany,
		...customers.addressed,
	];
	await db.$transaction(async (tx) => {
		const removed = await tx.company.deleteMany({
			where: {
				OR: rows.map(({ id, ownerId, name }) => ({ id, ownerId, name })),
				activities: { none: {} },
				contacts: { none: {} },
				deals: { none: {} },
				emailThreads: { none: {} },
			},
		});
		assert.equal(
			removed.count,
			rows.length,
			"A temporary customer acquired unrelated data; preserving it for review",
		);
	}, { timeout: fixtureTransactionTimeout });
}
