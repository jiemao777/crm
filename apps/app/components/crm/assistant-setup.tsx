"use client";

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
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { keyedOccurrences } from "@/lib/keyed-occurrences";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

type Setup = RouterOutputs["crmAssistant"]["suggestSetup"];
type Suggestion = Setup["suggestions"][number];

function SetupDetails({ suggestion }: { suggestion: Suggestion }) {
	const workspaceUrl = useWorkspaceUrl();
	return (
		<dl className="grid gap-3 text-sm">
			<div>
				<dt className="text-muted-foreground">设置位置</dt>
				<dd>
					<a
						href={workspaceUrl(suggestion.path)}
						target="_blank"
						rel="noreferrer"
						className="text-primary underline-offset-4 hover:underline"
					>
						企业管理 / {suggestion.area}
					</a>
					{" / "}
					{suggestion.field}
				</dd>
			</div>
			<div className="grid gap-3 rounded-md bg-muted px-3 py-2 sm:grid-cols-2">
				<div>
					<dt className="text-muted-foreground">当前值</dt>
					<dd className="font-medium">{suggestion.from}</dd>
				</div>
				<div>
					<dt className="text-muted-foreground">建议值</dt>
					<dd className="font-medium">{suggestion.to}</dd>
				</div>
			</div>
			<div>
				<dt className="font-medium">建议依据</dt>
				<dd className="break-words">{suggestion.reason}</dd>
			</div>
			<div>
				<dt className="font-medium">应用后的影响</dt>
				<dd>{suggestion.impact}</dd>
			</div>
		</dl>
	);
}

export function AssistantSetup({
	initialText,
	onClose,
}: {
	initialText: string;
	onClose: () => void;
}) {
	const trpc = useTRPC();
	const cache = useQueryClient();
	const fieldId = useId();
	const [instruction, setInstruction] = useState(initialText.slice(0, 2000));
	const [review, setReview] = useState<Suggestion | null>(null);
	const suggest = useMutation(trpc.crmAssistant.suggestSetup.mutationOptions());
	const apply = useMutation(
		trpc.crmAssistant.applySetup.mutationOptions({
			onSuccess: () => {
				void cache.invalidateQueries({
					queryKey: trpc.customerDuplicate.settings.queryKey(),
				});
				void cache.invalidateQueries({
					queryKey: trpc.settings.mailTranslation.queryKey(),
				});
				toast.success("配置已应用");
				onClose();
			},
		}),
	);
	const busy = suggest.isPending || apply.isPending;
	const error = review ? apply.error : suggest.error;

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !busy) onClose();
			}}
		>
			<DialogContent size="matching" scrollable>
				<DialogHeader>
					<DialogTitle>{review ? "确认应用配置" : "智能配置"}</DialogTitle>
					<DialogDescription>
						{review
							? "请核对设置位置、改动和影响。若当前配置已变化，需要重新生成建议。"
							: "根据工作区现有的客户判重、线索判重和邮件翻译配置生成建议。"}
					</DialogDescription>
				</DialogHeader>
				{review ? (
					<SetupDetails suggestion={review} />
				) : (
					<>
						<Field>
							<FieldLabel htmlFor={fieldId}>希望解决的问题（可选）</FieldLabel>
							<Textarea
								id={fieldId}
								value={instruction}
								maxLength={2000}
								disabled={busy}
								rows={3}
								onChange={(event) => {
									setInstruction(event.target.value);
									suggest.reset();
								}}
							/>
						</Field>
						{suggest.isPending ? (
							<p role="status">正在读取当前设置并生成建议…</p>
						) : null}
						{suggest.data ? (
							<div className="grid gap-4">
								<p className="text-muted-foreground">
									已检查 {suggest.data.areas.join("、")}
								</p>
								{suggest.data.suggestions.length ? (
									<ul className="grid gap-3">
										{suggest.data.suggestions.map((suggestion) => (
											<li
												className="grid gap-3 rounded-md border p-3"
												key={suggestion.key}
											>
												<SetupDetails suggestion={suggestion} />
												{suggestion.token ? (
													<Button
														className="justify-self-end"
														variant="outline"
														disabled={busy}
														onClick={() => {
															apply.reset();
															setReview(suggestion);
														}}
													>
														核对并应用
													</Button>
												) : (
													<p className="text-muted-foreground">
														此建议需由有配置权限的成员应用。
													</p>
												)}
											</li>
										))}
									</ul>
								) : (
									<p>根据当前配置和目标，暂时没有可应用的建议。</p>
								)}
								{suggest.data.toConfirm.length ? (
									<section>
										<h3 className="font-medium">待确认</h3>
										<ul className="list-disc space-y-1 pl-5">
											{keyedOccurrences(
												suggest.data.toConfirm,
												(item) => item,
											).map(({ key, value: item }) => (
												<li className="break-words" key={key}>
													{item}
												</li>
											))}
										</ul>
									</section>
								) : null}
							</div>
						) : null}
					</>
				)}
				{error ? (
					<p role="alert" className="text-destructive">
						{error.message}
					</p>
				) : null}
				<DialogFooter>
					<Button variant="outline" disabled={busy} onClick={onClose}>
						取消
					</Button>
					{review ? (
						<>
							<Button
								variant="outline"
								disabled={busy}
								onClick={() => setReview(null)}
							>
								返回建议
							</Button>
							<Button
								disabled={busy || !review.token}
								onClick={() => {
									if (review.token) apply.mutate({ token: review.token });
								}}
							>
								{apply.isPending ? "正在应用…" : "确认应用"}
							</Button>
						</>
					) : (
						<Button
							disabled={busy}
							onClick={() => suggest.mutate({ instruction })}
						>
							{suggest.data ? "重新生成建议" : "生成配置建议"}
						</Button>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
