import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { Prisma, PrismaClient } from "@crm/db";

test("demo seed reuses explicit records, allocates numbers once and refuses ambiguous identities", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned database required");
	const require = createRequire(
		new URL("../../../packages/db/package.json", import.meta.url),
	);
	const { PrismaPg } = require("@prisma/adapter-pg");
	const log: Prisma.LogDefinition[] = [];
	const raw = new PrismaClient({
		adapter: new PrismaPg({ connectionString: address.toString() }),
		log,
	});
	const seed = () =>
		spawnSync(
			process.execPath,
			[
				"-e",
				"globalThis.fetch=async()=>new Response(null,{status:404});await import('./prisma/seed.ts');",
			],
			{
				cwd: new URL("../../../packages/db/", import.meta.url),
				windowsHide: true,
				encoding: "utf8",
				timeout: 120000,
				env: {
					...process.env,
					BLOB_READ_WRITE_TOKEN: "",
					MAIL_SENDING_ENABLED: "false",
					GOOGLE_CLIENT_ID: "",
					GOOGLE_CLIENT_SECRET: "",
				},
			},
		);
	try {
		expect(await raw.company.count()).toBe(0);
		expect(seed().status).toBe(0);
		const companies = await raw.company.findMany({
			select: { id: true, domain: true, name: true, customerNumber: true },
			orderBy: { id: "asc" },
		});
		const contacts = await raw.contact.findMany({
			select: { id: true, email: true, companyId: true, ownerId: true },
			orderBy: { id: "asc" },
		});
		expect(companies.length).toBeGreaterThan(0);
		expect(contacts.length).toBeGreaterThan(0);
		expect(
			new Set(companies.map((company) => company.customerNumber)).size,
		).toBe(companies.length);
		expect(
			companies.every((company) => /^\d+$/.test(company.customerNumber ?? "")),
		).toBe(true);
		const counter = (
			await raw.customerNumberSequence.findUniqueOrThrow({
				where: { id: "workspace" },
			})
		).value.toString();
		expect(counter).toBe(String(companies.length));
		expect(seed().status).toBe(0);
		expect(
			await raw.company.findMany({
				select: { id: true, domain: true, name: true, customerNumber: true },
				orderBy: { id: "asc" },
			}),
		).toEqual(companies);
		expect(
			await raw.contact.findMany({
				select: { id: true, email: true, companyId: true, ownerId: true },
				orderBy: { id: "asc" },
			}),
		).toEqual(contacts);
		expect(
			(
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: "workspace" },
				})
			).value.toString(),
		).toBe(counter);
		const company = companies[0];
		const contact = contacts[0];
		if (!company?.domain || !contact?.email)
			throw Error("Seeded identities required");

		const duplicateCompany = await raw.company.create({
			data: { name: "Owned ambiguous company", domain: company.domain },
		});
		const failedDomain = seed();
		expect(failedDomain.status).toBe(1);
		expect(failedDomain.stderr).toContain("Seed domain is ambiguous");
		expect(await raw.company.count()).toBe(companies.length + 1);
		expect(
			(
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: "workspace" },
				})
			).value.toString(),
		).toBe(counter);
		await raw.company.delete({ where: { id: duplicateCompany.id } });

		const duplicateContact = await raw.contact.create({
			data: {
				firstName: "Owned ambiguous contact",
				email: contact.email,
				companyId: contact.companyId,
			},
		});
		const failedEmail = seed();
		expect(failedEmail.status).toBe(1);
		expect(failedEmail.stderr).toContain("Seed email is ambiguous");
		expect(await raw.contact.count()).toBe(contacts.length + 1);
		expect(
			(
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: "workspace" },
				})
			).value.toString(),
		).toBe(counter);
		await raw.contact.delete({ where: { id: duplicateContact.id } });
	} finally {
		await raw.$disconnect();
	}
}, 120000);
