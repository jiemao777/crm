import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { hashPassword } from "better-auth/crypto";

test("cached login identity survives revocation while database session lookup rejects it immediately", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned authentication test database required");
	const id = randomUUID();
	const password = randomUUID();
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Owned auth",
			slug: "owned-auth",
			createdAt: new Date(),
		},
	});
	await db.user.create({
		data: {
			id,
			name: "Owned actor",
			email: `${id}@example.test`,
			emailVerified: true,
		},
	});
	await db.member.create({
		data: {
			id,
			userId: id,
			organizationId: WORKSPACE_ID,
			role: "member",
			createdAt: new Date(),
		},
	});
	await db.account.create({
		data: {
			id,
			accountId: id,
			userId: id,
			providerId: "credential",
			password: await hashPassword(password),
		},
	});
	const { auth } = await import("@crm/auth");
	try {
		const response = await auth.api.signInEmail({
			body: { email: `${id}@example.test`, password },
			asResponse: true,
		});
		expect(response.status).toBe(200);
		const cookie = response.headers
			.getSetCookie()
			.map((value) => value.split(";")[0])
			.join("; ");
		expect(cookie.length > 0).toBe(true);
		const headers = new Headers({ cookie });
		expect(
			(
				await auth.api.getSession({
					headers,
					query: { disableCookieCache: true },
				})
			)?.user.id,
		).toBe(id);
		await db.session.deleteMany({ where: { userId: id } });
		expect((await auth.api.getSession({ headers }))?.user.id).toBe(id);
		expect(
			await auth.api.getSession({
				headers,
				query: { disableCookieCache: true },
			}),
		).toBeNull();
		expect(await db.session.count({ where: { userId: id } })).toBe(0);
	} finally {
		await db.$disconnect();
	}
});
