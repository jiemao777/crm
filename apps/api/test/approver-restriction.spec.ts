import { expect, it } from "bun:test";
import {
	allowedApprovers,
	assertMayApprove,
	mayApprove,
	restrictedSubmitters,
} from "../src/access/approver-restriction";

const rows = [{ approverId: "huan", submitterIds: ["cindy"] }];

const db = {
	approverRestriction: {
		findMany: async ({ where }: { where: { approverId: { in: string[] } } }) =>
			rows.filter((row) => where.approverId.in.includes(row.approverId)),
	},
} as never;

const restrictions = new Map([["huan", ["cindy"]]]);

it("restricted approver may only approve listed submitters", () => {
	expect(mayApprove(restrictions, "huan", "cindy")).toBe(true);
	expect(mayApprove(restrictions, "huan", "anna")).toBe(false);
	expect(mayApprove(restrictions, "huan", null)).toBe(false);
});

it("unrestricted approver keeps existing behaviour", () => {
	expect(mayApprove(restrictions, "cindy", "anna")).toBe(true);
	expect(mayApprove(restrictions, "cindy", null)).toBe(true);
});

it("approver choices are filtered for the submitter", async () => {
	const approvers = [
		{ id: "cindy", name: "Cindy" },
		{ id: "huan", name: "欢" },
	];
	expect(
		(await allowedApprovers(db, approvers, "anna")).map(({ id }) => id),
	).toEqual(["cindy"]);
	expect(
		(await allowedApprovers(db, approvers, "cindy")).map(({ id }) => id),
	).toEqual(["cindy", "huan"]);
});

it("submit and review reject a restricted approver for other submitters", async () => {
	await expect(assertMayApprove(db, ["huan"], "anna")).rejects.toThrow(
		"所选审批人只能审批指定提交人的单据",
	);
	await expect(assertMayApprove(db, ["cindy", null], "anna")).resolves.toBe(
		undefined,
	);
	await expect(assertMayApprove(db, ["huan"], "cindy")).resolves.toBe(
		undefined,
	);
});

it("reads the submitter list of one approver", async () => {
	expect(await restrictedSubmitters(db, "huan")).toEqual(["cindy"]);
	expect(await restrictedSubmitters(db, "cindy")).toBeNull();
});
