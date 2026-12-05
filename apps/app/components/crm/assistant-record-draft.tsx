"use client";

import {
	insertMailQuickText,
	mailDocumentText,
	plainMailDocument,
	readMailDocument,
} from "@crm/db/mail-content";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import type { ComposeDraft } from "@/app/(app)/[slug]/mail/compose-dialog";
import { AssistantSetup } from "@/components/crm/assistant-setup";
import { assistantText } from "@/lib/assistant-tasks";
import { useLanguage } from "@/lib/i18n";
import { keyedOccurrences } from "@/lib/keyed-occurrences";
import { composeFromDraft } from "@/lib/mail-compose-draft";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";

const ComposeDialog = dynamic(() =>
	import("@/app/(app)/[slug]/mail/compose-dialog").then(
		(module) => module.ComposeDialog,
	),
);

type Selection = RouterInputs["crmAssistant"]["context"];
type ContextualDraftRequest = {
	task: Selection["task"];
	source: Selection["source"] | null;
	instruction: string;
};
export type AssistantDraftRequest =
	| ContextualDraftRequest
	| {
			task: "polish" | "settings";
			instruction: string;
	  };

export function AssistantRecordDraft({
	request,
	onClose,
}: {
	request: AssistantDraftRequest;
	onClose: () => void;
}) {
	if ("source" in request)
		return <ContextualDraft request={request} onClose={onClose} />;
	return request.task === "settings" ? (
		<AssistantSetup initialText={request.instruction} onClose={onClose} />
	) : (
		<AssistantPolish initialText={request.instruction} onClose={onClose} />
	);
}

function AssistantPolish({
	initialText,
	onClose,
}: {
	initialText: string;
	onClose: () => void;
}) {
	const { language } = useLanguage();
	const text = (zh: string, en: string, hant?: string) =>
		assistantText(language, zh, en, hant);
	const trpc = useTRPC();
	const originalId = useId();
	const revisedId = useId();
	const [original, setOriginal] = useState(initialText.slice(0, 12000));
	const [revised, setRevised] = useState<string | null>(null);
	const polish = useMutation(trpc.crmAssistant.polish.mutationOptions());

	async function copyDraft(body: string) {
		try {
			await navigator.clipboard.writeText(body);
			toast.success(
				text("已复制润色稿", "Revised text copied", "已複製潤色稿"),
			);
		} catch {
			toast.error(
				text(
					"复制失败，请手动复制。",
					"Copy failed. Select and copy the text.",
					"複製失敗，請手動複製。",
				),
			);
		}
	}

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !polish.isPending) onClose();
			}}
		>
			<DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl">
				<DialogHeader>
					<DialogTitle>
						{text("沟通润色", "Polish text", "溝通潤色")}
					</DialogTitle>
					<DialogDescription>
						{text(
							"改善措辞，保留原意、事实和承诺。请对照原文核对润色稿。",
							"Improve the wording while keeping the meaning, facts, and commitments. Compare the revision with the original.",
							"改善措辭，保留原意、事實和承諾。請對照原文核對潤色稿。",
						)}
					</DialogDescription>
				</DialogHeader>
				<div className="grid gap-4 sm:grid-cols-2">
					<Field>
						<FieldLabel htmlFor={originalId}>
							{text("原文", "Original")}
						</FieldLabel>
						<Textarea
							id={originalId}
							value={original}
							maxLength={12000}
							rows={9}
							disabled={polish.isPending}
							onChange={(event) => {
								setOriginal(event.target.value);
								setRevised(null);
								polish.reset();
							}}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor={revisedId}>
							{text("润色稿", "Revised text", "潤色稿")}
						</FieldLabel>
						<Textarea
							id={revisedId}
							value={revised ?? ""}
							rows={9}
							maxLength={20000}
							readOnly={revised === null}
							disabled={polish.isPending}
							onChange={(event) => setRevised(event.target.value)}
						/>
					</Field>
				</div>
				{polish.error ? (
					<p role="alert" className="text-sm text-destructive">
						{polish.error.message}
					</p>
				) : null}
				<DialogFooter>
					<Button
						variant="outline"
						disabled={polish.isPending}
						onClick={onClose}
					>
						{text("关闭", "Close", "關閉")}
					</Button>
					<Button
						variant={revised === null ? "default" : "outline"}
						disabled={polish.isPending || !original.trim()}
						onClick={() =>
							polish.mutate(
								{ text: original },
								{
									onSuccess: ({ body }) => setRevised(body),
								},
							)
						}
					>
						{polish.isPending
							? text("正在润色…", "Polishing…", "正在潤色…")
							: revised !== null
								? text("重新润色", "Polish again", "重新潤色")
								: text("开始润色", "Polish text", "開始潤色")}
					</Button>
					{revised !== null ? (
						<Button
							disabled={polish.isPending || !revised.trim()}
							onClick={() => void copyDraft(revised)}
						>
							{text("复制润色稿", "Copy revision", "複製潤色稿")}
						</Button>
					) : null}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function ContextualDraft({
	request,
	onClose,
}: {
	request: ContextualDraftRequest;
	onClose: () => void;
}) {
	const { language, locale } = useLanguage();
	const text = (zh: string, en: string, hant: string) =>
		assistantText(language, zh, en, hant);
	const trpc = useTRPC();
	const cache = useCrmCache();
	const instructionId = useId();
	const languageId = useId();
	const bodyId = useId();
	const subjectId = useId();
	const reply = request.task === "reply";
	const advice = request.task === "advice";
	const mail = request.task === "mail";
	const title = reply
		? text("辅助回复", "Reply assistance", "輔助回覆")
		: advice
			? text("沟通建议", "Communication advice", "溝通建議")
			: mail
				? text("邮件创作", "Compose email", "郵件創作")
				: text("写跟进", "Write follow-up", "寫跟進");
	const selection = {
		task: request.task,
		source: request.source ?? { kind: "company" as const, companyId: "" },
	};
	const context = useQuery({
		...trpc.crmAssistant.context.queryOptions(selection),
		enabled: request.source !== null,
		refetchOnWindowFocus: false,
		retry: false,
	});
	const [instruction, setInstruction] = useState(
		request.instruction.slice(0, 2000),
	);
	const [body, setBody] = useState("");
	const [subject, setSubject] = useState("");
	const [draftLanguage, setDraftLanguage] = useState<"en" | "zh">(
		reply || mail || language === "en" ? "en" : "zh",
	);
	const [generated, setGenerated] = useState<
		RouterOutputs["crmAssistant"]["draft"] | null
	>(null);
	const [compose, setCompose] = useState<ComposeDraft | null>(null);
	const [reviewing, setReviewing] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const inFlight = useRef(false);
	const generate = useMutation({
		...trpc.crmAssistant.draft.mutationOptions(),
		retry: false,
	});
	const start = useMutation(trpc.google.startCompose.mutationOptions());
	const save = useMutation(trpc.activities.create.mutationOptions());
	const target = generated ?? context.data;
	const confirming = start.isPending || save.isPending;
	const busy = generate.isPending || confirming;

	async function run(action: () => Promise<void>) {
		if (inFlight.current) return;
		inFlight.current = true;
		setError(null);
		try {
			await action();
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
		} finally {
			inFlight.current = false;
		}
	}

	function requestDraft() {
		if (!request.source || !target || reviewing) return;
		const source = request.source;
		void run(async () => {
			const draft = await generate.mutateAsync({
				task: request.task,
				source,
				instruction,
				language: draftLanguage,
				expectedMessageId: target.mail?.id ?? null,
				expectedCompanyId: target.company?.id ?? null,
			});
			setGenerated(draft);
			setSubject(draft.subject);
			setBody(draft.body);
		});
	}

	function openComposer() {
		if (!generated || !body.trim()) return;
		const messageId = generated.mail?.id;
		if (mail ? !subject.trim() : !reply || !messageId) return;
		void run(async () => {
			const result = await start.mutateAsync(
				mail
					? {
							mode: "NEW",
							initialMessage: {
								to: generated.recipients,
								subject: subject.trim(),
								body,
							},
						}
					: {
							mode: "REPLY",
							messageId,
							mailboxAccountId:
								request.source?.kind === "mail"
									? request.source.mailboxAccountId
									: undefined,
						},
			);
			const draft = composeFromDraft(result.draft);
			if (mail) setCompose(draft);
			else {
				const original = draft.editorDocument
					? readMailDocument(draft.editorDocument)
					: plainMailDocument(draft.body);
				const editorDocument = insertMailQuickText(original, body);
				setCompose({
					...draft,
					editorDocument,
					body: mailDocumentText(editorDocument),
				});
			}
			for (const notice of result.notices) toast.warning(notice);
			void cache.drafts();
		});
	}

	function confirmFollowup() {
		const companyId = generated?.company?.id;
		if (request.task !== "followup" || !reviewing || !companyId || !body.trim())
			return;
		const mailId = generated.mail?.id;
		void run(async () => {
			await save.mutateAsync({
				type: "NOTE",
				companyId,
				body: body.trim(),
				document: plainMailDocument(body.trim()),
				...(mailId ? { emailMessageIds: [mailId] } : {}),
			});
			onClose();
			void cache.activity();
			toast.success(text("跟进已保存", "Follow-up saved", "跟進已儲存"));
		});
	}

	if (compose)
		return (
			<ComposeDialog
				key={compose.draftId}
				initial={compose}
				onOpenChange={(open) => {
					if (!open) onClose();
				}}
				onSent={() => {
					void cache.google();
				}}
			/>
		);

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !confirming) onClose();
			}}
		>
			<DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
				<DialogHeader>
					<DialogTitle>
						{reviewing
							? text("确认保存跟进", "Confirm follow-up", "確認儲存跟進")
							: title}
					</DialogTitle>
					<DialogDescription>
						{advice
							? text(
									"根据当前资料提出建议，逐条展示引用依据和需要核实的事项。",
									"Get suggestions grounded in the selected record, with quotes and items to verify.",
									"根據目前資料提出建議，逐條顯示引用依據和需要核實的事項。",
								)
							: reply || mail
								? text(
										"生成后可以编辑草稿，并在邮件编辑器中核对收件人和内容。",
										"Edit the draft, then review and confirm sending in the mail composer.",
										"產生後可以編輯草稿，並在郵件編輯器中核對收件者和內容。",
									)
								: text(
										"核对并编辑草稿，再确认保存到所选客户。",
										"Review and edit the draft before saving it to the selected customer.",
										"核對並編輯草稿，再確認儲存到所選客戶。",
									)}
					</DialogDescription>
				</DialogHeader>
				{!request.source ? (
					<p>
						{text(
							"请先打开要处理的邮件或客户，再从 CRM 助手选择此任务。",
							"Open an email or customer, then choose this task in the CRM assistant.",
							"請先開啟要處理的郵件或客戶，再從 CRM 助手選擇此任務。",
						)}
					</p>
				) : null}
				{request.source && context.isPending ? (
					<p role="status">
						{text(
							"正在读取所选资料…",
							"Loading the selected record…",
							"正在讀取所選資料…",
						)}
					</p>
				) : null}
				{context.isError && !generated ? (
					<p role="alert" className="text-sm text-destructive">
						{context.error.message}
					</p>
				) : null}
				{target ? (
					<dl className="grid gap-1 rounded-md bg-muted p-3 text-sm">
						{target.company ? (
							<div>
								<dt className="font-medium">
									{text("关联客户", "Customer", "關聯客戶")}
								</dt>
								<dd className="break-words">{target.company.name}</dd>
							</div>
						) : null}
						{target.mail ? (
							<div>
								<dt className="font-medium">
									{text("参考邮件", "Source email", "參考郵件")}
								</dt>
								<dd className="break-words">
									{target.mail.subject ||
										text("无主题", "No subject", "無主旨")}
									{target.mail.sender ? ` · ${target.mail.sender}` : ""}
								</dd>
							</div>
						) : null}
						{mail ? (
							<div>
								<dt className="font-medium">
									{text("预选收件人", "Suggested recipients", "預選收件者")}
								</dt>
								<dd className="break-words">
									{target.recipients.map(({ email }) => email).join("、") ||
										text(
											"请在邮件编辑器中选择",
											"Choose in the mail composer",
											"請在郵件編輯器中選擇",
										)}
								</dd>
							</div>
						) : null}
					</dl>
				) : null}
				{target && !reviewing ? (
					<Field>
						<FieldLabel htmlFor={instructionId}>
							{text(
								"给 AI 的补充说明（可选）",
								"Instructions for AI (optional)",
								"給 AI 的補充說明（選填）",
							)}
						</FieldLabel>
						<Textarea
							id={instructionId}
							value={instruction}
							maxLength={2000}
							disabled={busy}
							onChange={(event) => setInstruction(event.target.value)}
						/>
					</Field>
				) : null}
				{target && !reviewing ? (
					<Field>
						<FieldLabel htmlFor={languageId}>
							{advice
								? text("建议语言", "Advice language", "建議語言")
								: text("草稿语言", "Draft language", "草稿語言")}
						</FieldLabel>
						<Select
							value={draftLanguage}
							disabled={busy}
							onValueChange={(value) =>
								setDraftLanguage(value === "en" ? "en" : "zh")
							}
						>
							<SelectTrigger id={languageId}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="en">English</SelectItem>
								<SelectItem value="zh">中文</SelectItem>
							</SelectContent>
						</Select>
					</Field>
				) : null}
				{generated && mail ? (
					<Field>
						<FieldLabel htmlFor={subjectId}>
							{text("邮件主题", "Email subject", "郵件主旨")}
						</FieldLabel>
						<Input
							id={subjectId}
							value={subject}
							maxLength={998}
							disabled={busy}
							onChange={(event) => setSubject(event.target.value)}
						/>
					</Field>
				) : null}
				{generated && !advice ? (
					<Field>
						<FieldLabel htmlFor={bodyId}>
							{reply
								? text("回复草稿", "Reply draft", "回覆草稿")
								: mail
									? text("邮件正文", "Email body", "郵件正文")
									: text("跟进草稿", "Follow-up draft", "跟進草稿")}
						</FieldLabel>
						<Textarea
							id={bodyId}
							value={body}
							maxLength={20000}
							readOnly={reviewing}
							disabled={busy}
							onChange={(event) => setBody(event.target.value)}
							rows={8}
						/>
					</Field>
				) : null}
				{generated?.advice ? (
					<div className="grid gap-4" aria-live="polite">
						<section className="grid gap-2">
							<h3 className="font-semibold">
								{text("建议与依据", "Advice and evidence", "建議與依據")}
							</h3>
							{generated.advice.recommendations.length ? (
								<ul className="grid gap-3">
									{keyedOccurrences(generated.advice.recommendations, (item) =>
										JSON.stringify(item),
									).map(({ key, value: { suggestion, evidence } }) => (
										<li key={key} className="grid gap-2 rounded-md border p-3">
											<p>{suggestion}</p>
											{keyedOccurrences(evidence, (item) =>
												JSON.stringify(item),
											).map(
												({ key: evidenceKey, value: { label, at, quote } }) => (
													<figure
														key={evidenceKey}
														className="border-l-2 pl-3 text-sm"
													>
														<figcaption className="text-muted-foreground">
															{label ||
																text("所选资料", "Selected record", "所選資料")}
															{at
																? ` · ${new Intl.DateTimeFormat(locale).format(new Date(at))}`
																: ""}
														</figcaption>
														<blockquote className="break-words">
															{quote}
														</blockquote>
													</figure>
												),
											)}
										</li>
									))}
								</ul>
							) : (
								<p className="text-sm text-muted-foreground">
									{text(
										"当前资料还不足以给出有依据的建议。",
										"The selected records do not yet support a recommendation.",
										"目前資料還不足以提出有依據的建議。",
									)}
								</p>
							)}
						</section>
						<section className="grid gap-2">
							<h3 className="font-semibold">
								{text("待确认", "To verify", "待確認")}
							</h3>
							{generated.advice.toConfirm.length ? (
								<ul className="list-disc space-y-1 pl-5 text-sm">
									{generated.advice.toConfirm.map((item) => (
										<li key={item}>{item}</li>
									))}
								</ul>
							) : (
								<p className="text-sm text-muted-foreground">
									{text(
										"暂无待确认事项。",
										"No items flagged for verification.",
										"暫無待確認事項。",
									)}
								</p>
							)}
						</section>
					</div>
				) : null}
				{error ? (
					<p role="alert" className="text-sm text-destructive">
						{error}
					</p>
				) : null}
				<DialogFooter>
					<Button
						variant="outline"
						disabled={confirming}
						onClick={reviewing ? () => setReviewing(false) : onClose}
					>
						{reviewing
							? text("返回编辑", "Back to editing", "返回編輯")
							: text("取消", "Cancel", "取消")}
					</Button>
					{target && !reviewing ? (
						<Button
							variant={generated ? "outline" : "default"}
							disabled={busy}
							onClick={requestDraft}
						>
							{generate.isPending
								? text("正在生成…", "Generating…", "正在產生…")
								: generated
									? text("重新生成", "Regenerate", "重新產生")
									: advice
										? text("生成建议", "Generate advice", "產生建議")
										: text("生成草稿", "Generate draft", "產生草稿")}
						</Button>
					) : null}
					{generated && (reply || mail) ? (
						<Button
							disabled={busy || !body.trim() || (mail && !subject.trim())}
							onClick={openComposer}
						>
							{text("打开邮件编辑器", "Open mail composer", "開啟郵件編輯器")}
						</Button>
					) : null}
					{generated && request.task === "followup" ? (
						<Button
							disabled={busy || !body.trim()}
							onClick={reviewing ? confirmFollowup : () => setReviewing(true)}
						>
							{reviewing
								? text("确认保存", "Confirm save", "確認儲存")
								: text("核对并保存", "Review and save", "核對並儲存")}
						</Button>
					) : null}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
