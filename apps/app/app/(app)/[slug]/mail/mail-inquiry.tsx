"use client";
import { contactDisplayName } from "@crm/db/contact-display-name";

import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { dealStageLabel } from "@/components/crm/deal-stage";
import { useOpenRecord } from "@/components/crm/record-sheet/record-stack";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

export function MailInquiry({
	threadId,
	subject,
	company,
	contact,
	deal,
	canManage,
	onChanged,
}: {
	threadId: string;
	subject: string | null;
	company: { id: string; name: string } | null;
	contact: {
		id: string;
		firstName: string | null;
		lastName: string | null;
		nickname?: string | null;
	} | null;
	deal: {
		id: string;
		name: string;
		inquiryNo: string | null;
		stage: string;
	} | null;
	canManage: boolean;
	onChanged: () => Promise<unknown>;
}) {
	const { language } = useLanguage();
	const zh = language !== "en";
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const access = useAccess();
	const openRecord = useOpenRecord();
	const [open, setOpen] = useState(false);
	const [mode, setMode] = useState(deal ? "existing" : "new");
	const [name, setName] = useState(
		subject?.trim().slice(0, 500) ||
			(zh ? localizeUiText(language, "邮件询盘") : "Email inquiry"),
	);
	const [product, setProduct] = useState("");
	const [quantity, setQuantity] = useState("");
	const [selected, setSelected] = useState(deal?.id ?? "");
	const permitted = canManage && !!company && access.can("mail", "intake");
	const options = useQuery({
		...trpc.google.inquiryOptions.queryOptions({ threadId }),
		enabled: open && permitted,
	});
	const link = useMutation(
		trpc.google.linkInquiry.mutationOptions({
			onSuccess: async () => {
				await Promise.all([
					onChanged(),
					queryClient.invalidateQueries({ queryKey: trpc.deals.pathKey() }),
					queryClient.invalidateQueries({
						queryKey: trpc.activities.pathKey(),
					}),
				]);
				setOpen(false);
				toast.success(
					zh
						? localizeUiText(language, "邮件已关联询盘")
						: "Email linked to inquiry",
				);
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const reason = !company
		? zh
			? localizeUiText(language, "请先创建或关联客户")
			: "Create or link a customer first"
		: !canManage
			? zh
				? localizeUiText(language, "共享邮件仅允许查看")
				: "Shared email is read-only"
			: access.reason;
	return (
		<>
			<div className="flex flex-wrap items-center gap-2 px-4 py-2">
				{deal ? (
					<Button
						variant="outline"
						size="sm"
						onClick={() => openRecord({ kind: "deal", id: deal.id })}
					>
						{zh ? localizeUiText(language, "查看询盘") : "View inquiry"} ·{" "}
						{deal.inquiryNo || deal.name}
					</Button>
				) : null}
				<Button
					variant="outline"
					size="sm"
					disabled={!permitted}
					title={!permitted ? reason : undefined}
					onClick={() => {
						setMode(
							deal || !access.can("company", "create") ? "existing" : "new",
						);
						setSelected(deal?.id ?? "");
						setOpen(true);
					}}
				>
					{deal
						? zh
							? localizeUiText(language, "更换关联询盘")
							: "Change inquiry"
						: zh
							? localizeUiText(language, "创建／关联询盘")
							: "Create / link inquiry"}
				</Button>
				{!company ? (
					<span className="text-xs text-muted-foreground">{reason}</span>
				) : null}
			</div>
			<Dialog
				open={open}
				onOpenChange={(value) => {
					if (!link.isPending) setOpen(value);
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							{zh
								? localizeUiText(language, "创建／关联询盘")
								: "Create / link inquiry"}
						</DialogTitle>
						<DialogDescription>
							{company?.name}
							{contact
								? ` · ${contactDisplayName({ ...contact, firstName: contact.firstName ?? "" }) || (zh ? localizeUiText(language, "联系人") : "Contact")}`
								: ""}
							{zh
								? localizeUiText(
										language,
										"。同一采购项目的后续邮件可关联已有询盘。",
									)
								: ". Link an existing inquiry for the same purchasing project."}
						</DialogDescription>
					</DialogHeader>
					<FieldGroup>
						<Field>
							<FieldLabel htmlFor="mail-inquiry-mode">
								{zh ? localizeUiText(language, "关联方式") : "Action"}
							</FieldLabel>
							<Select
								value={mode}
								onValueChange={setMode}
								disabled={link.isPending}
							>
								<SelectTrigger id="mail-inquiry-mode">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{!deal && access.can("company", "create") ? (
										<SelectItem value="new">
											{zh
												? localizeUiText(language, "创建新询盘")
												: "Create inquiry"}
										</SelectItem>
									) : null}
									<SelectItem value="existing">
										{zh
											? localizeUiText(language, "关联已有询盘")
											: "Link existing inquiry"}
									</SelectItem>
								</SelectContent>
							</Select>
						</Field>
						{mode === "new" ? (
							<>
								<Field>
									<FieldLabel htmlFor="mail-inquiry-name">
										{zh ? localizeUiText(language, "询盘名称") : "Inquiry name"}
									</FieldLabel>
									<Input
										id="mail-inquiry-name"
										value={name}
										onChange={(event) => setName(event.target.value)}
										maxLength={500}
										disabled={link.isPending}
									/>
								</Field>
								<Field>
									<FieldLabel htmlFor="mail-inquiry-product">
										{zh
											? localizeUiText(language, "采购需求（选填）")
											: "Product requirements (optional)"}
									</FieldLabel>
									<Input
										id="mail-inquiry-product"
										value={product}
										onChange={(event) => setProduct(event.target.value)}
										maxLength={2000}
										disabled={link.isPending}
									/>
								</Field>
								<Field>
									<FieldLabel htmlFor="mail-inquiry-quantity">
										{zh
											? localizeUiText(language, "数量（选填）")
											: "Quantity (optional)"}
									</FieldLabel>
									<Input
										id="mail-inquiry-quantity"
										value={quantity}
										onChange={(event) => setQuantity(event.target.value)}
										maxLength={100}
										disabled={link.isPending}
									/>
								</Field>
							</>
						) : (
							<Field>
								<FieldLabel htmlFor="mail-inquiry-existing">
									{zh
										? localizeUiText(language, "当前客户的询盘")
										: "Customer inquiries"}
								</FieldLabel>
								<Select
									value={selected}
									onValueChange={setSelected}
									disabled={link.isPending || options.isPending}
								>
									<SelectTrigger id="mail-inquiry-existing">
										<SelectValue
											placeholder={
												zh
													? localizeUiText(language, "选择询盘")
													: "Choose inquiry"
											}
										/>
									</SelectTrigger>
									<SelectContent>
										{(options.data ?? []).map((item) => (
											<SelectItem key={item.id} value={item.id}>
												{item.inquiryNo ? `${item.inquiryNo} · ` : ""}
												{item.name} · {dealStageLabel(item.stage, language)}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
								{options.isError ? (
									<p role="alert">{options.error.message}</p>
								) : !options.isPending && !options.data?.length ? (
									<p className="text-xs text-muted-foreground">
										{zh
											? localizeUiText(language, "该客户暂无可关联询盘")
											: "No inquiries available for this customer"}
									</p>
								) : null}
							</Field>
						)}
					</FieldGroup>
					<DialogFooter>
						<Button
							variant="outline"
							disabled={link.isPending}
							onClick={() => setOpen(false)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							disabled={
								!permitted ||
								link.isPending ||
								(mode === "new"
									? !name.trim() || !access.can("company", "create")
									: !selected || !access.can("company", "update"))
							}
							onClick={() =>
								link.mutate({
									threadId,
									expectedDealId: deal?.id ?? null,
									...(mode === "new"
										? { name, productSummary: product, quantity }
										: { dealId: selected }),
								})
							}
						>
							{link.isPending
								? zh
									? localizeUiText(language, "正在保存…")
									: "Saving…"
								: mode === "new"
									? zh
										? localizeUiText(language, "创建并关联")
										: "Create and link"
									: zh
										? localizeUiText(language, "确认关联")
										: "Link inquiry"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
