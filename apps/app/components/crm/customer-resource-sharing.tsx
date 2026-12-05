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
} from "@crm/ui/components/dialog";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess, useRecordAccess } from "@/lib/use-access";

type Selection = {
	shareId: string;
	companyId: string;
	recipientId: string;
	kind: "ORDERS" | "MAIL" | "CALENDAR";
	version: number;
	name: string;
};

export function CustomerResourceSharing({ companyId }: { companyId: string }) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const access = useAccess();
	const record = useRecordAccess("company", companyId);
	const { language } = useLanguage();
	const zh = language !== "en";
	const [open, setOpen] = useState(false);
	const [selection, setSelection] = useState<Selection | null>(null);
	const lock = useRef(false);
	const [busy, setBusy] = useState(false);
	const allowed =
		record.can("read") &&
		record.can("share") &&
		!!access.permission &&
		(access.permission.enabled
			? access.can("company", "share")
			: ["owner", "admin"].includes(access.permission.systemRole));
	const query = useQuery({
		...trpc.customerSharing.list.queryOptions({ companyId }),
		enabled: allowed && open,
	});
	const revoke = useMutation(trpc.customerSharing.revoke.mutationOptions());
	const names = {
		ORDERS: zh ? localizeUiText(language, "订单") : "Orders",
		MAIL: zh ? localizeUiText(language, "邮件") : "Mail",
		CALENDAR: zh ? localizeUiText(language, "日程") : "Calendar",
	};
	async function submit() {
		if (!selection || !allowed || lock.current || query.isError) return;
		lock.current = true;
		setBusy(true);
		try {
			const { name, ...input } = selection;
			await revoke.mutateAsync(input);
			setSelection(null);
			await Promise.all([
				client.invalidateQueries({ queryKey: trpc.customerSharing.pathKey() }),
				client.invalidateQueries({ queryKey: trpc.activities.pathKey() }),
				client.invalidateQueries({ queryKey: trpc.deals.pathKey() }),
				client.invalidateQueries({ queryKey: trpc.google.pathKey() }),
			]);
		} catch {
			setSelection(null);
			await Promise.all([
				query.refetch(),
				client.invalidateQueries({ queryKey: trpc.access.pathKey() }),
			]);
		} finally {
			lock.current = false;
			setBusy(false);
		}
	}
	if (!allowed) return null;
	return (
		<>
			<Button
				variant="ghost"
				onClick={() => {
					setSelection(null);
					revoke.reset();
					setOpen(true);
				}}
			>
				{zh
					? localizeUiText(language, "管理资源共享")
					: "Manage resource sharing"}
			</Button>
			<Dialog
				open={open}
				onOpenChange={(value) => {
					if (!lock.current) {
						setOpen(value);
						setSelection(null);
					}
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							{zh
								? localizeUiText(language, "客户资源共享")
								: "Customer resource sharing"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(
										language,
										"查看订单、邮件和日程授权，选择一项后确认撤销。",
									)
								: "Review orders, mail and calendar access. Select a grant to revoke it."}
						</DialogDescription>
					</DialogHeader>
					{query.isError ? (
						<Alert variant="destructive">
							<AlertDescription>
								{query.error.message}
								<Button variant="ghost" onClick={() => void query.refetch()}>
									{zh ? localizeUiText(language, "重试") : "Retry"}
								</Button>
							</AlertDescription>
						</Alert>
					) : query.isPending ? (
						<p>{zh ? localizeUiText(language, "加载中…") : "Loading…"}</p>
					) : (
						<SimpleTable
							columns={[
								{ header: zh ? localizeUiText(language, "成员") : "Member" },
								{ header: zh ? localizeUiText(language, "资源") : "Resource" },
								{ header: zh ? localizeUiText(language, "操作") : "Action" },
							]}
						>
							{query.data.length === 0 && (
								<SimpleTableRow>
									<TableCell colSpan={3}>
										{zh
											? localizeUiText(language, "暂无资源共享授权")
											: "No resource grants"}
									</TableCell>
								</SimpleTableRow>
							)}
							{query.data.map((row) => (
								<SimpleTableRow key={row.id}>
									<TableCell>
										{row.recipient.name}
										{row.recipient.disabledAt
											? zh
												? localizeUiText(language, "（已停用）")
												: " (disabled)"
											: ""}
									</TableCell>
									<TableCell>{names[row.kind]}</TableCell>
									<TableCell>
										<Button
											variant="ghost"
											disabled={busy}
											onClick={() => {
												revoke.reset();
												setSelection({
													shareId: row.id,
													companyId,
													recipientId: row.recipientId,
													kind: row.kind,
													version: row.version,
													name: row.recipient.name,
												});
											}}
										>
											{zh ? localizeUiText(language, "撤销") : "Revoke"}
										</Button>
									</TableCell>
								</SimpleTableRow>
							))}
						</SimpleTable>
					)}
					{revoke.isError && (
						<Alert variant="destructive">
							<AlertDescription>{revoke.error.message}</AlertDescription>
						</Alert>
					)}
					{selection && !query.isError && (
						<>
							<p>
								{zh
									? localizeUiText(language, {
											parts: ["确认撤销 ", " 的", "读取授权？"],
											values: [selection.name, names[selection.kind]],
										})
									: `Revoke ${selection.name}'s ${names[selection.kind]} access?`}
							</p>
							<DialogFooter>
								<Button
									variant="outline"
									disabled={busy}
									onClick={() => setSelection(null)}
								>
									{zh ? localizeUiText(language, "取消") : "Cancel"}
								</Button>
								<Button
									variant="destructive"
									disabled={busy}
									onClick={() => void submit()}
								>
									{revoke.isPending
										? zh
											? localizeUiText(language, "撤销中…")
											: "Revoking…"
										: zh
											? localizeUiText(language, "确认撤销")
											: "Confirm revoke"}
								</Button>
							</DialogFooter>
						</>
					)}
				</DialogContent>
			</Dialog>
		</>
	);
}
