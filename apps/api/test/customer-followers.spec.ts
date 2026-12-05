import { expect, test } from "bun:test";
import {
	customerFollowers,
	customerFollowingMembersSelect,
} from "../src/companies/customer-followers";

const owner = { id: "owner", name: "Owner" };
const member = (id: string) => ({ user: { id, name: id.toUpperCase() } });

test("owner comes first, followed by sharing members in stored order", () => {
	expect(
		customerFollowers({
			poolState: "PRIVATE",
			recycled: false,
			owner,
			followingMembers: [member("b"), member("a")],
		}),
	).toEqual([owner, { id: "b", name: "B" }, { id: "a", name: "A" }]);
});

test("an owner who is also a sharing member is listed once, first", () => {
	expect(
		customerFollowers({
			poolState: "PRIVATE",
			recycled: false,
			owner,
			followingMembers: [member("a"), { user: owner }, member("b")],
		}).map((person) => person.id),
	).toEqual(["owner", "a", "b"]);
});

test("public-pool and recycled customers have no sharing members", () => {
	for (const company of [
		{ poolState: "PUBLIC", recycled: false },
		{ poolState: "PRIVATE", recycled: true },
	])
		expect(
			customerFollowers({
				...company,
				owner: null,
				followingMembers: [member("a")],
			}),
		).toEqual([]);
	expect(
		customerFollowers({
			poolState: "PRIVATE",
			recycled: true,
			owner,
			followingMembers: [member("a")],
		}),
	).toEqual([owner]);
});

test("without an owner the sharing members stand alone", () => {
	expect(
		customerFollowers({
			poolState: "PRIVATE",
			recycled: false,
			owner: null,
			followingMembers: [member("a")],
		}),
	).toEqual([{ id: "a", name: "A" }]);
});

test("members are read in creation order with the user id as tie-break", () => {
	expect(customerFollowingMembersSelect.orderBy).toEqual([
		{ createdAt: "asc" },
		{ userId: "asc" },
	]);
});
