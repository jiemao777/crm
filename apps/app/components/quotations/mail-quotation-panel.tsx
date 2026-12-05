"use client";
import { Button } from "@crm/ui/components/button";
import {
	Sheet,
	SheetContent,
	SheetHeader,
	SheetTitle,
} from "@crm/ui/components/sheet";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useRecordAccess } from "@/lib/use-access";
import { MappingForm, Review } from "./excel-import";
import { MailReview } from "./mail-quotation-import";
import { QuotationBrowser } from "./quotation-browser";
import type { MailQuoteReply } from "./requote-workbench";
export type QuotePanelTarget = {
	mode: "history" | "attachment" | "body";
	messageId: string;
	companyId?: string;
	attachmentId?: string;
	filename?: string;
};
type Draft = RouterOutputs["quotations"]["mapExcel"];
export function MailQuotationPanel({
	target,
	close,
	reply,
}: {
	target: QuotePanelTarget;
	close: () => void;
	reply?: MailQuoteReply;
}) {
	const trpc = useTRPC();
	const [companyId, select] = useState(target.companyId ?? "");
	const [search, change] = useState("");
	const [opened, open] = useState("");
	const [remapped, remap] = useState<Draft | null>(null);
	const options = useQuery({
		...trpc.companies.options.queryOptions({ q: search }),
		enabled: !target.companyId,
	});
	const record = useRecordAccess("company", companyId, !!companyId);
	const attachment = useMutation(
		trpc.quotations.parseEmailAttachment.mutationOptions(),
	);
	const mapping = useMutation(trpc.quotations.mapExcel.mutationOptions());
	const suggest = useMutation(trpc.quotations.suggestColumns.mutationOptions());
	const body = useMutation(
		trpc.quotations.extractFromEmailBody.mutationOptions(),
	);
	const upload = attachment.data,
		draft = remapped ?? upload?.draft;
	const busy =
		attachment.isPending ||
		body.isPending ||
		mapping.isPending ||
		suggest.isPending;
	const error = attachment.error ?? body.error ?? mapping.error;
	const action =
		target.mode === "attachment"
			? "纳入报价库"
			: target.mode === "body"
				? "提取正文报价"
				: "查历史报价";
	return (
		<Sheet
			open
			onOpenChange={(on) => {
				if (!on) close();
			}}
		>
			<SheetContent
				size="lg"
				className="overflow-y-auto p-4 data-[side=right]:w-full"
				aria-describedby={undefined}
			>
				<SheetHeader>
					<SheetTitle>{action}</SheetTitle>
				</SheetHeader>
				{!target.companyId && (
					<label>
						关联客户
						<input
							aria-label="搜索归档客户"
							value={search}
							onChange={(e) => change(e.target.value)}
						/>
						<select
							disabled={busy}
							value={companyId}
							onChange={(e) => {
								select(e.target.value);
								attachment.reset();
								body.reset();
								remap(null);
								open("");
							}}
						>
							<option value="">选择客户</option>
							{options.data?.map((c) => (
								<option key={c.id} value={c.id}>
									{c.name}
								</option>
							))}
						</select>
					</label>
				)}
				{companyId &&
					(target.mode === "history" || opened ? (
						<QuotationBrowser
							fromMail
							key={companyId + opened}
							companyId={companyId}
							initialId={opened}
							reply={reply}
						/>
					) : (
						<div className="grid gap-3">
							<p>{target.filename}</p>
							<Button
								disabled={busy || !record.can("update")}
								onClick={() => {
									if (target.mode === "body")
										body.mutate({
											companyId,
											messageId: target.messageId,
											scope: "thread",
										});
									else if (target.attachmentId) {
										remap(null);
										attachment.mutate({
											companyId,
											messageId: target.messageId,
											attachmentId: target.attachmentId,
										});
									}
								}}
							>
								{target.mode === "body"
									? body.isPending
										? "正在读取邮件往来…"
										: "从整段邮件往来提取"
									: "解析附件"}
							</Button>
							{!record.pending && !record.can("update") && (
								<p>当前客户没有写入权限。</p>
							)}
							{error && <p role="alert">{error.message}</p>}
							{upload && draft && (
								<>
									<MappingForm
										draft={draft}
										apply={(m) =>
											mapping.mutate(
												{
													companyId,
													uploadToken: upload.uploadToken,
													mapping: m,
												},
												{ onSuccess: remap },
											)
										}
										suggest={(sheetName) =>
											suggest.mutateAsync({
												companyId,
												uploadToken: upload.uploadToken,
												sheetName,
											})
										}
									/>
									{draft.items.length > 0 ? (
										<Review
											key={upload.uploadToken + mapping.submittedAt}
											companyId={companyId}
											draft={draft}
											token={upload.uploadToken}
											open={open}
										/>
									) : (
										<p>请指定表头和列后重新解析。</p>
									)}
								</>
							)}
							{body.data && (
								<MailReview
									key={body.submittedAt}
									companyId={companyId}
									messageId={target.messageId}
									source={body.data}
									open={open}
								/>
							)}
						</div>
					))}
			</SheetContent>
		</Sheet>
	);
}
