import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { customerFollowTaskTarget } from "@crm/db/customer-follow-task-contracts";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { CustomerBusinessTypesService } from "../src/companies/customer-business-types.service";
import { customerFollowTaskTargetWhere } from "../src/companies/customer-follow-task-query";
import { CustomerFollowTaskSettingsService } from "../src/companies/customer-follow-task-settings.service";
import { CustomerMailReplyTaskSettingsService } from "../src/companies/customer-mail-reply-task-settings.service";

test("task type dictionaries validate IDs, match customers and protect scalar and collection rule references", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned disposable database required");
	const userId = `business-type-${randomUUID()}`;
	await db.user.create({
		data: {
			id: userId,
			name: "Owned dictionary user",
			email: `${userId}@example.test`,
		},
	});
	await ensureWorkspaceMembership(userId);
	await db.member.update({
		where: { organizationId_userId: { organizationId: WORKSPACE_ID, userId } },
		data: { role: "owner" },
	});
	const dictionary = new CustomerBusinessTypesService(
		db,
		new AccessService(db),
	);
	const follow = new CustomerFollowTaskSettingsService(db);
	const mail = new CustomerMailReplyTaskSettingsService(db);
	const first = await dictionary.save(userId, {
		mode: "create",
		name: "分销商",
		position: 2,
	});
	const second = await dictionary.save(userId, {
		mode: "create",
		name: "批发商",
		position: 1,
	});
	expect(
		(await follow.options(userId)).businessTypes.map((entry) => entry.id),
	).toEqual([second.id, first.id]);
	expect(
		(await mail.options(userId)).businessTypes.map((entry) => entry.name),
	).toEqual(["批发商", "分销商"]);
	const target = (
		operator: "eq" | "in" | "is_empty",
		value: string | null,
		values?: string[],
	) =>
		customerFollowTaskTarget.parse({
			mode: "AND",
			conditions: [
				{
					field: "businessTypeId",
					operator,
					value,
					...(values ? { values } : {}),
				},
			],
		});
	const common = {
		mode: "create" as const,
		name: "Owned dictionary rule",
		description: "",
		enabled: false,
		executors: { mode: "MEMBER" as const, memberIds: [userId] },
	};
	const followInput = {
		...common,
		taskType: "FOLLOW_CUSTOMER" as const,
		days: 30,
		reminderDays: 3,
		target: target("eq", first.id),
	};
	const mailInput = {
		...common,
		taskType: "REPLY_EMAIL" as const,
		deadline: { hours: 12, minutes: 0 },
		reminderMinutes: 30,
		filterAutoReplies: false,
		effectiveTime: {
			timeZone: "UTC",
			weekdays: [1],
			start: "00:00",
			end: "23:59",
		},
		target: target("in", null, [first.id, second.id]),
	};
	const followRule = await follow.save(userId, followInput);
	const mailRule = await mail.save(userId, mailInput);
	expect(followRule.target).toEqual(followInput.target);
	expect(mailRule.target).toEqual(mailInput.target);
	await expect(
		dictionary.delete(userId, { id: first.id, version: first.version }),
	).rejects.toThrow("任务规则");
	await expect(
		dictionary.delete(userId, { id: second.id, version: second.version }),
	).rejects.toThrow("任务规则");
	await expect(
		follow.save(userId, {
			...followInput,
			target: target("eq", "missing-type"),
		}),
	).rejects.toThrow("客户类型已删除");
	await expect(
		mail.save(userId, {
			...mailInput,
			target: target("in", null, [first.id, "missing-type"]),
		}),
	).rejects.toThrow("客户类型已删除");
	const unrelated = await dictionary.save(userId, {
		mode: "create",
		name: "未引用类型",
		position: 3,
	});
	await dictionary.delete(userId, {
		id: unrelated.id,
		version: unrelated.version,
	});
	expect(
		await db.customerBusinessType.count({ where: { id: unrelated.id } }),
	).toBe(0);
	const companies = await Promise.all(
		[first.id, second.id, null].map((businessTypeId) =>
			db.company.create({
				data: {
					name: "Owned dictionary customer",
					ownerId: userId,
					businessTypeId,
				},
			}),
		),
	);
	const ids = companies.map((company) => company.id);
	const matches = async (raw: unknown) =>
		(
			await db.company.findMany({
				where: {
					AND: [{ id: { in: ids } }, customerFollowTaskTargetWhere(raw)],
				},
				select: { id: true },
				orderBy: { id: "asc" },
			})
		)
			.map((company) => company.id)
			.sort();
	expect(await matches(target("eq", first.id))).toEqual(ids.slice(0, 1));
	expect(await matches(target("in", null, [first.id, second.id]))).toEqual(
		ids.slice(0, 2).sort(),
	);
	expect(await matches(target("is_empty", null))).toEqual(ids.slice(2, 3));
	expect(
		await matches({
			mode: "AND",
			conditions: [
				{ field: "businessTypeId", operator: "is_not_empty", value: null },
			],
		}),
	).toEqual(ids.slice(0, 2).sort());
	expect(
		await matches({
			mode: "AND",
			conditions: [{ field: "customerType", operator: "eq", value: "LEAD" }],
		}),
	).toEqual(ids.sort());
	expect(
		customerFollowTaskTarget.safeParse({
			mode: "AND",
			conditions: [
				{ field: "businessTypeId", operator: "contains", value: first.id },
			],
		}).success,
	).toBe(false);
	await follow.delete(userId, {
		id: followRule.id,
		version: followRule.version,
	});
	await expect(
		dictionary.delete(userId, { id: first.id, version: first.version }),
	).rejects.toThrow();
	await mail.delete(userId, { id: mailRule.id, version: mailRule.version });
	await db.company.deleteMany({ where: { id: { in: ids } } });
	await dictionary.delete(userId, { id: first.id, version: first.version });
	await dictionary.delete(userId, { id: second.id, version: second.version });
	expect(await db.customerBusinessType.count()).toBe(0);
	await expect(follow.save(userId, followInput)).rejects.toThrow(
		"客户类型已删除",
	);
}, 120000);
