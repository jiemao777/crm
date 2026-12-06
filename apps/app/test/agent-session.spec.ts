import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import type { ClientSessionState, SessionStreamEvent } from "eve/client";
import { recordCopy, recordFilter, recordHeader } from "../lib/agent-record";
import {
	archivedEvents,
	classify,
	composerState,
	eventsOf,
} from "../lib/agent-session";

const NOW = Date.parse("2026-08-01T12:00:00.000Z");
const AT = "2026-08-01T12:00:00.000Z";

const event = (
	line: number,
	type: string,
	data: Record<string, unknown> = {},
	at: string = AT,
): SessionStreamEvent =>
	({
		type,
		data,
		meta: { at, endOfLine: true, position: { line, index: 0 } },
	}) as unknown as SessionStreamEvent;

const started = event(0, "session.started");
const turnStarted = (at: string = AT) =>
	event(1, "turn.started", { turnId: "t1" }, at);
const turnSettled = (outcome: string) =>
	event(2, "turn.settled", { turnId: "t1", outcome });

const session: ClientSessionState = { sessionId: "ses_1", streamIndex: 3 };

describe("classify", () => {
	it("is ready once every turn has settled", () => {
		expect(
			classify([started, turnStarted(), turnSettled("completed")], NOW),
		).toBe("ready");
		expect(
			classify([started, turnStarted(), turnSettled("cancelled")], NOW),
		).toBe("ready");
		expect(classify([started], NOW)).toBe("ready");
	});

	it("knows an ended session cannot be continued", () => {
		expect(
			classify(
				[
					started,
					turnStarted(),
					turnSettled("completed"),
					event(3, "session.ended", { outcome: "completed" }),
				],
				NOW,
			),
		).toBe("ended");
	});

	it("reads a turn still running as working", () => {
		expect(
			classify([started, turnStarted("2026-08-01T11:59:30.000Z")], NOW),
		).toBe("working");
	});

	it("retires a turn that went quiet", () => {
		expect(
			classify([started, turnStarted("2026-08-01T11:50:00.000Z")], NOW),
		).toBe("ended");
	});
});

describe("archivedEvents", () => {
	it("passes v27 archive rows through in order", () => {
		const rows = [started, turnStarted()];
		expect(archivedEvents(rows)).toEqual(rows);
	});

	it("converts a legacy v26 archive", () => {
		const converted = archivedEvents([
			{
				type: "session.started",
				data: {},
				meta: { id: "e0", at: AT },
			},
		]);
		expect(converted[0]?.type).toBe("session.started");
		expect(converted[0]?.meta.position.line).toBe(0);
	});

	it("shows nothing rather than failing on an unreadable archive", () => {
		expect(
			archivedEvents([{ type: "turn.completed", data: {}, meta: {} }]),
		).toEqual([]);
		expect(archivedEvents([])).toEqual([]);
	});
});

describe("the composer", () => {
	it("takes input on a settled thread, and on one not started yet", () => {
		expect(
			composerState({ status: "ready", session, events: [] }, false),
		).toEqual({
			locked: false,
			ended: false,
		});
		expect(composerState({ status: "new" }, false)).toEqual({
			locked: false,
			ended: false,
		});
		expect(composerState(undefined, false)).toEqual({
			locked: false,
			ended: false,
		});
	});

	it("holds input while a turn is in flight, from either side", () => {
		expect(
			composerState({ status: "ready", session, events: [] }, true).locked,
		).toBe(true);
		expect(
			composerState({ status: "working", session, events: [] }, false),
		).toEqual({ locked: true, ended: false });
	});

	it("says an ended thread is ended rather than merely busy", () => {
		expect(
			composerState({ status: "ended", session, events: [] }, false),
		).toEqual({ locked: true, ended: true });
	});

	it("lets somebody type when the agent could not be reached", () => {
		expect(composerState({ status: "offline", events: [] }, false)).toEqual({
			locked: false,
			ended: false,
		});
	});
});

describe("eventsOf", () => {
	it("renders the transcript in every state that has one", () => {
		const events = [started];

		expect(eventsOf({ status: "offline", events })).toEqual(events);
		expect(eventsOf({ status: "ended", session, events })).toEqual(events);
		expect(eventsOf({ status: "new" })).toEqual([]);
		expect(eventsOf(undefined)).toEqual([]);
	});
});

describe("record context", () => {
	it("asks about the thing you are actually looking at", () => {
		expect(recordCopy("contact").title).toBe("Ask about this person");
		expect(recordCopy("company").title).toBe("Ask about this company");
		expect(recordCopy("deal").title).toBe("Ask about this deal");
	});

	it("offers questions that suit the record", () => {
		expect(recordCopy("company").suggestions.join(" ")).not.toContain("person");
		expect(recordCopy("deal").suggestions.join(" ")).not.toContain("person");
		expect(recordCopy("contact").suggestions[0]).toBe("Who is this person?");
	});

	it("tells the agent which record it is on", () => {
		expect(recordHeader({ kind: "contact", id: "c1" })).toEqual({
			"x-crm-contact": "c1",
		});
		expect(recordHeader({ kind: "company", id: "co1" })).toEqual({
			"x-crm-company": "co1",
		});
		expect(recordHeader({ kind: "deal", id: "d1" })).toEqual({
			"x-crm-deal": "d1",
		});
	});

	it("files a conversation under one record and no other", () => {
		expect(recordFilter({ kind: "deal", id: "d1" })).toEqual({ dealId: "d1" });
		expect(Object.keys(recordFilter({ kind: "company", id: "co1" }))).toEqual([
			"companyId",
		]);
	});
});

describe("the panel", () => {
	const source = () =>
		readFileSync(
			new URL("../components/crm/agent-panel.tsx", import.meta.url),
			"utf8",
		);
	const threadSource = () =>
		readFileSync(
			new URL("../components/crm/agent-thread.tsx", import.meta.url),
			"utf8",
		);

	it("takes its copy from the record, never from a literal", () => {
		for (const kind of ["contact", "company", "deal"] as const) {
			const copy = recordCopy(kind);
			for (const literal of [copy.title, copy.blurb, copy.placeholder]) {
				expect(source()).not.toContain(literal);
			}
		}
	});

	it("offers a way out of a thread that has ended", () => {
		expect(threadSource()).toContain('t("chat.startNew")');
		expect(threadSource()).toContain("onClick={onNewThread}");
	});
});

describe("the record sheet", () => {
	it("keeps the agent tab mounted behind the others", () => {
		for (const sheet of ["contact", "company", "deal"]) {
			const source = readFileSync(
				new URL(
					`../components/crm/record-sheet/${sheet}-sheet.tsx`,
					import.meta.url,
				),
				"utf8",
			);

			expect(source).toContain("keepMounted: true");
		}

		const sheet = readFileSync(
			new URL("../components/detail-sheet.tsx", import.meta.url),
			"utf8",
		);

		expect(sheet).toContain("tab.keepMounted && opened.has(tab.value)");
		expect(sheet).toContain("data-[state=inactive]:hidden");
	});
});
