"use client";

import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { CreateCompanySheet } from "../../companies/create-company-sheet";

type Props = {
	messageId: string;
	threadId: string;
	canReply: boolean;
	canCreate: boolean;
	reply: () => void;
	refresh: () => Promise<unknown>;
};
export function InquiryMailBar({
	messageId,
	threadId,
	canReply,
	canCreate,
	reply,
	refresh,
}: Props) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const { t } = useLanguage();
	const [creating, setCreating] = useState(false);
	const [returning, setReturning] = useState(false);
	const [reason, setReason] = useState("");
	const mine = useQuery({
		...trpc.websiteInquiry.getMine.queryOptions({ messageId }),
		refetchInterval: 30000,
	});
	const change = useMutation(
		trpc.websiteInquiry.change.mutationOptions({
			onSuccess: async () => {
				setReturning(false);
				await Promise.all([
					client.invalidateQueries(trpc.websiteInquiry.pathFilter()),
					refresh(),
				]);
			},
			onError: async (e) => {
				toast.error(e.message);
				await mine.refetch();
			},
		}),
	);
	const row = mine.data;
	if (
		!row ||
		mine.error ||
		(row.status !== "ASSIGNED" && row.status !== "REPLIED")
	)
		return null;
	return (
		<aside className="flex flex-wrap items-center gap-x-3 gap-y-1 border-y bg-muted/40 px-4 py-2 text-sm">
			<div className="min-w-0 flex-1">
				<div className="font-medium">
					{t("websiteInquiry.assignedBy", {
						name: row.assignerName || t("websiteInquiry.unknown"),
					})}
				</div>
				<div className="break-words text-xs text-muted-foreground">
					{row.customerEmail || t("websiteInquiry.review")}
					{row.note && <> · {row.note}</>}
				</div>
			</div>
			<Button size="sm" disabled={!canReply} onClick={reply}>
				{t("websiteInquiry.reply")}
			</Button>
			{canCreate && row.customerEmail && (
				<Button variant="outline" size="sm" onClick={() => setCreating(true)}>
					{t("websiteInquiry.create")}
				</Button>
			)}
			{row.status === "ASSIGNED" && (
				<Button size="sm" variant="ghost" onClick={() => setReturning(true)}>
					{t("websiteInquiry.return")}
				</Button>
			)}
			{creating && row.customerEmail && (
				<CreateCompanySheet
					showTrigger={false}
					mailContext={{
						threadId,
						source: { messageId, email: row.customerEmail },
						companyName: row.companyName,
						name: row.customerName || "",
						email: row.customerEmail,
						onClose: () => setCreating(false),
						onCreated: async () => {
							setCreating(false);
							await Promise.all([
								refresh(),
								client.invalidateQueries(trpc.websiteInquiry.pathFilter()),
							]);
						},
					}}
				/>
			)}
			{returning && (
				<Dialog open onOpenChange={setReturning}>
					<DialogContent>
						<DialogHeader>
							<DialogTitle>{t("websiteInquiry.return")}</DialogTitle>
						</DialogHeader>
						<form
							className="grid gap-4"
							onSubmit={(e) => {
								e.preventDefault();
								if (reason.trim())
									change.mutate({
										messageId,
										version: row.version,
										action: "RETURN",
										note: reason.trim(),
									});
							}}
						>
							<label className="grid gap-1 text-sm">
								{t("websiteInquiry.reason")}
								<Textarea
									required
									maxLength={1000}
									value={reason}
									onChange={(e) => setReason(e.target.value)}
								/>
							</label>
							<DialogFooter>
								<Button
									type="button"
									variant="outline"
									onClick={() => setReturning(false)}
								>
									{t("websiteInquiry.cancel")}
								</Button>
								<Button
									type="submit"
									disabled={!reason.trim() || change.isPending}
								>
									{t("websiteInquiry.return")}
								</Button>
							</DialogFooter>
						</form>
					</DialogContent>
				</Dialog>
			)}
		</aside>
	);
}
