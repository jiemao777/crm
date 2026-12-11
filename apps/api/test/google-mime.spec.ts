import { describe, expect, it } from "bun:test";
import {
	buildReplyReferences,
	decodeBase64Url,
	formatHeaderMessageId,
	type GmailPart,
	header,
	messageReplyReferences,
	normaliseMessageId,
	plainTextBody,
	rootMessageId,
	snippetOf,
	stripHtml,
	stripQuotedHistory,
	type ThreadReferenceNode,
} from "../src/google/mime";

const encode = (text: string): string =>
	Buffer.from(text, "utf8")
		.toString("base64")
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");

describe("header", () => {
	const headers = [
		{ name: "Message-ID", value: "<abc@mail.acme.com>" },
		{ name: "subject", value: "Pricing" },
	];

	it("is case-insensitive", () => {
		expect(header(headers, "message-id")).toBe("<abc@mail.acme.com>");
		expect(header(headers, "SUBJECT")).toBe("Pricing");
	});

	it("returns null for an absent header", () => {
		expect(header(headers, "cc")).toBeNull();
		expect(header(undefined, "cc")).toBeNull();
	});
});

describe("decodeBase64Url", () => {
	it("decodes unpadded base64url", () => {
		expect(decodeBase64Url(encode("Hello, world"))).toBe("Hello, world");
	});

	it("survives junk without throwing", () => {
		expect(() => decodeBase64Url("!!!!")).not.toThrow();
	});
});

describe("plainTextBody", () => {
	it("prefers text/plain from a nested multipart", () => {
		const payload: GmailPart = {
			mimeType: "multipart/mixed",
			parts: [
				{
					mimeType: "multipart/alternative",
					parts: [
						{ mimeType: "text/plain", body: { data: encode("The plain one") } },
						{
							mimeType: "text/html",
							body: { data: encode("<p>The HTML one</p>") },
						},
					],
				},
			],
		};

		expect(plainTextBody(payload)).toBe("The plain one");
	});

	it("falls back to stripped HTML when there is no plain part", () => {
		const payload: GmailPart = {
			mimeType: "text/html",
			body: { data: encode("<p>Hello</p><p>World</p>") },
		};

		expect(plainTextBody(payload)).toBe("Hello\nWorld");
	});

	it("ignores attachment parts", () => {
		const payload: GmailPart = {
			mimeType: "multipart/mixed",
			parts: [
				{
					mimeType: "text/plain",
					filename: "notes.txt",
					body: { data: encode("attachment text") },
				},
				{ mimeType: "text/plain", body: { data: encode("body text") } },
			],
		};

		expect(plainTextBody(payload)).toBe("body text");
	});

	it("is empty rather than undefined for an empty payload", () => {
		expect(plainTextBody(undefined)).toBe("");
	});
});

describe("stripHtml", () => {
	it("drops style and script blocks entirely", () => {
		const html = "<style>p{color:red}</style><script>x()</script><p>Real</p>";
		expect(stripHtml(html)).toBe("Real");
	});

	it("decodes the common entities", () => {
		expect(stripHtml("<p>Tom &amp; Jerry &lt;3</p>")).toBe("Tom & Jerry <3");
	});
});

describe("stripQuotedHistory", () => {
	it("cuts a Gmail-style reply at the quote", () => {
		const body = [
			"Sounds good — Tuesday works.",
			"",
			"On Tue, 5 Aug 2025 at 14:02, Jane <jane@acme.com> wrote:",
			"> Are you free Tuesday?",
		].join("\n");

		expect(stripQuotedHistory(body)).toBe("Sounds good — Tuesday works.");
	});

	it("cuts an Outlook-style reply", () => {
		const body = [
			"Approved.",
			"",
			"-----Original Message-----",
			"From: Jane",
		].join("\n");

		expect(stripQuotedHistory(body)).toBe("Approved.");
	});

	it("cuts a forwarded block", () => {
		const body =
			"See below.\n\n---------- Forwarded message ---------\nFrom: X";
		expect(stripQuotedHistory(body)).toBe("See below.");
	});

	it("drops trailing quote lines when there is no marker", () => {
		expect(stripQuotedHistory("Yes.\n> earlier\n> earlier still")).toBe("Yes.");
	});

	it("preserves a contact-form inquiry beginning with From", () => {
		const body =
			"From: Buyer <buyer@example.test>\nSubject: Glassware inquiry\nMessage: Please quote 500 glasses.";
		expect(stripQuotedHistory(body)).toBe(body);
	});

	it("does not mistake a sender field inside a form for a reply", () => {
		const body =
			"New inquiry\nFrom: Buyer\nEmail: buyer@example.test\nMessage: Please send your catalog.";
		expect(stripQuotedHistory(body)).toBe(body);
	});

	it("cuts a complete Outlook reply header without a separator", () => {
		const body =
			"Approved.\n\nFrom: Buyer\nSent: Monday, 5 October 2026\nTo: Sales\nSubject: Glassware inquiry\nPrevious message.";
		expect(stripQuotedHistory(body)).toBe("Approved.");
	});

	it("preserves a forwarded-only message rather than deleting its body", () => {
		const body =
			"---------- Forwarded message ---------\nFrom: Buyer\nMessage: Please quote 500 glasses.";
		expect(stripQuotedHistory(body)).toBe(body);
	});

	it("leaves an unquoted body alone", () => {
		expect(stripQuotedHistory("Just a first message.")).toBe(
			"Just a first message.",
		);
	});
});

describe("rootMessageId", () => {
	it("takes the first entry of References — the thread root", () => {
		const headers = [
			{ name: "References", value: "<root@acme.com> <second@acme.com>" },
			{ name: "In-Reply-To", value: "<second@acme.com>" },
			{ name: "Message-ID", value: "<third@acme.com>" },
		];

		expect(rootMessageId(headers)).toBe("root@acme.com");
	});

	it("falls back to In-Reply-To when References is absent", () => {
		const headers = [
			{ name: "In-Reply-To", value: "<second@acme.com>" },
			{ name: "Message-ID", value: "<third@acme.com>" },
		];

		expect(rootMessageId(headers)).toBe("second@acme.com");
	});

	it("uses its own id when the message starts the thread", () => {
		expect(
			rootMessageId([{ name: "Message-ID", value: "<first@acme.com>" }]),
		).toBe("first@acme.com");
	});

	it("gives two mailboxes' copies of one conversation the same root", () => {
		const repA = [
			{ name: "References", value: "<root@acme.com>" },
			{ name: "Message-ID", value: "<reply-a@trycomp.ai>" },
		];
		const repB = [
			{ name: "References", value: "<root@acme.com> <reply-a@trycomp.ai>" },
			{ name: "Message-ID", value: "<reply-b@trycomp.ai>" },
		];

		expect(rootMessageId(repA)).toBe(rootMessageId(repB));
	});
});

describe("normaliseMessageId", () => {
	it("makes bracketed and bare ids the same identity", () => {
		expect(normaliseMessageId("<Abc@Acme.com>")).toBe(
			normaliseMessageId("abc@acme.com"),
		);
	});

	it("keeps a reference token stable when a mail client adds punctuation", () => {
		expect(normaliseMessageId("<root@acme.com>,")).toBe("root@acme.com");
	});
});

describe("snippetOf", () => {
	it("collapses whitespace", () => {
		expect(snippetOf("a\n\n  b")).toBe("a b");
	});

	it("truncates with an ellipsis", () => {
		expect(snippetOf("x".repeat(300))?.length).toBe(200);
		expect(snippetOf("x".repeat(300))?.endsWith("…")).toBe(true);
	});

	it("is null for an empty body", () => {
		expect(snippetOf("   ")).toBeNull();
	});
});

describe("formatHeaderMessageId", () => {
	it("preserves the original case in angle brackets", () => {
		for (const value of ["<CAJoMixed@mail.test>", "CAJoMixed@mail.test"])
			expect(formatHeaderMessageId(value)).toBe("<CAJoMixed@mail.test>");
	});
});

describe("messageReplyReferences", () => {
	it("keeps header order and case, and falls back to In-Reply-To", () => {
		expect(
			messageReplyReferences(
				"<Root@a.test>\r\n <Mid@a.test> <Root@a.test>",
				"<Mid@a.test>",
			),
		).toBe("<Root@a.test> <Mid@a.test>");
		expect(messageReplyReferences(null, "<Parent@a.test>")).toBe(
			"<Parent@a.test>",
		);
		expect(messageReplyReferences(undefined, null)).toBeNull();
	});
});

describe("buildReplyReferences", () => {
	const node = (
		id: string,
		extra: Partial<ThreadReferenceNode> = {},
	): ThreadReferenceNode => ({
		id,
		rfcMessageId: `${id}@mail.test`,
		originalRfcMessageId: `<${id.toUpperCase()}@mail.test>`,
		...extra,
	});

	it("continues the source's own header even when ancestors are not stored", () => {
		const source = node("c", {
			replyReferences: "<Root@a.test> <Mid@a.test>",
		});
		expect(buildReplyReferences(source, [source])).toBe(
			"<Root@a.test> <Mid@a.test> <C@mail.test>",
		);
	});

	it("follows proven parents and never adds an unrelated earlier message", () => {
		const unrelated = node("a");
		const parent = node("b");
		const source = node("c", { inReplyToRfcMessageId: "b@mail.test" });
		expect(buildReplyReferences(source, [unrelated, parent, source])).toBe(
			"<B@mail.test> <C@mail.test>",
		);
	});

	it("stops at an ID shared by several messages", () => {
		const source = node("c", { inReplyToRfcMessageId: "b@mail.test" });
		const copy = node("d", { originalRfcMessageId: "<B@mail.test>" });
		expect(buildReplyReferences(source, [node("b"), copy, source])).toBe(
			"<C@mail.test>",
		);
	});

	it("keeps the root and nearest ids when a thread exceeds the cap", () => {
		const nodes = Array.from({ length: 25 }, (_, i) =>
			node(`m${i}`, { replyParentId: i > 0 ? `m${i - 1}` : null }),
		);
		const source = nodes.at(-1);
		if (!source) throw new Error("Expected a source");
		const ids = buildReplyReferences(source, nodes)?.split(" ") ?? [];
		expect(ids).toHaveLength(20);
		expect(ids[0]).toBe("<M0@mail.test>");
		expect(ids[1]).toBe("<M6@mail.test>");
		expect(ids.at(-1)).toBe("<M24@mail.test>");
	});

	it("keeps the direct parent when the root would exceed the length limit", () => {
		const source = node("c", {
			replyReferences: `<${"r".repeat(3995)}@a.test>`,
		});
		expect(buildReplyReferences(source, [source])).toBe("<C@mail.test>");
	});
});
