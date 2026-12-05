import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { mailSearchWhere } from "../src/mail/mail-search";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned party name database required");

test("sender and recipient conditions match consecutive word prefixes of addresses and display names", async () => {
	await db.user.create({
		data: {
			id: "party-owner",
			name: "Party owner",
			email: "owner@example.test",
		},
	});
	const messages: [string, string, string | null, unknown][] = [
		[
			"yulia",
			"yulia.k@buyer.example.test",
			"Yulia Kiseleva",
			[{ kind: "to", email: "owner@example.test", name: "Owner Desk" }],
		],
		[
			"sergey",
			"skiselev@trade.example.test",
			"Сергей Киселев",
			[
				{ kind: "to", email: "owner@example.test", name: "Owner Desk" },
				{ kind: "cc", email: "ops@example.test", name: "Ops Team" },
			],
		],
		[
			"outbound",
			"owner@example.test",
			"Owner Desk",
			[
				{ kind: "to", email: "anna@client.example.test", name: "Anna Petrova" },
				{ kind: "bcc", email: "hidden@example.test", name: "Hidden Partner" },
			],
		],
		[
			"source",
			"alisourcepro@service.alibaba.com",
			null,
			[{ kind: "to", email: "owner@example.test" }],
		],
		[
			"digits",
			"76kiselev@gmail.com",
			null,
			[{ kind: "to", email: "owner@example.test" }],
		],
	];
	for (const [id, from, name, recipients] of messages)
		await db.emailThread.create({
			data: {
				id: `${id}-thread`,
				rootMessageId: `${id}@example.test`,
				firstMessageAt: new Date("2026-10-12T08:00:00.000Z"),
				lastMessageAt: new Date("2026-10-12T08:00:00.000Z"),
				messageCount: 1,
				messages: {
					create: {
						id,
						rfcMessageId: `${id}@example.test`,
						direction: id === "outbound" ? "OUTBOUND" : "INBOUND",
						fromEmail: from,
						fromName: name,
						recipients: recipients as never,
						subject: id,
						sentAt: new Date("2026-10-12T08:00:00.000Z"),
						syncs: { create: { userId: "party-owner", source: "gmail" } },
					},
				},
			},
		});
	const stored = await db.emailMessage.findMany({
		orderBy: { id: "asc" },
		select: { id: true, fromSearch: true, recipientSearch: true },
	});
	expect(stored).toEqual([
		{
			id: "digits",
			fromSearch: " 76 kiselev gmail com",
			recipientSearch: " owner example test",
		},
		{
			id: "outbound",
			fromSearch: " owner example test\n owner desk",
			recipientSearch: " anna client example test\n anna petrova",
		},
		{
			id: "sergey",
			fromSearch: " skiselev trade example test\n сергей киселев",
			recipientSearch:
				" owner example test\n owner desk\n ops example test\n ops team",
		},
		{
			id: "source",
			fromSearch: " alisourcepro service alibaba com",
			recipientSearch: " owner example test",
		},
		{
			id: "yulia",
			fromSearch: " yulia k buyer example test\n yulia kiseleva",
			recipientSearch: " owner example test\n owner desk",
		},
	]);
	const found = async (input: Parameters<typeof mailSearchWhere>[0]) =>
		(
			await db.emailMessage.findMany({
				where: { AND: mailSearchWhere(input, "party-owner") },
				orderBy: { id: "asc" },
				select: { id: true },
			})
		).map((row) => row.id);
	expect(await found({ address: "Yulia Kiseleva" })).toEqual(["yulia"]);
	expect(await found({ address: "kiseleva" })).toEqual(["yulia"]);
	expect(await found({ address: "Kisel" })).toEqual(["digits", "yulia"]);
	expect(await found({ address: "Yulia Kis" })).toEqual(["yulia"]);
	expect(await found({ address: "Yul Kis" })).toEqual([]);
	expect(await found({ address: "Kiseleva Yulia" })).toEqual([]);
	expect(await found({ address: "iseleva" })).toEqual([]);
	expect(await found({ address: "iselev" })).toEqual([]);
	expect(await found({ address: "76kis" })).toEqual(["digits"]);
	expect(await found({ address: "76" })).toEqual(["digits"]);
	expect(await found({ address: "gmail com" })).toEqual(["digits"]);
	expect(await found({ address: "ail" })).toEqual([]);
	expect(await found({ address: "кисел" })).toEqual(["sergey"]);
	expect(await found({ address: "КИСЕЛЕВ" })).toEqual(["sergey"]);
	expect(await found({ from: "Yulia" })).toEqual(["yulia"]);
	expect(await found({ to: "Yulia" })).toEqual([]);
	expect(await found({ to: "anna" })).toEqual(["outbound"]);
	expect(await found({ to: "Ops Team" })).toEqual(["sergey"]);
	expect(await found({ to: "Hidden" })).toEqual([]);
	expect(await found({ address: "hidden" })).toEqual([]);
	expect(await found({ address: "sourcepro" })).toEqual([]);
	expect(await found({ address: "alibaba.com" })).toEqual(["source"]);
	expect(await found({ address: "alisou" })).toEqual(["source"]);
	expect(await found({ address: "com alibaba" })).toEqual([]);
	expect(await found({ address: "skiselev" })).toEqual(["sergey"]);
	expect(await found({ address: "%" })).toEqual([]);
	expect(await found({ to: "_" })).toEqual([]);
	expect(
		await found({ from: "Yulia", to: "Ops", addressMatch: "ALL" }),
	).toEqual([]);
	expect(
		await found({ from: "Yulia", to: "Ops", addressMatch: "ANY" }),
	).toEqual(["sergey", "yulia"]);
	await db.emailMessage.update({
		where: { id: "yulia" },
		data: {
			recipients: [
				{ kind: "cc", email: "renamed@example.test", name: "Renamed Desk" },
			],
		},
	});
	expect(
		(
			await db.emailMessage.findUniqueOrThrow({
				where: { id: "yulia" },
				select: { recipientSearch: true },
			})
		).recipientSearch,
	).toBe(" renamed example test\n renamed desk");
	await db.emailMessage.update({
		where: { id: "source" },
		data: { fromName: "Ali Source" },
	});
	expect(await found({ from: "ali sou" })).toEqual(["source"]);
	expect(await found({ to: "renamed" })).toEqual(["yulia"]);
	expect(await found({ to: "Owner Desk" })).toEqual(["sergey"]);
});
