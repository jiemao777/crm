"use client";

import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import { Textarea } from "@crm/ui/components/textarea";
import { useQuery } from "@tanstack/react-query";
import {
	cloneElement,
	type FormEvent,
	type ReactElement,
	useId,
	useState,
} from "react";
import { CustomerDocumentUpload } from "@/components/crm/customer-document-upload";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";

export const sampleStatuses = {
	REQUESTED: "待寄样",
	PREPARING: "准备中",
	SHIPPED: "已寄出",
	DELIVERED: "待反馈",
	APPROVED: "已确认",
	REJECTED: "待改版",
} as const;

export type SampleKind = "STOCK" | "CUSTOM";
export type SampleStatus = keyof typeof sampleStatuses;
export type SampleLine = {
	productName: string;
	specification?: string | null;
	unit?: string | null;
	quantity: number;
	productId?: string | null;
	unitPrice?: number | null;
	notes?: string | null;
};
export type RevisionFields = {
	product: string;
	quantity: number;
	variant?: string | null;
	requirements?: string | null;
	shipTo?: string | null;
	notes?: string | null;
	items: SampleLine[];
	documentIds: string[];
};

export function SampleField({
	label,
	children,
}: {
	label: string;
	children: ReactElement<{ id?: string }>;
}) {
	const id = useId();
	return (
		<label htmlFor={id} className="grid min-w-0 gap-1 text-sm">
			<span>{label}</span>
			{cloneElement(children, { id })}
		</label>
	);
}

export const sampleSelectClass =
	"h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground";

export function sampleDate(value: Date | string | null | undefined) {
	return value ? new Date(value).toISOString().slice(0, 10) : "";
}

export function sampleToday() {
	const parts = new Intl.DateTimeFormat("en-CA", {
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		timeZone: "Asia/Shanghai",
	}).formatToParts(new Date());
	return ["year", "month", "day"]
		.map((kind) => parts.find((part) => part.type === kind)?.value)
		.join("-");
}

export function SampleRevisionForm({
	companyId,
	initial,
	documents = [],
	pending,
	error,
	onCancel,
	onSubmit,
}: {
	companyId: string;
	initial?: RevisionFields;
	documents?: { id: string; name: string }[];
	pending: boolean;
	error?: string;
	onCancel: () => void;
	onSubmit: (value: RevisionFields) => void;
}) {
	const trpc = useTRPC();
	const access = useAccess();
	const [lines, setLines] = useState(
		(initial?.items ?? []).map((line) => ({
			id: crypto.randomUUID(),
			...line,
		})),
	);
	const [documentIds, setDocumentIds] = useState(initial?.documentIds ?? []);
	const [uploading, setUploading] = useState(false);
	const [showAttachments, setShowAttachments] = useState(false);
	const options = useQuery({
		...trpc.samples.documentOptions.queryOptions({ companyId }),
		enabled: showAttachments,
	});
	const attachmentOptions = [
		...new Map(
			[...documents, ...(options.data?.rows ?? [])].map((document) => [
				document.id,
				document,
			]),
		).values(),
	];
	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		onSubmit({
			product: String(form.get("product") ?? ""),
			quantity: Number(form.get("quantity")),
			variant: String(form.get("variant") ?? ""),
			requirements: String(form.get("requirements") ?? ""),
			shipTo: String(form.get("shipTo") ?? ""),
			notes: String(form.get("notes") ?? ""),
			items: lines.map(({ id: _id, ...line }) => line),
			documentIds,
		});
	}
	function updateLine(id: string, fields: Partial<SampleLine>) {
		setLines((values) =>
			values.map((line) => (line.id === id ? { ...line, ...fields } : line)),
		);
	}
	return (
		<div className="grid gap-3">
			<form onSubmit={submit} className="grid gap-3">
				<div className="grid gap-3 sm:grid-cols-3">
					<SampleField label="产品">
						<Input
							name="product"
							required
							defaultValue={initial?.product}
							maxLength={200}
						/>
					</SampleField>
					<SampleField label="规格">
						<Input
							name="variant"
							defaultValue={initial?.variant ?? ""}
							maxLength={2000}
						/>
					</SampleField>
					<SampleField label="数量">
						<Input
							type="number"
							name="quantity"
							min={1}
							max={1000000}
							step={1}
							required
							defaultValue={initial?.quantity ?? 1}
						/>
					</SampleField>
				</div>
				<SampleField label="打样要求">
					<Textarea
						name="requirements"
						defaultValue={initial?.requirements ?? ""}
						maxLength={2000}
					/>
				</SampleField>
				<SampleField label="收件信息">
					<Textarea
						name="shipTo"
						defaultValue={initial?.shipTo ?? ""}
						maxLength={2000}
						placeholder="姓名、电话、地址及邮编"
					/>
				</SampleField>
				<SampleField label="备注">
					<Input
						name="notes"
						defaultValue={initial?.notes ?? ""}
						maxLength={2000}
					/>
				</SampleField>
				{lines.map((line, index) => (
					<div
						key={line.id}
						className="grid items-end gap-2 rounded-md border p-3 sm:grid-cols-[2fr_2fr_1fr_1fr_auto]"
					>
						<SampleField label={`明细 ${index + 1} 产品`}>
							<Input
								required
								maxLength={200}
								value={line.productName}
								onChange={(event) =>
									updateLine(line.id, {
										productName: event.target.value,
										productId: null,
									})
								}
							/>
						</SampleField>
						<SampleField label="规格">
							<Input
								value={line.specification ?? ""}
								onChange={(event) =>
									updateLine(line.id, { specification: event.target.value })
								}
							/>
						</SampleField>
						<SampleField label="数量">
							<Input
								type="number"
								required
								min={0.0001}
								step="any"
								max={1000000}
								value={Number.isNaN(line.quantity) ? "" : line.quantity}
								onChange={(event) =>
									updateLine(line.id, { quantity: event.target.valueAsNumber })
								}
							/>
						</SampleField>
						<SampleField label="单位">
							<Input
								maxLength={32}
								value={line.unit ?? ""}
								onChange={(event) =>
									updateLine(line.id, { unit: event.target.value })
								}
							/>
						</SampleField>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() =>
								setLines((rows) => rows.filter((row) => row.id !== line.id))
							}
						>
							移除
						</Button>
					</div>
				))}
				<div className="flex flex-wrap gap-2">
					<Button
						type="button"
						size="sm"
						variant="outline"
						disabled={lines.length >= 100}
						onClick={() =>
							setLines((rows) => [
								...rows,
								{ id: crypto.randomUUID(), productName: "", quantity: 1 },
							])
						}
					>
						添加明细
					</Button>
					<Button
						type="button"
						size="sm"
						variant="outline"
						onClick={() => setShowAttachments((value) => !value)}
					>
						{showAttachments
							? "收起图纸和照片"
							: `图纸和照片${documentIds.length ? `（${documentIds.length}）` : ""}`}
					</Button>
				</div>
				{showAttachments && (
					<fieldset className="grid max-h-48 gap-1 overflow-y-auto rounded-md border px-3 pb-3 text-sm">
						<legend className="px-1">从客户文档选择附件</legend>
						{options.isPending && <p role="status">正在读取客户文档</p>}
						{options.error && <p role="alert">{options.error.message}</p>}
						{options.data && !attachmentOptions.length && (
							<p className="text-muted-foreground">暂无可选客户文档</p>
						)}
						{attachmentOptions.map((document) => (
							<label className="flex items-start gap-2" key={document.id}>
								<input
									type="checkbox"
									className="mt-1"
									checked={documentIds.includes(document.id)}
									disabled={
										documentIds.length >= 25 &&
										!documentIds.includes(document.id)
									}
									onChange={(event) => {
										const checked = event.target.checked;
										setDocumentIds((ids) =>
											checked
												? [...ids, document.id]
												: ids.filter((id) => id !== document.id),
										);
									}}
								/>
								<span className="break-all">{document.name}</span>
							</label>
						))}
					</fieldset>
				)}
				{error && (
					<p role="alert" className="text-destructive">
						{error}
					</p>
				)}
				<div className="flex gap-2">
					<Button type="submit" disabled={pending || uploading}>
						{pending ? "保存中…" : "保存样品"}
					</Button>
					<Button
						type="button"
						variant="outline"
						disabled={pending || uploading}
						onClick={onCancel}
					>
						取消
					</Button>
				</div>
			</form>
			{showAttachments &&
				options.data?.uploadAvailable &&
				access.permission?.userId && (
					<CustomerDocumentUpload
						userId={access.permission.userId}
						companyId={companyId}
						folderId={null}
						publicPool={false}
						allowed
						allowFolder={false}
						onWorkingChange={setUploading}
						onPermissionChanged={access.retry}
						onUploaded={async (rows) => {
							if (rows)
								setDocumentIds((ids) =>
									[...new Set([...ids, ...rows.map((row) => row.id)])].slice(
										0,
										25,
									),
								);
							await options.refetch();
						}}
					/>
				)}
		</div>
	);
}
