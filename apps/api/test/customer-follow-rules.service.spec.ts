import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { CustomerFollowRulesService } from "../src/companies/customer-follow-rules.service";

test("follow rule saves preserve the other section and reject stale versions", async () => {
	const rows = new Map<
		string,
		{ section: string; events: string[]; version: number; updatedById: string }
	>();
	let audits = 0;
	const tx = {
		member: { findUnique: async () => ({ role: "owner" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		customerFollowRuleSettings: {
			findMany: async () => [...rows.values()],
			findUnique: async ({ where }: { where: { section: string } }) =>
				rows.get(where.section) ?? null,
			findUniqueOrThrow: async ({ where }: { where: { section: string } }) =>
				rows.get(where.section)!,
			create: async ({
				data,
			}: {
				data: { section: string; events: string[]; updatedById: string };
			}) => {
				const row = { ...data, version: 1 };
				rows.set(row.section, row);
				return row;
			},
			updateMany: async ({
				where,
				data,
			}: {
				where: { section: string; version: number };
				data: { events: string[]; updatedById: string };
			}) => {
				const row = rows.get(where.section);
				if (!row || row.version !== where.version) return { count: 0 };
				rows.set(where.section, {
					...row,
					events: data.events,
					updatedById: data.updatedById,
					version: row.version + 1,
				});
				return { count: 1 };
			},
		},
		accessAudit: {
			create: async () => {
				audits++;
			},
		},
	};
	const service = new CustomerFollowRulesService({
		$transaction: async (callback: (value: typeof tx) => Promise<unknown>) =>
			callback(tx),
	} as unknown as Db);
	expect(await service.read("actor")).toEqual({
		contact: null,
		followUp: null,
	});
	await service.save("actor", {
		section: "CONTACT",
		version: 1,
		events: ["refer_send_mail"],
	});
	await service.save("actor", {
		section: "FOLLOW_UP",
		version: 1,
		events: ["refer_follow_remark"],
	});
	await service.save("actor", {
		section: "CONTACT",
		version: 1,
		events: ["refer_receive_mail", "refer_send_mail"],
	});
	expect((await service.read("actor")).contact).toMatchObject({
		events: ["refer_send_mail", "refer_receive_mail"],
		version: 2,
	});
	expect((await service.read("actor")).followUp).toMatchObject({
		events: ["refer_follow_remark"],
		version: 1,
	});
	await expect(
		service.save("actor", { section: "CONTACT", version: 1, events: [] }),
	).rejects.toThrow("已变更");
	expect(audits).toBe(3);
});
