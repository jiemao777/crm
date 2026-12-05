"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Spinner } from "@crm/ui/components/spinner";
import { Textarea } from "@crm/ui/components/textarea";
import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

export type AssistOptions = {
	action: "draft" | "reply" | "polish" | "translate";
	instruction: string;
	language: "en" | "zh";
};
export type MailSuggestion = {
	subject: string;
	body: string;
	needsReview: true;
};

export function MailAssistDialog({
	available,
	disabled,
	onGenerate,
	onApply,
}: {
	available: boolean;
	disabled: boolean;
	onGenerate: (options: AssistOptions) => Promise<MailSuggestion>;
	onApply: (result: MailSuggestion) => Promise<void>;
}) {
	const trpc = useTRPC();
	const translationSettings = useQuery(
		trpc.settings.mailTranslation.queryOptions(),
	);
	const { language } = useLanguage();
	const id = useId();
	const zh = language !== "en";
	const [open, setOpen] = useState(false);
	const [options, setOptions] = useState<AssistOptions>({
		action: "draft",
		instruction: "",
		language: "en",
	});
	const [result, setResult] = useState<MailSuggestion | null>(null);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState("");
	async function generate() {
		setPending(true);
		setError("");
		setResult(null);
		try {
			setResult(await onGenerate(options));
		} catch (error) {
			setError(error instanceof Error ? error.message : String(error));
		} finally {
			setPending(false);
		}
	}
	async function apply() {
		if (!result) return;
		setPending(true);
		setError("");
		try {
			await onApply(result);
			setOpen(false);
			setResult(null);
		} catch (error) {
			setError(error instanceof Error ? error.message : String(error));
		} finally {
			setPending(false);
		}
	}
	return (
		<Dialog
			open={open}
			onOpenChange={(value) => {
				if (!pending) setOpen(value);
			}}
		>
			<DialogTrigger asChild>
				<Button
					type="button"
					variant="outline"
					disabled={disabled || !available}
					title={
						available
							? ""
							: zh
								? localizeUiText(language, "请先在设置中配置 AI")
								: "Configure AI in Settings"
					}
				>
					<Sparkles data-icon="inline-start" />
					AI {zh ? localizeUiText(language, "写信") : "assistant"}
				</Button>
			</DialogTrigger>
			<DialogContent size="wide" scrollable>
				<DialogHeader>
					<DialogTitle>
						{zh ? localizeUiText(language, "AI 邮件助手") : "AI mail assistant"}
					</DialogTitle>
					<DialogDescription>
						{zh
							? localizeUiText(
									language,
									"当前草稿会先保存，再将正文和相关邮件交给已配置的模型。请检查生成内容；应用到草稿不会发送邮件。",
								)
							: "Your draft is saved first. Its body and relevant correspondence are sent to your configured model. Review the result; applying it never sends email."}
					</DialogDescription>
				</DialogHeader>
				<FieldGroup>
					<Field>
						<FieldLabel htmlFor={`${id}-action`}>
							{zh ? localizeUiText(language, "操作") : "Action"}
						</FieldLabel>
						<Select
							value={options.action}
							disabled={pending}
							onValueChange={(value) => {
								setOptions({
									...options,
									action: value as AssistOptions["action"],
								});
								setResult(null);
							}}
						>
							<SelectTrigger id={`${id}-action`}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectGroup>
									<SelectItem value="draft">
										{zh ? localizeUiText(language, "起草") : "Draft"}
									</SelectItem>
									<SelectItem value="reply">
										{zh ? localizeUiText(language, "回复") : "Reply"}
									</SelectItem>
									<SelectItem value="polish">
										{zh ? localizeUiText(language, "润色") : "Polish"}
									</SelectItem>
									{translationSettings.data?.mode === "ai" ? (
										<SelectItem value="translate">
											{zh ? localizeUiText(language, "翻译") : "Translate"}
										</SelectItem>
									) : null}
								</SelectGroup>
							</SelectContent>
						</Select>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${id}-language`}>
							{zh ? localizeUiText(language, "输出语言") : "Language"}
						</FieldLabel>
						<Select
							value={options.language}
							disabled={pending}
							onValueChange={(value) => {
								setOptions({
									...options,
									language: value as "en" | "zh",
								});
								setResult(null);
							}}
						>
							<SelectTrigger id={`${id}-language`}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectGroup>
									<SelectItem value="en">English</SelectItem>
									<SelectItem value="zh">中文</SelectItem>
								</SelectGroup>
							</SelectContent>
						</Select>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${id}-instruction`}>
							{zh ? localizeUiText(language, "要求") : "Instructions"}
						</FieldLabel>
						<Textarea
							id={`${id}-instruction`}
							value={options.instruction}
							maxLength={2000}
							disabled={pending}
							onChange={(event) => {
								setOptions({ ...options, instruction: event.target.value });
								setResult(null);
							}}
						/>
					</Field>
					{result && (
						<>
							<Field>
								<FieldLabel htmlFor={`${id}-subject`}>
									{zh ? localizeUiText(language, "主题") : "Subject"}
								</FieldLabel>
								<Input
									id={`${id}-subject`}
									value={result.subject}
									maxLength={998}
									disabled={pending}
									onChange={(event) =>
										setResult({ ...result, subject: event.target.value })
									}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor={`${id}-body`}>
									{zh ? localizeUiText(language, "正文") : "Body"}
								</FieldLabel>
								<Textarea
									id={`${id}-body`}
									value={result.body}
									rows={8}
									maxLength={20000}
									disabled={pending}
									onChange={(event) =>
										setResult({ ...result, body: event.target.value })
									}
								/>
								<FieldDescription>
									{zh
										? localizeUiText(
												language,
												"请核对价格、日期和承诺。应用后保留签名、引用邮件和附件。",
											)
										: "Check prices, dates and commitments. Signatures, quoted correspondence and attachments are retained."}
								</FieldDescription>
							</Field>
						</>
					)}
					{error && (
						<Alert variant="destructive">
							<AlertDescription>{error}</AlertDescription>
						</Alert>
					)}
				</FieldGroup>
				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						disabled={pending}
						onClick={() => void generate()}
					>
						{pending ? (
							<Spinner data-icon="inline-start" />
						) : (
							<Sparkles data-icon="inline-start" />
						)}
						{pending
							? zh
								? localizeUiText(language, "处理中…")
								: "Working…"
							: zh
								? localizeUiText(language, "生成建议")
								: "Generate"}
					</Button>
					<Button
						type="button"
						disabled={!result || pending}
						onClick={() => void apply()}
					>
						{zh
							? localizeUiText(language, "已检查，应用到草稿")
							: "Reviewed, apply to draft"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
