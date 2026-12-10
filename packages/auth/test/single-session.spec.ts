import { describe, expect, it, mock } from "bun:test";
import { revokeOtherSessions } from "../src/single-session";

describe("single-device session enforcement", () => {
	it("deletes all other sessions for the same user while keeping the new session", async () => {
		const deleteMany = mock(async () => ({ count: 2 }));
		await revokeOtherSessions(
			{ session: { deleteMany } },
			"user-lucy",
			"session-new",
		);
		expect(deleteMany).toHaveBeenCalledTimes(1);
		expect(deleteMany).toHaveBeenCalledWith({
			where: {
				userId: "user-lucy",
				id: { not: "session-new" },
			},
		});
	});

	it("skips deletion if userId or currentSessionId is missing", async () => {
		const deleteMany = mock(async () => ({ count: 0 }));
		await revokeOtherSessions({ session: { deleteMany } }, "", "session-new");
		await revokeOtherSessions({ session: { deleteMany } }, "user-lucy", "");
		expect(deleteMany).not.toHaveBeenCalled();
	});
});
