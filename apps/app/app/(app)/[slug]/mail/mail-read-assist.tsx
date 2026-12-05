"use client";

import { Button } from "@crm/ui/components/button";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	ArrowLeft,
	Check,
	Copy,
	LoaderCircle,
	Maximize2,
	Minimize2,
	Send,
	Sparkles,
	X,
} from "lucide-react";
import { type FormEvent, type KeyboardEvent, useState } from "react";
import { createPortal } from "react-dom";
import { useTRPC } from "@/lib/trpc/client";

export function MailReadAssist({ messageId }: { messageId: string }) {
	const trpc = useTRPC();
	const [open, setOpen] = useState(false);
	const [expanded, setExpanded] = useState(false);
	const [question, setQuestion] = useState("");
	const [copied, setCopied] = useState(false);
	const cache = useQueryClient();
	const options = trpc.google.mailSummaryHistory.queryOptions({ messageId });
	const history = useQuery({
		...options,
		enabled: open,
		retry: false,
		refetchInterval: (query) => (query.state.data?.pending ? 1500 : false),
	});
	const save = useMutation(
		trpc.google.saveMailSummary.mutationOptions({
			onSuccess: async (data) => {
				await cache.cancelQueries({ queryKey: options.queryKey });
				cache.setQueryData(options.queryKey, data);
			},
			onError: () => cache.invalidateQueries({ queryKey: options.queryKey }),
		}),
	);
	const state = history.isError ? undefined : history.data;
	const summary = state?.result;
	const busy = save.isPending || !!state?.pending;
	const pendingQuestion =
		save.isPending && save.variables?.action === "ask"
			? save.variables.question
			: "";
	const error = history.error ?? save.error;
	const close = () => {
		setOpen(false);
		setExpanded(false);
	};
	const show = async () => {
		setOpen(true);
		const loaded = await history.refetch({ cancelRefetch: false });
		if (
			loaded.isSuccess &&
			!loaded.data.result &&
			!loaded.data.pending &&
			!save.isPending
		)
			save.mutate({
				messageId,
				action: "initial",
				revision: loaded.data.revision,
			});
	};
	const ask = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const text = question.trim();
		if (!text || busy || !summary || !state) return;
		setQuestion("");
		try {
			await save.mutateAsync({
				messageId,
				action: "ask",
				question: text,
				revision: state.revision,
			});
		} catch {
			setQuestion(text);
		}
	};
	const copy = async () => {
		if (!summary) return;
		await navigator.clipboard.writeText(summary.body);
		setCopied(true);
	};
	return (
		<>
			<Button
				data-slot="mail-ai-summary"
				variant="ghost"
				size="sm"
				onClick={show}
				aria-expanded={open}
			>
				<Sparkles />
				AI 邮件总结
			</Button>
			{open
				? createPortal(
						<aside
							data-slot="mail-summary-panel"
							data-expanded={expanded}
							aria-label="邮件总结"
							onKeyDown={(event) => {
								if (event.key === "Escape") close();
							}}
						>
							<header data-slot="mail-summary-header">
								<Button
									variant="ghost"
									size="icon-sm"
									aria-label="返回邮件"
									onClick={close}
								>
									<ArrowLeft />
								</Button>
								<strong>邮件总结</strong>
								<div data-slot="mail-summary-header-actions">
									<Button
										variant="ghost"
										size="icon-sm"
										aria-label={expanded ? "还原面板" : "展开面板"}
										onClick={() => setExpanded((value) => !value)}
									>
										{expanded ? <Minimize2 /> : <Maximize2 />}
									</Button>
									<Button
										variant="ghost"
										size="icon-sm"
										aria-label="关闭邮件总结"
										onClick={close}
									>
										<X />
									</Button>
								</div>
							</header>
							<div
								data-slot="mail-summary-conversation"
								role="log"
								aria-live="polite"
							>
								<div data-slot="mail-summary-prompt">使用AI帮我总结邮件</div>
								{(busy && !pendingQuestion) ||
								(history.isFetching && !state) ? (
									<div data-slot="mail-summary-loading" role="status">
										<LoaderCircle className="animate-spin" />
										{busy ? "正在更新邮件总结…" : "正在读取邮件总结…"}
									</div>
								) : null}
								{error || (!summary && !busy && history.isSuccess) ? (
									<div data-slot="mail-summary-error" role="alert">
										{error?.message ?? "暂无已保存的总结。"}
										{!summary ? (
											<Button
												variant="outline"
												size="sm"
												disabled={busy || history.isFetching}
												onClick={show}
											>
												重试
											</Button>
										) : null}
									</div>
								) : null}
								{summary ? (
									<article data-slot="mail-summary-result">
										<h3>
											<Sparkles />
											邮件总结
										</h3>
										{summary.summary ? (
											<>
												<section>
													<h4>邮件正文总结：</h4>
													<p>{summary.summary.message}</p>
												</section>
												<section>
													<h4>引用内容总结：</h4>
													<p>{summary.summary.quoted}</p>
												</section>
												<section>
													<h4>待跟进事项：</h4>
													<p>{summary.summary.nextActions}</p>
												</section>
											</>
										) : (
											<section>
												<h4>邮件正文总结：</h4>
												<p>{summary.body}</p>
											</section>
										)}
										<footer>
											<Button
												variant="outline"
												size="sm"
												disabled={busy}
												onClick={() => {
													setCopied(false);
													save.mutate({
														messageId,
														action: "regenerate",
														revision: state.revision,
													});
												}}
											>
												重新总结
											</Button>
											<Button
												variant="ghost"
												size="icon-sm"
												aria-label="复制邮件总结"
												onClick={copy}
											>
												{copied ? <Check /> : <Copy />}
											</Button>
											<span>内容由AI生成</span>
										</footer>
									</article>
								) : null}
								{state?.followUps.map((item) => (
									<div data-slot="mail-summary-followup" key={item.id}>
										<div data-slot="mail-summary-prompt">{item.question}</div>
										<article data-slot="mail-summary-answer">
											<p>{item.answer}</p>
											<span>内容由AI生成</span>
										</article>
									</div>
								))}
								{pendingQuestion ? (
									<div data-slot="mail-summary-followup">
										<div data-slot="mail-summary-prompt">{pendingQuestion}</div>
										<div data-slot="mail-summary-loading" role="status">
											<LoaderCircle className="animate-spin" />
											正在回答…
										</div>
									</div>
								) : null}
							</div>
							<form data-slot="mail-summary-composer" onSubmit={ask}>
								<textarea
									aria-label="请输入问题或指令"
									placeholder="请输入问题或指令"
									maxLength={1200}
									value={question}
									disabled={busy}
									onChange={(event) => setQuestion(event.target.value)}
									onKeyDown={(event: KeyboardEvent<HTMLTextAreaElement>) => {
										if (
											event.key === "Enter" &&
											!event.shiftKey &&
											!event.nativeEvent.isComposing
										) {
											event.preventDefault();
											event.currentTarget.form?.requestSubmit();
										}
									}}
								/>
								<Button
									variant="ghost"
									size="icon-sm"
									type="submit"
									aria-label="发送问题"
									disabled={!question.trim() || !summary || busy}
								>
									<Send />
								</Button>
							</form>
						</aside>,
						document.body,
					)
				: null}
		</>
	);
}
