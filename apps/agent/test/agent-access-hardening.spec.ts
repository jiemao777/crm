import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { db } from "@crm/db";
import crmChannel from "../agent/channels/crm";
import { APP_AUTH } from "../agent/lib/app-auth";
import { sessionContext } from "../agent/lib/session-context";
import * as tasks from "../agent/lib/tasks";
import enrichCompany from "../agent/tools/enrich_company";
import fetchContactPhoto from "../agent/tools/fetch_contact_photo";
import scheduleRecheck from "../agent/tools/schedule_recheck";
import writeWorkspaceProfile from "../agent/tools/write_workspace_profile";

const principal = {
	authenticator: "crm-app",
	principalId: "rep",
	principalType: "user",
};
const session = { auth: { current: principal } };
const member = { role: "member", userId: "rep" };

const restorePrisma: (() => void)[] = [];

afterEach(() => {
	mock.restore();
	for (const restore of restorePrisma.splice(0).reverse()) restore();
});

function spyOnPrisma<T extends object, K extends keyof T>(target: T, key: K) {
	const original = target[key];
	const spy = spyOn(target, key as never);
	Reflect.set(target, key, spy);
	restorePrisma.push(() => {
		Reflect.set(target, key, original);
	});
	return spy;
}

function mockMembership() {
	spyOnPrisma(db.user, "findUnique").mockResolvedValue({
		disabledAt: null,
	} as never);
	spyOnPrisma(db.member, "findUnique").mockResolvedValue(member as never);
}

test("user preambles pass contact, company and deal queries through the record read scopes", async () => {
	mockMembership();
	spyOnPrisma(db.accessPolicy, "findUnique").mockResolvedValue({
		enabled: true,
	} as never);
	spyOnPrisma(db.accessMember, "findUnique").mockResolvedValue(null);
	spyOnPrisma(db.accessRole, "findMany").mockResolvedValue([]);
	spyOnPrisma(db.organization, "findUnique").mockResolvedValue(null);
	spyOnPrisma(db.workspaceProfile, "findUnique").mockResolvedValue(null);
	spyOnPrisma(db.appSetting, "findUnique").mockResolvedValue({
		aiEnabled: false,
	} as never);

	const denied = { id: { in: [] } };
	const privateName = "Restricted CRM record";
	const contact = spyOnPrisma(db.contact, "findUnique").mockImplementation(
		({ where }) =>
			Promise.resolve(
				JSON.stringify(where.AND ?? []).includes(JSON.stringify(denied))
					? null
					: { firstName: privateName, deals: [], _count: {} },
			) as never,
	);
	const company = spyOnPrisma(db.company, "findUnique").mockImplementation(
		({ where }) =>
			Promise.resolve(
				JSON.stringify(where.AND ?? []).includes(JSON.stringify(denied))
					? null
					: { name: privateName, contacts: [], deals: [], _count: {} },
			) as never,
	);
	const deal = spyOnPrisma(db.deal, "findUnique").mockImplementation(
		({ where }) =>
			Promise.resolve(
				JSON.stringify(where.AND ?? []).includes(JSON.stringify(denied))
					? null
					: { name: privateName, contacts: [] },
			) as never,
	);

	for (const key of ["contactId", "companyId", "dealId"]) {
		const context = await sessionContext({
			auth: {
				current: { ...principal, attributes: { [key]: "out-of-scope" } },
			},
		});
		expect(context.markdown).not.toContain(privateName);
		expect(context.markdown).not.toContain("out-of-scope");
		expect(context.focus).toEqual({});
	}
	expect(contact).toHaveBeenCalledTimes(1);
	expect(company).toHaveBeenCalledTimes(1);
	expect(deal).toHaveBeenCalledTimes(1);

	const dispatched = await sessionContext({
		auth: {
			current: {
				...APP_AUTH,
				attributes: {
					taskKind: "research-company",
					companyId: "system-target",
				},
			},
		},
	});
	expect(dispatched.markdown).toContain(privateName);
	expect(dispatched.focus).toEqual({ companyId: "system-target" });
});

test("workspace profile writes require an admin or a dispatched profile task", async () => {
	mockMembership();
	const identity = spyOnPrisma(db.organization, "findUnique").mockResolvedValue(
		null,
	);
	spyOnPrisma(db.workspaceProfile, "findUnique").mockResolvedValue(null);
	const input = {
		narrative: "A workspace description that is long enough to save.",
	};

	await expect(
		writeWorkspaceProfile.execute(input, { session } as never),
	).rejects.toThrow("Only workspace owners and admins");
	await expect(
		writeWorkspaceProfile.execute(input, {
			session: {
				auth: {
					current: {
						...principal,
						attributes: { taskId: "fake", taskKind: "workspace-profile" },
					},
				},
			},
		} as never),
	).rejects.toThrow("Only workspace owners and admins");
	expect(identity).not.toHaveBeenCalled();

	await writeWorkspaceProfile.execute(input, {
		session: {
			auth: {
				current: {
					...APP_AUTH,
					attributes: { taskId: "profile-task", taskKind: "workspace-profile" },
				},
			},
		},
	} as never);
	expect(identity).toHaveBeenCalledTimes(1);
});

test("company enrichment, contact photos and rechecks reject users who lost record access", async () => {
	spyOnPrisma(db, "$queryRaw").mockResolvedValue([{ available: false }]);
	spyOnPrisma(db.user, "findUnique").mockResolvedValue(null);
	spyOnPrisma(db.member, "findUnique").mockResolvedValue(null);
	const company = spyOnPrisma(db.company, "findUnique");
	const contact = spyOnPrisma(db.contact, "findUnique");
	const schedule = spyOn(tasks, "scheduleTask");

	const reason = "Check for a change in role.";
	for (const call of [
		() =>
			enrichCompany.execute({ companyId: "company", fresh: false }, {
				session,
			} as never),
		() =>
			fetchContactPhoto.execute({ contactId: "contact", force: false }, {
				session,
			} as never),
		() =>
			scheduleRecheck.execute(
				{ contactId: "contact", days: 7, reason, budget: 4 },
				{ session } as never,
			),
	]) {
		await expect(call()).rejects.toThrow("当前用户已失去此记录的操作权限");
	}
	expect(company).not.toHaveBeenCalled();
	expect(contact).not.toHaveBeenCalled();
	expect(schedule).not.toHaveBeenCalled();
});

test("rechecks preserve the initiating user", async () => {
	mockMembership();
	spyOnPrisma(db, "$queryRaw").mockResolvedValue([{ available: false }]);
	spyOnPrisma(db.contact, "findUnique").mockResolvedValue({
		ownerId: "rep",
	} as never);
	spyOnPrisma(db.accessPolicy, "findUnique").mockResolvedValue(null);
	const schedule = spyOn(tasks, "scheduleTask").mockResolvedValue({
		id: "recheck",
	});
	await scheduleRecheck.execute(
		{
			contactId: "contact",
			days: 7,
			reason: "Check for a change in role.",
			budget: 4,
		},
		{ session } as never,
	);
	expect(schedule).toHaveBeenCalledWith(
		expect.objectContaining({ userId: "rep" }),
	);
});

test("CRM bridge rejects missing, short and same-length incorrect credentials", async () => {
	const route = crmChannel.routes?.find(
		(entry) => entry.path === "/internal/crm/mail-assist-status",
	);
	if (route?.transport !== "http") throw new Error("Missing CRM status route");
	const original = process.env.AGENT_BRIDGE_SECRET;
	process.env.AGENT_BRIDGE_SECRET = "bridge-unit-key";
	spyOnPrisma(db.appSetting, "findUnique").mockResolvedValue({
		aiEnabled: false,
	} as never);
	try {
		for (const authorization of [
			"",
			"Bearer short",
			"Bearer bridge-unit-bad",
		]) {
			const request = new Request(
				"http://agent.test/internal/crm/mail-assist-status",
				{
					headers: { authorization },
				},
			);
			expect((await route.handler(request, {} as never)).status).toBe(401);
		}
		const request = new Request(
			"http://agent.test/internal/crm/mail-assist-status",
			{
				headers: { authorization: "Bearer bridge-unit-key" },
			},
		);
		expect((await route.handler(request, {} as never)).status).toBe(200);
	} finally {
		if (original === undefined) delete process.env.AGENT_BRIDGE_SECRET;
		else process.env.AGENT_BRIDGE_SECRET = original;
	}
});
