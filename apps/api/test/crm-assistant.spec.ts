import { describe, expect, it, mock } from "bun:test";
import type { MailAssistService } from "../src/agent/mail-assist.service";
import {
	assistantPolishInput,
	CrmAssistantService,
	verifyAdvice,
} from "../src/google/crm-assistant.service";

function setup({
	canReply = true,
	companyId = "customer",
	description = null,
	productInterest = "Amber jars",
}: {
	canReply?: boolean;
	companyId?: string | null;
	description?: string | null;
	productInterest?: string | null;
} = {}) {
	const date = "2026-11-19T12:00:00.000Z";
	const selected = {
		id: "selected",
		direction: "INBOUND",
		sentAt: date,
		fromName: "Demo buyer",
		fromEmail: "buyer@example.test",
		subject: "Selected email",
		body: "Please quote 317 sample jars.",
	};
	const thread = mock(async () => ({
		canReply,
		company: companyId ? { id: companyId } : null,
		messages: [{ ...selected, id: "newer", body: "Different email" }, selected],
	}));
	const timeline = mock(async () => ({
		entries: [
			{
				type: "EMAIL",
				occurredAt: date,
				subject: "Sample inquiry",
				body: "Buyer requested 317 sample jars.",
			},
		],
	}));
	const preview = mock(
		async (
			_input: Parameters<MailAssistService["preview"]>[0],
		): ReturnType<MailAssistService["preview"]> => ({
			body: "Editable draft",
			subject: "Sample jars",
			needsReview: true,
		}),
	);
	const dependencies = [
		{ $queryRaw: async () => [] },
		{ assert: async () => ({}), requestContext: async () => null },
		{ thread },
		{
			byId: async (id: string) => ({
				id,
				name: "Demo customer",
				description,
				productInterest,
				primaryContact: {
					firstName: "Casey",
					lastName: "Sample",
					email: "casey@example.test",
				},
			}),
		},
		{ timeline },
		{ preview },
	] as unknown as ConstructorParameters<typeof CrmAssistantService>;
	return {
		assistant: new CrmAssistantService(...dependencies),
		preview,
		thread,
		timeline,
	};
}

const mailSource = {
	kind: "mail",
	threadId: "thread",
	messageId: "selected",
	mailboxAccountId: "account",
} as const;
const draftOptions = { instruction: "", language: "en" } as const;
const customerAdvice = {
	task: "advice",
	source: { kind: "company", companyId: "customer" },
} as const;
const customerAdviceDraft = {
	...customerAdvice,
	...draftOptions,
	expectedCompanyId: "customer",
	expectedMessageId: null,
};

describe("CRM assistant drafts", () => {
	it("shows only quotes that exist in the selected sources and moves unsupported suggestions to review", () => {
		const result = verifyAdvice(
			{
				recommendations: [
					{
						suggestion: "Check carton dimensions",
						evidence: [
							{
								sourceId: "mail",
								quote: "Please provide the carton dimensions.",
							},
						],
					},
					{
						suggestion: "Confirm the claimed price",
						evidence: [{ sourceId: "mail", quote: "The price was $50." }],
					},
					{
						suggestion: "Check the alleged delivery date",
						evidence: [
							{
								sourceId: "another-mail",
								quote: "Please provide the carton dimensions.",
							},
						],
					},
				],
				toConfirm: ["Delivery date"],
			},
			[
				{
					id: "mail",
					label: "Current inquiry",
					at: null,
					text: "Please provide the carton dimensions.",
				},
			],
		);
		expect(result).toEqual({
			recommendations: [
				{
					suggestion: "Check carton dimensions",
					evidence: [
						{
							sourceId: "mail",
							label: "Current inquiry",
							at: null,
							quote: "Please provide the carton dimensions.",
						},
					],
				},
			],
			toConfirm: [
				"Delivery date",
				"Confirm the claimed price",
				"Check the alleged delivery date",
			],
		});
	});

	it("anchors a default reply to the explicitly selected readable message without adding user instructions", async () => {
		const { assistant, preview, thread } = setup();
		const options = { task: "reply", source: mailSource } as const;
		expect((await assistant.context(options, "actor")).mail?.id).toBe(
			"selected",
		);
		const draft = await assistant.draft(
			{
				...options,
				...draftOptions,
				expectedMessageId: "selected",
				expectedCompanyId: null,
			},
			"actor",
		);
		expect(draft.body).toBe("Editable draft");
		expect(thread).toHaveBeenLastCalledWith("thread", "actor", "account");
		expect(preview.mock.calls[0]?.[0]).toMatchObject({
			action: "reply",
			instruction: "",
			body: "",
			context: expect.stringContaining("Please quote 317 sample jars."),
		});
	});

	it("requires supporting material for customer advice and checks it again before generation", async () => {
		const { assistant, preview, timeline } = setup({ productInterest: null });
		timeline.mockResolvedValueOnce({
			entries: [
				{ type: "EMAIL", occurredAt: "", subject: "Title only", body: "  " },
			],
		});
		await expect(assistant.context(customerAdvice, "actor")).rejects.toThrow(
			"没有可读的沟通记录或客户资料",
		);
		expect((await assistant.context(customerAdvice, "actor")).company?.id).toBe(
			"customer",
		);
		timeline.mockResolvedValueOnce({ entries: [] });
		await expect(assistant.draft(customerAdviceDraft, "actor")).rejects.toThrow(
			"没有可读的沟通记录或客户资料",
		);
		expect(preview).not.toHaveBeenCalled();
	});

	it("uses the readable customer history and verifies literal quotes against the matching record", async () => {
		const { assistant, preview, timeline } = setup({ productInterest: null });
		const occurredAt = "2026-11-19T12:00:00.000Z";
		const request = "客户要求提供 482 个绿色陶瓷杯的外盒尺寸。";
		const snippet = "Could you quote 317 amber glass jars?";
		timeline.mockResolvedValueOnce({
			entries: [
				{ type: "EMAIL", occurredAt, subject: "沟通记录", body: request },
				{ type: "EMAIL", occurredAt, subject: "Imported mail", body: snippet },
			],
		});
		preview.mockResolvedValueOnce({
			body: "",
			subject: "",
			needsReview: true,
			advice: {
				recommendations: [
					{
						suggestion: "核实两个询价的产品与报价",
						evidence: [
							{ sourceId: "activity-1", quote: request },
							{ sourceId: "activity-2", quote: snippet },
						],
					},
					{
						suggestion: "核实是否存在第三条询价",
						evidence: [
							{ sourceId: "activity-2", quote: "962 insulated tumblers" },
						],
					},
				],
				toConfirm: ["单价和交期"],
			},
		});
		const result = await assistant.draft(customerAdviceDraft, "actor");
		expect(timeline).toHaveBeenCalledWith(
			{ companyId: "customer", filter: "history", limit: 5 },
			"actor",
		);
		expect(preview.mock.calls[0]?.[0]).toMatchObject({
			action: "advice",
			instruction: "",
			usageUserId: "actor",
		});
		expect(JSON.parse(preview.mock.calls[0]?.[0].context ?? "[]")).toEqual([
			{ id: "activity-1", label: "沟通记录", at: occurredAt, text: request },
			{
				id: "activity-2",
				label: "Imported mail",
				at: occurredAt,
				text: snippet,
			},
		]);
		expect(result.advice).toEqual({
			recommendations: [
				{
					suggestion: "核实两个询价的产品与报价",
					evidence: [
						{
							sourceId: "activity-1",
							label: "沟通记录",
							at: occurredAt,
							quote: request,
						},
						{
							sourceId: "activity-2",
							label: "Imported mail",
							at: occurredAt,
							quote: snippet,
						},
					],
				},
			],
			toConfirm: ["单价和交期", "核实是否存在第三条询价"],
		});
	});

	it("permits customer advice grounded in a readable profile when there is no communication", async () => {
		const { assistant, preview, timeline } = setup({
			description: "Homeware distributor",
		});
		timeline.mockResolvedValue({ entries: [] });
		expect((await assistant.context(customerAdvice, "actor")).company?.id).toBe(
			"customer",
		);
		preview.mockResolvedValueOnce({
			body: "",
			subject: "",
			needsReview: true,
			advice: {
				recommendations: [
					{
						suggestion: "Check which glass jar sizes the distributor stocks",
						evidence: [{ sourceId: "product-interest", quote: "Amber jars" }],
					},
				],
				toConfirm: ["Sizes and quantity"],
			},
		});
		const result = await assistant.draft(customerAdviceDraft, "actor");
		expect(JSON.parse(preview.mock.calls[0]?.[0].context ?? "[]")).toEqual([
			{
				id: "description",
				label: "Demo customer · 客户简介",
				at: null,
				text: "Homeware distributor",
			},
			{
				id: "product-interest",
				label: "Demo customer · 产品意向",
				at: null,
				text: "Amber jars",
			},
		]);
		expect(result.advice?.recommendations[0]?.evidence[0]?.quote).toBe(
			"Amber jars",
		);
	});

	it("supplies source-backed customer advice when a blank-instruction response is empty", async () => {
		const { assistant, preview, timeline } = setup();
		const occurredAt = "2026-11-19T12:00:00.000Z";
		const request = "客户要求提供绿色陶瓷杯的外盒尺寸。";
		const pending = "双方尚未确认单价和交期。";
		timeline.mockResolvedValueOnce({
			entries: [
				{ type: "EMAIL", occurredAt, subject: "询价", body: request + pending },
			],
		});
		preview.mockResolvedValueOnce({
			body: "",
			subject: "",
			needsReview: true,
			advice: { recommendations: [], toConfirm: [] },
		});
		const result = await assistant.draft(
			{ ...customerAdviceDraft, language: "zh" },
			"actor",
		);
		expect(result.advice?.recommendations[0]?.evidence).toEqual([
			{ sourceId: "activity-1", label: "询价", at: occurredAt, quote: request },
		]);
		expect(result.advice?.toConfirm).toEqual([pending]);
	});

	it("retains grounded recommendations and restores only explicitly pending customer terms", async () => {
		const { assistant, preview, timeline } = setup({ productInterest: null });
		const occurredAt = "2026-11-19T12:00:00.000Z";
		const request = "The buyer requests carton dimensions.";
		const pending = "The delivery date has not been confirmed.";
		timeline.mockResolvedValueOnce({
			entries: [
				{
					type: "EMAIL",
					occurredAt,
					subject: "Quote status",
					body: `${request} The price has been confirmed. ${pending}`,
				},
			],
		});
		preview.mockResolvedValueOnce({
			body: "",
			subject: "",
			needsReview: true,
			advice: {
				recommendations: [
					{
						suggestion: "Check carton dimensions",
						evidence: [{ sourceId: "activity-1", quote: request }],
					},
				],
				toConfirm: [],
			},
		});
		const result = await assistant.draft(customerAdviceDraft, "actor");
		expect(
			result.advice?.recommendations.map(({ suggestion }) => suggestion),
		).toEqual(["Check carton dimensions"]);
		expect(result.advice?.toConfirm).toEqual([pending]);
	});

	it("stops before generation when the selected mail disappears or changes", async () => {
		const { assistant, preview } = setup();
		await expect(
			assistant.draft(
				{
					task: "reply",
					source: { ...mailSource, messageId: undefined },
					...draftOptions,
					expectedMessageId: "selected",
					expectedCompanyId: null,
				},
				"actor",
			),
		).rejects.toThrow("来源已变化");
		await expect(
			assistant.context(
				{ task: "reply", source: { ...mailSource, messageId: "missing" } },
				"actor",
			),
		).rejects.toThrow("找不到选中的邮件");
		expect(preview).not.toHaveBeenCalled();
	});

	it("does not pass a legacy greeting-only response through as an editable draft", async () => {
		const { assistant, preview } = setup();
		preview.mockImplementationOnce(async () => ({
			body: "Hello Casey,",
			subject: "",
			needsReview: true,
		}));
		await expect(
			assistant.draft(
				{
					task: "reply",
					source: mailSource,
					...draftOptions,
					expectedMessageId: "selected",
					expectedCompanyId: null,
				},
				"actor",
			),
		).rejects.toThrow("AI 没有返回完整草稿");
		expect(preview).toHaveBeenCalledTimes(1);
	});

	it("rejects replies from a read-only mailbox and follow-ups with no customer", async () => {
		const { assistant, preview } = setup({ canReply: false, companyId: null });
		await expect(
			assistant.context({ task: "reply", source: mailSource }, "actor"),
		).rejects.toThrow("当前邮箱没有回复权限");
		await expect(
			assistant.context({ task: "followup", source: mailSource }, "actor"),
		).rejects.toThrow("这封邮件未关联客户");
		expect(preview).not.toHaveBeenCalled();
	});

	it("generates a follow-up from the selected customer's readable history", async () => {
		const { assistant, preview, timeline } = setup();
		const selection = {
			task: "followup",
			source: { kind: "company", companyId: "customer" },
		} as const;
		expect((await assistant.context(selection, "actor")).company?.id).toBe(
			"customer",
		);
		const draft = await assistant.draft(
			{
				...selection,
				...draftOptions,
				expectedMessageId: null,
				expectedCompanyId: "customer",
			},
			"actor",
		);
		expect(draft.company).toEqual({ id: "customer", name: "Demo customer" });
		expect(timeline).toHaveBeenCalledWith(
			{ companyId: "customer", filter: "notes", limit: 5 },
			"actor",
		);
		expect(preview.mock.calls[0]?.[0]).toMatchObject({
			action: "followup",
			instruction: "",
			context: expect.stringContaining("317 sample jars"),
		});
	});

	it("prompts when a customer has no readable communication and rechecks before generation", async () => {
		const { assistant, preview, timeline } = setup();
		const selection = {
			task: "followup",
			source: { kind: "company", companyId: "customer" },
		} as const;
		timeline.mockResolvedValueOnce({ entries: [] });
		await expect(assistant.context(selection, "actor")).rejects.toThrow(
			"没有可读的沟通记录",
		);
		expect((await assistant.context(selection, "actor")).company?.id).toBe(
			"customer",
		);
		timeline.mockResolvedValueOnce({ entries: [] });
		await expect(
			assistant.draft(
				{
					...selection,
					...draftOptions,
					expectedMessageId: null,
					expectedCompanyId: "customer",
				},
				"actor",
			),
		).rejects.toThrow("没有可读的沟通记录");
		expect(preview).not.toHaveBeenCalled();
	});

	it("creates a new mail draft from the selected readable email without requiring reply privileges", async () => {
		const { assistant, preview } = setup({ canReply: false });
		const draft = await assistant.draft(
			{
				task: "mail",
				source: mailSource,
				...draftOptions,
				expectedMessageId: "selected",
				expectedCompanyId: null,
			},
			"actor",
		);
		expect(draft).toMatchObject({
			recipients: [{ email: "buyer@example.test", name: "Demo buyer" }],
			mail: { id: "selected" },
			subject: "Sample jars",
			body: "Editable draft",
		});
		expect(preview.mock.calls[0]?.[0]).toMatchObject({
			action: "mail",
			context: expect.stringContaining("Please quote 317 sample jars."),
			usageUserId: "actor",
		});
	});

	it("uses customer product details and the visible primary contact for a new email", async () => {
		const { assistant, preview } = setup();
		const draft = await assistant.draft(
			{
				task: "mail",
				source: { kind: "company", companyId: "customer" },
				...draftOptions,
				expectedMessageId: null,
				expectedCompanyId: "customer",
			},
			"actor",
		);
		expect(draft.recipients).toEqual([
			{ email: "casey@example.test", name: "Casey Sample" },
		]);
		expect(
			JSON.parse(preview.mock.calls[0]?.[0].context ?? "{}").company,
		).toEqual({
			name: "Demo customer",
			primaryContact: "Casey Sample",
			productInterest: "Amber jars",
		});
	});

	it("rejects empty polish input and sends only the original text for on-demand polishing", async () => {
		const { assistant, preview, thread, timeline } = setup();
		expect(assistantPolishInput.safeParse({ text: "   " }).success).toBe(false);
		const original = "We have priced 317 jars but cannot confirm delivery.";
		expect(await assistant.polish({ text: original }, "actor")).toEqual({
			body: "Editable draft",
		});
		expect(preview.mock.calls[0]?.[0]).toMatchObject({
			action: "polish",
			body: original,
			context: "",
			usageUserId: "actor",
		});
		expect(thread).not.toHaveBeenCalled();
		expect(timeline).not.toHaveBeenCalled();
	});
});
