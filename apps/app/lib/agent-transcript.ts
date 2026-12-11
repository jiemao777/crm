import type { Interaction } from "eve/events";
import type { EveMessage, EveMessagePart } from "eve/react";

type ToolPart = Extract<EveMessagePart, { type: "tool" }>;

export type TranscriptItem =
	| { kind: "said"; id: string; mine: boolean; text: string }
	| { kind: "file"; id: string; filename: string; mediaType: string }
	| {
			kind: "did";
			id: string;
			label: string;
			tone: Tone;
			pending: boolean;
			sources: Source[];
	  };

export type Tone = "neutral" | "success" | "warning";

export type Source = {
	url: string;
	title: string;
	network: "linkedin" | "github" | "web";
};

const VERBS: Record<string, string> = {
	read_crm_history: "Read our emails and meetings with them",
	read_company_history: "Read everything we have on the company",
	read_deal_history: "Read the deal and where it has been",
	search_crm: "Looked the record up in the CRM",
	resolve_linkedin_profile: "Searched for their LinkedIn profile",
	get_linkedin_profile: "Read a LinkedIn profile",
	get_contact_work_history: "Read their work history",
	fetch_contact_photo: "Fetched their profile picture",
	find_contact_socials: "Searched for their other profiles",
	set_contact_socials: "Checked a profile against the account itself",
	identify_contact: "Put a name to the address",
	record_fact: "Recorded what it found",
	write_brief: "Wrote the background",
	write_workspace_profile: "Wrote up who we are",
	research_person: "Researched them on the web",
	research_company: "Read the company's site",
	enrich_company: "Looked up the company",
	schedule_recheck: "Decided when to look again",
	record_job_change: "Raised a job change",
	list_outstanding_work: "Looked for outstanding work",
	create_company: "Created a customer",
	update_company: "更新公司资料",
	create_customer_segment: "Saved a customer segment",
	file_mail_thread: "Filed an email thread",
	propose_customer_filing: "Suggested a customer to file this email under",
	write_inquiry_intelligence: "Scored the inquiry and refreshed its forecast",

	load_skill: "Read its instructions for this",
	web_search: "Searched the web",
	web_fetch: "Read a web page",
	todo: "Updated its plan",
	ask_question: "Asked a question",
	agent: "Handed part of the job to a helper",
	connection_search: "Looked for a tool it could use",
	bash: "Ran a command",
	read_file: "Read a file",
	write_file: "Wrote a file",
	glob: "Looked for files",
	grep: "Searched inside the files",
};

function humanise(tool: string): string {
	const words = tool.replace(/_/g, " ");
	return words.charAt(0).toUpperCase() + words.slice(1);
}

export type TranscriptMessage = {
	id: string;
	mine: boolean;
	items: TranscriptItem[];
};

export function toTranscript(
	messages: readonly EveMessage[],
): TranscriptMessage[] {
	return messages
		.map((message) => ({
			id: message.id,
			mine: message.role === "user",
			items: message.parts.flatMap((part, index): TranscriptItem[] => {
				const id = partId(message.id, part, index);
				if (part.type === "file") {
					return [
						{
							kind: "file",
							id,
							filename: part.filename ?? "Attachment",
							mediaType: part.mediaType,
						},
					];
				}

				if (part.type === "text") {
					const text = part.text.trim();
					if (!text) return [];
					return [{ kind: "said", id, mine: message.role === "user", text }];
				}

				if (part.type === "tool") {
					if (part.hidden || part.kind === "control") return [];
					return [
						{
							kind: "did",
							id,
							label: describe(part),
							tone: outcomeTone(part),
							pending:
								part.state === "streaming" ||
								part.state === "requested" ||
								part.state === "running",
							sources: sourcesOf(part),
						},
					];
				}

				return [];
			}),
		}))
		.filter((message) => message.items.length > 0);
}

function partId(
	messageId: string,
	part: EveMessagePart,
	index: number,
): string {
	if (part.type === "tool") return `${messageId}:${part.callId}`;
	if ((part.type === "text" || part.type === "reasoning") && part.id)
		return `${messageId}:${part.id}`;
	return `${messageId}:${index}`;
}

export function toolName(part: ToolPart): string {
	return part.name;
}

export const TOOL_VERBS = VERBS;

export function describe(part: ToolPart): string {
	const tool = toolName(part);
	const verb = VERBS[tool] ?? humanise(tool);
	const reason = output(part)?.reason;

	return typeof reason === "string" ? `${verb} — ${reason}` : verb;
}

export function outcomeTone(part: ToolPart): Tone {
	if (part.state === "failed" || part.state === "rejected") return "warning";

	const result = output(part);
	if (!result) return "neutral";

	if (result.applied === true || result.written === true) return "success";
	if (result.stored === false || result.written === false) return "warning";

	return "neutral";
}

export function sourcesOf(part: ToolPart): Source[] {
	const result = output(part);
	if (!result) return [];

	const urls = new Set<string>();
	for (const key of ["sourceUrl", "profileUrl", "url"]) {
		const value = result[key];
		if (typeof value === "string" && /^https?:\/\//.test(value)) {
			urls.add(value);
		}
	}

	return [...urls].map((url) => {
		const title = hostOf(url);
		return {
			url,
			title,
			network: title.includes("linkedin")
				? ("linkedin" as const)
				: title.includes("github")
					? ("github" as const)
					: ("web" as const),
		};
	});
}

export type PendingInput = { request: Interaction; toolName: string };

export function pendingInputs(messages: readonly EveMessage[]): PendingInput[] {
	const inputs: PendingInput[] = [];
	for (let index = messages.length - 1; index >= 0; index--) {
		for (const part of messages[index]?.parts ?? []) {
			const request =
				part.type === "tool"
					? part.interaction
					: part.type === "interaction"
						? part
						: undefined;
			if (
				request?.status !== "open" ||
				request.answer !== undefined ||
				request.request.kind === "sign-in"
			)
				continue;
			inputs.push({
				request,
				toolName: part.type === "tool" ? part.name : (request.call?.name ?? ""),
			});
		}
	}

	return inputs;
}

export function pendingQuestion(messages: readonly EveMessage[]) {
	return pendingInputs(messages)[0]?.request ?? null;
}

function output(part: ToolPart): Record<string, unknown> | null {
	return part.output && typeof part.output === "object"
		? (part.output as Record<string, unknown>)
		: null;
}

function hostOf(url: string): string {
	try {
		return new URL(url).hostname.replace(/^www\./, "");
	} catch {
		return url;
	}
}

export const NEW_THREAD = "new";

export function resolveThread<T extends { id: string }>({
	conversations,
	fromUrl,
	landedOn,
}: {
	conversations: readonly T[];
	fromUrl: string | null;
	landedOn: string | null;
}): { openId: string | null; current: T | null } {
	const openId = fromUrl ?? landedOn;

	if (!openId || openId === NEW_THREAD) return { openId, current: null };

	return {
		openId,
		current: conversations.find((row) => row.id === openId) ?? null,
	};
}
