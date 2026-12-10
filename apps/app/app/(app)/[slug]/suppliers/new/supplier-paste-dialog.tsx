"use client";

import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Textarea } from "@crm/ui/components/textarea";
import { Sparkles } from "lucide-react";
import { useId, useState } from "react";
import {
	bankFields,
	basicFields,
	moreFields,
	parseSupplierPaste,
	type SupplierValues,
} from "./supplier-create-fields";

const previewFields = [...basicFields, ...bankFields, ...moreFields];

export function SupplierPasteDialog({
	canAttachBank,
	values,
	apply,
	disabled,
}: {
	canAttachBank: boolean;
	values: SupplierValues;
	apply: (values: SupplierValues) => void;
	disabled: boolean;
}) {
	const id = useId();
	const [open, setOpen] = useState(false);
	const [text, setText] = useState("");
	const parsed = open ? parseSupplierPaste(text, canAttachBank) : {};
	const preview = previewFields.filter(({ key }) => parsed[key]);

	function changeOpen(next: boolean) {
		setOpen(next);
		if (!next) setText("");
	}

	return (
		<Dialog open={open} onOpenChange={changeOpen}>
			<div className="flex flex-col items-start gap-3 rounded-lg border border-primary/25 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
				<div className="flex min-w-0 flex-1 items-start gap-3">
					<span className="grid size-8 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground">
						<Sparkles className="size-4" aria-hidden="true" />
					</span>
					<div className="min-w-0">
						<p className="font-medium text-sm">
							粘贴开票资料或微信名片，一键拆分填表
						</p>
						<p className="mt-0.5 text-xs text-muted-foreground">
							识别公司全称、开户行、账号、电话和地址等资料，确认后填入表单。
						</p>
					</div>
				</div>
				<DialogTrigger asChild>
					<Button
						type="button"
						variant="outline-primary"
						size="sm"
						disabled={disabled}
					>
						智能识别填入
					</Button>
				</DialogTrigger>
			</div>
			<DialogContent size="matching" scrollable closeLabel="关闭">
				<DialogHeader>
					<DialogTitle>粘贴供应商资料</DialogTitle>
					<DialogDescription>
						粘贴开票资料或微信名片文字。资料在当前浏览器中识别，请核对预览后填入。
					</DialogDescription>
				</DialogHeader>
				<Field>
					<FieldLabel htmlFor={id}>资料原文</FieldLabel>
					<Textarea
						id={id}
						rows={6}
						maxLength={12000}
						placeholder={"公司名称：\n开户行：\n银行账号：\n联系电话："}
						value={text}
						onChange={(event) => setText(event.target.value)}
					/>
				</Field>
				{preview.length > 0 ? (
					<div className="grid gap-2">
						<p className="font-medium" role="status">
							识别到 {preview.length} 项
						</p>
						<dl className="divide-y rounded-md border">
							{preview.map(({ key, label }) => (
								<div
									key={key}
									className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2 px-3 py-2"
								>
									<dt className="text-muted-foreground">{label}</dt>
									<dd className="wrap-anywhere">
										{parsed[key]}
										{values[key]?.trim() && values[key] !== parsed[key] ? (
											<span className="ms-2 text-warning">将覆盖已有内容</span>
										) : null}
									</dd>
								</div>
							))}
						</dl>
					</div>
				) : text.trim() ? (
					<p role="status">
						未识别到可填字段。可按「公司名称：资料内容」的格式粘贴。
					</p>
				) : null}
				<DialogFooter>
					<DialogClose asChild>
						<Button type="button" variant="outline">
							取消
						</Button>
					</DialogClose>
					<Button
						type="button"
						disabled={!preview.length || disabled}
						onClick={() => {
							apply(parsed);
							changeOpen(false);
						}}
					>
						一键填入
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
