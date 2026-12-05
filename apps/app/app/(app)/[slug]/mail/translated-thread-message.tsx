"use client";

import {
	MAIL_TRANSLATION_LANGUAGES,
	type MailTranslationLanguage,
} from "@crm/db/mail-translation";
import { Button } from "@crm/ui/components/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { ThreadMessage } from "@crm/ui/components/thread-message";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@crm/ui/components/tooltip";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronRight, Languages, LoaderCircle } from "lucide-react";
import { type ComponentProps, useRef, useState } from "react";
import { useTRPC } from "@/lib/trpc/client";

export function TranslatedThreadMessage(
	props: ComponentProps<typeof ThreadMessage> & {
		messageId: string;
		subordinateId?: string;
	},
) {
	const trpc = useTRPC();
	const settings = useQuery(trpc.settings.mailTranslation.queryOptions());
	const ai = useQuery(trpc.settings.aiStatus.queryOptions());
	const mode =
		settings.data?.mode === "ai" && ai.data?.enabled === false
			? "browser"
			: (settings.data?.mode ?? "browser");
	return (
		<TranslationSession
			key={`${props.subordinateId ?? "own"}:${props.messageId}:${mode}`}
			mode={mode}
			{...props}
		/>
	);
}

function TranslationSession({
	messageId,
	subordinateId,
	mode,
	...props
}: ComponentProps<typeof ThreadMessage> & {
	messageId: string;
	subordinateId?: string;
	mode: "browser" | "machine" | "ai";
}) {
	const trpc = useTRPC();
	const [language, setLanguage] = useState<MailTranslationLanguage>("zh");
	const [showTranslation, setShowTranslation] = useState(false);
	const generation = useRef(0);
	const translation = useMutation(trpc.google.readMailAssist.mutationOptions());
	const result = showTranslation ? translation.data : undefined;
	const translate = async () => {
		if (result) {
			setShowTranslation(false);
			return;
		}
		if (translation.data && translation.variables?.language === language) {
			setShowTranslation(true);
			return;
		}
		const current = ++generation.current;
		try {
			await translation.mutateAsync({
				messageId,
				subordinateId,
				action: "translate",
				language,
			});
			if (current === generation.current) setShowTranslation(true);
		} catch {
			setShowTranslation(false);
		}
	};
	return (
		<ThreadMessage
			{...props}
			body={result?.body ?? props.body}
			html={result ? (result.html ?? null) : props.html}
			beforeBody={
				<>
					{mode === "browser" ? (
						<div data-slot="mail-translation-bar" data-mode="browser">
							<Tooltip>
								<TooltipTrigger asChild>
									<Button variant="ghost" size="icon-xs" asChild>
										<a
											href={`/api/mail/messages/${encodeURIComponent(messageId)}/browser-translate${subordinateId ? `?subordinateId=${encodeURIComponent(subordinateId)}` : ""}`}
											target="_blank"
											rel="noopener noreferrer"
											aria-label="在浏览器中打开邮件"
										>
											<Languages />
										</a>
									</Button>
								</TooltipTrigger>
								<TooltipContent>
									在浏览器中打开邮件，再用浏览器菜单翻译页面
								</TooltipContent>
							</Tooltip>
						</div>
					) : mode === "machine" ? (
						<div data-slot="mail-translation-bar">
							<span>机器翻译暂未接入，请联系管理员切换翻译方式。</span>
						</div>
					) : (
						<div
							data-slot="mail-translation-bar"
							aria-busy={translation.isPending}
						>
							<span>源语言（自动识别）</span>
							<ChevronRight />
							<Select
								value={language}
								onValueChange={(value) => {
									const option = MAIL_TRANSLATION_LANGUAGES.find(
										(item) => item.value === value,
									);
									if (!option) return;
									setLanguage(option.value);
								}}
							>
								<SelectTrigger
									aria-label="翻译目标语言"
									disabled={translation.isPending}
								>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{MAIL_TRANSLATION_LANGUAGES.map((item) => (
										<SelectItem key={item.value} value={item.value}>
											{item.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<Button
								variant="ghost"
								size="sm"
								disabled={translation.isPending}
								onClick={translate}
							>
								{translation.isPending ? (
									<>
										<LoaderCircle className="animate-spin" />
										正在翻译…
									</>
								) : result ? (
									"显示原文"
								) : (
									"翻译邮件"
								)}
							</Button>
						</div>
					)}
					{translation.error ? (
						<p role="alert">{translation.error.message}</p>
					) : null}
				</>
			}
		/>
	);
}
