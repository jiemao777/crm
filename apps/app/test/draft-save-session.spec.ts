import { describe, expect, it } from "bun:test";
import {
	createDraftSaveSession,
	type SavedDraftIdentity,
} from "../lib/draft-save-session";

describe("draft save session", () => {
	it("serializes edits and forwards only the last acknowledged version", async () => {
		const seen: Array<SavedDraftIdentity | null> = [];
		const session = createDraftSaveSession<string>(
			null,
			async (_body, identity) => {
				seen.push(identity);
				return { id: "draft", contentVersion: `version-${seen.length}` };
			},
		);
		await Promise.all([session.save("first"), session.save("second")]);
		expect(seen).toEqual([null, { id: "draft", contentVersion: "version-1" }]);
	});

	it("pauses queued and later edits after conflict without adopting a remote version", async () => {
		let calls = 0;
		const local = { id: "draft", contentVersion: "original" };
		const session = createDraftSaveSession<string>(
			local,
			async (_body, identity) => {
				calls++;
				expect(identity).toEqual(local);
				throw new Error("conflict");
			},
		);
		const results = await Promise.allSettled([
			session.save("my first edit"),
			session.save("my second edit"),
		]);
		expect(results.every((result) => result.status === "rejected")).toBe(true);
		await expect(session.save("still local")).rejects.toThrow("conflict");
		expect(calls).toBe(1);
		session.retry();
		await expect(session.save("explicit retry")).rejects.toThrow("conflict");
		expect(calls).toBe(2);
	});

	it("can pause after a send or delete conflict without changing the acknowledged version", async () => {
		let calls = 0;
		const session = createDraftSaveSession<string>(
			{ id: "draft", contentVersion: "original" },
			async (_body, identity) => {
				calls++;
				if (!identity) throw new Error("Missing identity");
				return identity;
			},
		);
		session.pause(new Error("send conflict"));
		await expect(session.save("my local edit")).rejects.toThrow(
			"send conflict",
		);
		expect(calls).toBe(0);
		session.retry();
		expect((await session.save("retry")).contentVersion).toBe("original");
	});

	it("recovers from a transient failure only on explicit retry", async () => {
		let calls = 0;
		const session = createDraftSaveSession<string>(
			{ id: "draft", contentVersion: "original" },
			async (body, identity) => {
				if (++calls === 1) throw new Error("offline");
				expect(body).toBe("latest local text");
				expect(identity?.contentVersion).toBe("original");
				return { id: "draft", contentVersion: "saved" };
			},
		);
		await expect(session.save("text")).rejects.toThrow("offline");
		await session.settled();
		session.retry();
		expect((await session.save("latest local text")).contentVersion).toBe(
			"saved",
		);
	});
});
