import type { CarbonIcon } from "@crm/ui/components/icon";
import type { Language } from "@/lib/i18n-core";

export type AgentRecordKind = "contact" | "company" | "deal";

export type AgentRecord = { kind: AgentRecordKind; id: string };

type RecordCopy = {
	header: string;
	field: "contactId" | "companyId" | "dealId";
	title: string;
	blurb: string;
	placeholder: string;
	suggestions: string[];
};

const COPY: Record<AgentRecordKind, RecordCopy> = {
	contact: {
		header: "x-crm-contact",
		field: "contactId",
		title: "Ask about this person",
		blurb:
			"Every step is shown as it happens — including the leads it throws away.",
		placeholder: "Are they still there?",
		suggestions: [
			"Who is this person?",
			"Are they still there?",
			"What should I know before a call?",
		],
	},
	company: {
		header: "x-crm-company",
		field: "companyId",
		title: "Ask about this company",
		blurb:
			"It reads their site and our own history with them, and shows its working.",
		placeholder: "What do they sell?",
		suggestions: [
			"What do they do?",
			"Who do we know here?",
			"What has changed recently?",
		],
	},
	deal: {
		header: "x-crm-deal",
		field: "dealId",
		title: "Ask about this deal",
		blurb:
			"It can read the thread, the meetings and the people on both sides of it.",
		placeholder: "Where has this stalled?",
		suggestions: [
			"Where does this stand?",
			"Who else should be involved?",
			"What is the risk here?",
		],
	},
};

const CHINESE_COPY: Record<
	AgentRecordKind,
	Pick<RecordCopy, "title" | "blurb" | "placeholder" | "suggestions">
> = {
	contact: {
		title: "询问这位联系人",
		blurb: "每一步都会实时展示，包括被排除的线索。",
		placeholder: "他还在这家公司吗？",
		suggestions: [
			"这个人是谁？",
			"他还在这家公司吗？",
			"打电话前我需要了解什么？",
		],
	},
	company: {
		title: "询问这家公司",
		blurb: "会读取对方网站和我们与其往来的记录，并展示推理过程。",
		placeholder: "他们卖什么？",
		suggestions: [
			"他们做什么业务？",
			"我们在这家公司认识谁？",
			"最近有什么变化？",
		],
	},
	deal: {
		title: "询问这个商机",
		blurb: "可以读取邮件往来、会议以及双方相关人员。",
		placeholder: "卡在哪里了？",
		suggestions: ["目前进展如何？", "还应该让谁参与？", "有什么风险？"],
	},
};

export function recordCopy(
	kind: AgentRecordKind,
	language: Language = "en",
): RecordCopy {
	return language === "en"
		? COPY[kind]
		: { ...COPY[kind], ...CHINESE_COPY[kind] };
}

export function recordHeader(record: AgentRecord): Record<string, string> {
	return { [COPY[record.kind].header]: record.id };
}

export function recordFilter(record: AgentRecord): {
	contactId?: string;
	companyId?: string;
	dealId?: string;
} {
	return { [COPY[record.kind].field]: record.id };
}

export type { CarbonIcon };
