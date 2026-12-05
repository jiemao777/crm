"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldLabel, FieldSet } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { z } from "zod";
import { useLanguage } from "@/lib/i18n";
import {
	blankOrderDocumentTemplateForm,
	type OrderDocumentTemplateForm,
	orderDocumentFields,
	orderDocumentItemFields,
	orderDocumentTemplateBindings,
	orderDocumentTemplateForm,
} from "@/lib/order-document-template-form";
import { OrderDocumentTemplateCellEditor } from "./order-document-template-cell-editor";
import { OrderDocumentTemplateStructureEditor } from "./order-document-template-structure-editor";

const pendingSave = z.object({
	form: orderDocumentTemplateForm,
	revision: z.object({
		templateId: z.string().nullable(),
		expectedVersion: z.number().int().nonnegative(),
		requestId: z.uuidv4(),
	}),
	filename: z.string(),
	sha256: z.string().regex(/^[0-9a-f]{64}$/),
});

const kind = orderDocumentTemplateForm.shape.kind;

async function body(response: Response) {
	const result: unknown = await response.json();
	if (!response.ok)
		throw new Error(
			z.object({ message: z.string() }).safeParse(result).data?.message ??
				"模板操作失败 / Template operation failed",
		);
	return result;
}

export function OrderDocumentTemplateManager({ userId }: { userId: string }) {
	const { language } = useLanguage();
	const zh = language === "zh";
	const cache = useQueryClient();
	const id = useId();
	const [open, setOpen] = useState(false);
	const [structureEditor, setStructureEditor] = useState<{
		id: string;
		name: string;
		version: number;
	} | null>(null);
	const [cellEditor, setCellEditor] = useState<{
		id: string;
		name: string;
		version: number;
	} | null>(null);
	const [form, setForm] = useState<OrderDocumentTemplateForm>(
		blankOrderDocumentTemplateForm,
	);
	const [file, setFile] = useState<File | null>(null);
	const [revision, setRevision] = useState<{
		templateId: string | null;
		expectedVersion: number;
		requestId: string;
	}>({ templateId: null, expectedVersion: 0, requestId: crypto.randomUUID() });
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	const [recoveryFailed, setRecoveryFailed] = useState(false);
	const [deleting, setDeleting] = useState<{
		id: string;
		name: string;
		version: number;
	} | null>(null);
	const [expectedAsset, setExpectedAsset] = useState<{
		filename: string;
		sha256: string;
	} | null>(null);
	const pendingKey = `crm:pending-order-template:${userId}`;
	const templates = useQuery({
		queryKey: ["orderDocumentTemplates", userId],
		enabled: open,
		queryFn: async () =>
			z
				.array(
					z.object({
						id: z.string(),
						name: z.string(),
						version: z.number().int().positive(),
						kind,
						builtIn: z.boolean().default(false),
					}),
				)
				.parse(
					await body(
						await fetch("/api/order-document-templates", {
							credentials: "include",
						}),
					),
				),
	});
	const change = (next: OrderDocumentTemplateForm) => {
		if (disabled) return;
		setForm(next);
		setRevision((current) => ({ ...current, requestId: crypto.randomUUID() }));
		setExpectedAsset(null);
		setError(null);
	};
	const save = useMutation({
		mutationFn: async () => {
			if (!file || !/\.xlsx$/i.test(file.name) || file.size > 10 * 1024 * 1024)
				throw new Error(
					zh
						? "请选择不超过10MB的.xlsx文件"
						: "Select an .xlsx file up to 10MB",
				);
			const sha256 = [
				...new Uint8Array(
					await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
				),
			]
				.map((byte) => byte.toString(16).padStart(2, "0"))
				.join("");
			if (
				expectedAsset &&
				(file.name !== expectedAsset.filename ||
					sha256 !== expectedAsset.sha256)
			)
				throw new Error(
					zh
						? "恢复保存需重新选择上次的同一个Excel文件"
						: "Resuming requires the same Excel file as before",
				);
			const parsedForm = orderDocumentTemplateForm.parse(form);
			sessionStorage.setItem(
				pendingKey,
				JSON.stringify({
					form: parsedForm,
					revision,
					filename: file.name,
					sha256,
				}),
			);
			setExpectedAsset({ filename: file.name, sha256 });
			const upload = new FormData();
			upload.append(
				"metadata",
				JSON.stringify({
					...revision,
					name: form.name,
					kind: form.kind,
					bindings: orderDocumentTemplateBindings(form),
				}),
			);
			upload.append("file", file);
			return z
				.object({ id: z.string(), version: z.number().int().positive() })
				.parse(
					await body(
						await fetch("/api/order-document-templates", {
							method: "POST",
							credentials: "include",
							body: upload,
						}),
					),
				);
		},
		onSuccess: async () => {
			try {
				sessionStorage.removeItem(pendingKey);
			} catch {}
			setOpen(false);
			await cache.invalidateQueries({
				queryKey: ["orderDocumentTemplates", userId],
			});
		},
	});
	async function edit(template: {
		id: string;
		name: string;
		version: number;
		kind: z.output<typeof kind>;
		builtIn: boolean;
	}) {
		setLoading(true);
		setError(null);
		setRecoveryFailed(false);
		save.reset();
		try {
			const url = `/api/order-document-templates/${encodeURIComponent(template.id)}/versions/${template.version}`;
			const [metadata, asset] = await Promise.all([
				fetch(`${url}/metadata`, { credentials: "include" }).then(body),
				fetch(url, { credentials: "include" }),
			]);
			if (!asset.ok) {
				await body(asset);
				throw new Error("模板下载失败 / Template download failed");
			}
			const parsed = z
				.object({
					filename: z.string(),
					bindings: z.object({
						sheet: z.string(),
						cells: z.record(
							z.string(),
							z.enum(orderDocumentFields.map((item) => item[0])),
						),
						items: z
							.object({
								startRow: z.number(),
								capacity: z.number(),
								columns: z.record(
									z.string(),
									z.enum(orderDocumentItemFields.map((item) => item[0])),
								),
							})
							.optional(),
					}),
				})
				.parse(metadata);
			const defaults = blankOrderDocumentTemplateForm();
			setForm({
				...defaults,
				name: template.name,
				kind: template.kind,
				sheet: parsed.bindings.sheet,
				cells: Object.entries(parsed.bindings.cells).map(
					([address, field]) => ({ id: crypto.randomUUID(), address, field }),
				),
				includeItems: !!parsed.bindings.items,
				startRow: parsed.bindings.items?.startRow ?? defaults.startRow,
				capacity: parsed.bindings.items?.capacity ?? defaults.capacity,
				columns: parsed.bindings.items
					? Object.entries(parsed.bindings.items.columns).map(
							([address, field]) => ({
								id: crypto.randomUUID(),
								address,
								field,
							}),
						)
					: defaults.columns,
			});
			setFile(new File([await asset.arrayBuffer()], parsed.filename));
			setRevision({
				templateId: template.builtIn ? null : template.id,
				expectedVersion: template.builtIn ? 0 : template.version,
				requestId: crypto.randomUUID(),
			});
			setExpectedAsset(null);
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: "模板读取失败 / Unable to load template",
			);
		} finally {
			setLoading(false);
		}
	}
	const removal = useMutation({
		mutationFn: async () => {
			if (!deleting) throw new Error("请选择模板 / Select a template");
			return z
				.object({ id: z.string(), version: z.number().int().positive() })
				.parse(
					await body(
						await fetch(
							`/api/order-document-templates/${encodeURIComponent(deleting.id)}`,
							{
								method: "DELETE",
								credentials: "include",
								headers: { "content-type": "application/json" },
								body: JSON.stringify({ expectedVersion: deleting.version }),
							},
						),
					),
				);
		},
		onSuccess: async (removed) => {
			try {
				const saved = sessionStorage.getItem(pendingKey);
				if (
					saved &&
					pendingSave.parse(JSON.parse(saved)).revision.templateId ===
						removed.id
				)
					sessionStorage.removeItem(pendingKey);
			} catch {}
			if (revision.templateId === removed.id) {
				setForm(blankOrderDocumentTemplateForm());
				setFile(null);
				setExpectedAsset(null);
				setRevision({
					templateId: null,
					expectedVersion: 0,
					requestId: crypto.randomUUID(),
				});
				save.reset();
			}
			setDeleting(null);
			await cache.invalidateQueries({
				queryKey: ["orderDocumentTemplates", userId],
			});
		},
		onError: async () => {
			await cache.invalidateQueries({
				queryKey: ["orderDocumentTemplates", userId],
			});
		},
	});
	const disabled = save.isPending || removal.isPending || loading;
	return (
		<>
			<Button
				variant="outline"
				onClick={() => {
					setForm(blankOrderDocumentTemplateForm());
					setFile(null);
					setExpectedAsset(null);
					setRevision({
						templateId: null,
						expectedVersion: 0,
						requestId: crypto.randomUUID(),
					});
					setError(null);
					setRecoveryFailed(false);
					save.reset();
					try {
						const saved = sessionStorage.getItem(pendingKey);
						if (saved) {
							const restored = pendingSave.parse(JSON.parse(saved));
							setForm(restored.form);
							setRevision(restored.revision);
							setExpectedAsset({
								filename: restored.filename,
								sha256: restored.sha256,
							});
						}
					} catch {
						setRecoveryFailed(true);
						setError(
							zh
								? "无法恢复上次保存，请检查浏览器存储"
								: "Unable to recover the previous save. Check browser storage.",
						);
					}
					setOpen(true);
				}}
			>
				{zh ? "管理模板" : "Manage templates"}
			</Button>
			<Dialog
				open={open}
				onOpenChange={(value) => {
					if (!disabled) setOpen(value);
				}}
			>
				<DialogContent scrollable>
					<DialogHeader>
						<DialogTitle>
							{zh ? "单据模板管理" : "Document templates"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? "个人Excel模板。配置已有工作表的单元格和预留明细区域，更新时保留旧版本。"
								: "Personal Excel templates. Map worksheet cells and reserved item rows. Updates retain previous versions."}
						</DialogDescription>
					</DialogHeader>
					{templates.data?.map((template) => (
						<Field key={template.id} orientation="horizontal">
							<FieldLabel>
								{template.name} · v{template.version}
							</FieldLabel>
							<Button
								variant="outline"
								disabled={disabled}
								onClick={() => void edit(template)}
							>
								{template.builtIn
									? zh
										? "另存为个人模板"
										: "Save a personal copy"
									: zh
										? "编辑"
										: "Edit"}
							</Button>
							{!template.builtIn ? (
								<>
									<Button
										variant="outline"
										disabled={disabled}
										onClick={() => setCellEditor(template)}
									>
										{zh ? "编辑单元格" : "Edit cells"}
									</Button>
									<Button
										variant="outline"
										disabled={disabled}
										onClick={() => setStructureEditor(template)}
									>
										{zh ? "编辑行列结构" : "Edit rows and columns"}
									</Button>
								</>
							) : null}
							<Button variant="outline" asChild>
								<a
									href={`/api/order-document-templates/${encodeURIComponent(template.id)}/versions/${template.version}`}
								>
									{zh ? "下载" : "Download"}
								</a>
							</Button>
							{!template.builtIn ? (
								<Button
									variant="destructive"
									disabled={disabled}
									onClick={() => {
										removal.reset();
										setDeleting(template);
									}}
								>
									{zh ? "删除" : "Delete"}
								</Button>
							) : null}
						</Field>
					))}
					{expectedAsset ? (
						<Alert>
							<AlertDescription>
								{zh
									? `将恢复上次保存，请选择原文件：${expectedAsset.filename}`
									: `Resume the previous save by selecting: ${expectedAsset.filename}`}
							</AlertDescription>
						</Alert>
					) : null}
					<Button
						variant="outline"
						disabled={disabled}
						onClick={() => {
							setForm(blankOrderDocumentTemplateForm());
							setFile(null);
							setExpectedAsset(null);
							setRecoveryFailed(false);
							setError(null);
							save.reset();
							setRevision({
								templateId: null,
								expectedVersion: 0,
								requestId: crypto.randomUUID(),
							});
						}}
					>
						{zh ? "新建模板" : "New template"}
					</Button>
					<FieldSet disabled={disabled || recoveryFailed}>
						<Field>
							<FieldLabel htmlFor={`${id}-kind`}>
								{language === "zh-Hant"
									? "單證種類"
									: zh
										? "单证类型"
										: "Document type"}
							</FieldLabel>
							<Select
								value={form.kind}
								disabled={revision.templateId !== null}
								onValueChange={(value) =>
									change({ ...form, kind: kind.parse(value) })
								}
							>
								<SelectTrigger id={`${id}-kind`}>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="PI">PI</SelectItem>
									<SelectItem value="CI">CI</SelectItem>
									<SelectItem value="PL">PL</SelectItem>
									<SelectItem value="CONTRACT">
										{language === "zh-Hant"
											? "銷售合約"
											: zh
												? "销售合同"
												: "Sales contract"}
									</SelectItem>
								</SelectContent>
							</Select>
						</Field>
						<Field>
							<FieldLabel htmlFor={`${id}-name`}>
								{zh ? "模板名称" : "Template name"}
							</FieldLabel>
							<Input
								id={`${id}-name`}
								value={form.name}
								onChange={(event) =>
									change({ ...form, name: event.target.value })
								}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor={`${id}-file`}>
								{zh
									? "Excel文件（.xlsx，最多10MB）"
									: "Excel file (.xlsx, up to 10MB)"}
							</FieldLabel>
							<Input
								key={revision.templateId ?? "new"}
								id={`${id}-file`}
								type="file"
								accept=".xlsx"
								onChange={(event) => {
									setFile(event.target.files?.[0] ?? null);
									if (!expectedAsset)
										setRevision({
											...revision,
											requestId: crypto.randomUUID(),
										});
								}}
							/>
							{file ? <span>{file.name}</span> : null}
						</Field>
						<Field>
							<FieldLabel htmlFor={`${id}-sheet`}>
								{zh ? "工作表名称" : "Worksheet name"}
							</FieldLabel>
							<Input
								id={`${id}-sheet`}
								value={form.sheet}
								onChange={(event) =>
									change({ ...form, sheet: event.target.value })
								}
							/>
						</Field>
						{form.cells.map((cell) => (
							<Field key={cell.id}>
								<FieldLabel htmlFor={cell.id}>
									{zh ? "单元格地址" : "Cell address"}
								</FieldLabel>
								<Input
									id={cell.id}
									value={cell.address}
									placeholder="A1"
									onChange={(event) =>
										change({
											...form,
											cells: form.cells.map((item) =>
												item.id === cell.id
													? { ...item, address: event.target.value }
													: item,
											),
										})
									}
								/>
								<Select
									value={cell.field}
									onValueChange={(value) => {
										const parsed = z
											.enum(orderDocumentFields.map((item) => item[0]))
											.parse(value);
										change({
											...form,
											cells: form.cells.map((item) =>
												item.id === cell.id ? { ...item, field: parsed } : item,
											),
										});
									}}
								>
									<SelectTrigger aria-label={zh ? "订单字段" : "Order field"}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{orderDocumentFields
											.filter(
												([value]) =>
													form.kind === "PI" ||
													(value !== "order.sampleFeeApplied" &&
														value !== "order.outstandingAmount"),
											)
											.map(([value, cn, en]) => (
												<SelectItem key={value} value={value}>
													{zh ? cn : en}
												</SelectItem>
											))}
									</SelectContent>
								</Select>
								<Button
									variant="outline"
									onClick={() =>
										change({
											...form,
											cells: form.cells.filter((item) => item.id !== cell.id),
										})
									}
								>
									{zh ? "移除字段" : "Remove field"}
								</Button>
							</Field>
						))}
						<Button
							variant="outline"
							disabled={form.cells.length >= 200}
							onClick={() =>
								change({
									...form,
									cells: [
										...form.cells,
										{
											id: crypto.randomUUID(),
											address: "",
											field: "order.number",
										},
									],
								})
							}
						>
							{zh ? "添加订单字段" : "Add order field"}
						</Button>
						<Field orientation="horizontal">
							<Checkbox
								id={`${id}-items`}
								checked={form.includeItems}
								onCheckedChange={(checked) =>
									change({ ...form, includeItems: checked === true })
								}
							/>
							<FieldLabel htmlFor={`${id}-items`}>
								{zh ? "填写产品明细" : "Fill order items"}
							</FieldLabel>
						</Field>
						{form.includeItems ? (
							<>
								<Field>
									<FieldLabel htmlFor={`${id}-start`}>
										{zh ? "明细起始行" : "First item row"}
									</FieldLabel>
									<Input
										id={`${id}-start`}
										type="number"
										min={1}
										max={1048576}
										value={form.startRow}
										onChange={(event) =>
											change({ ...form, startRow: event.target.valueAsNumber })
										}
									/>
								</Field>
								<Field>
									<FieldLabel htmlFor={`${id}-capacity`}>
										{zh ? "预留明细行数" : "Reserved item rows"}
									</FieldLabel>
									<Input
										id={`${id}-capacity`}
										type="number"
										min={1}
										max={1000}
										value={form.capacity}
										onChange={(event) =>
											change({ ...form, capacity: event.target.valueAsNumber })
										}
									/>
								</Field>
								{form.columns.map((column) => (
									<Field key={column.id}>
										<FieldLabel htmlFor={column.id}>
											{zh ? "明细列" : "Item column"}
										</FieldLabel>
										<Input
											id={column.id}
											value={column.address}
											placeholder="A"
											onChange={(event) =>
												change({
													...form,
													columns: form.columns.map((item) =>
														item.id === column.id
															? { ...item, address: event.target.value }
															: item,
													),
												})
											}
										/>
										<Select
											value={column.field}
											onValueChange={(value) => {
												const parsed = z
													.enum(orderDocumentItemFields.map((item) => item[0]))
													.parse(value);
												change({
													...form,
													columns: form.columns.map((item) =>
														item.id === column.id
															? { ...item, field: parsed }
															: item,
													),
												});
											}}
										>
											<SelectTrigger
												aria-label={zh ? "产品字段" : "Item field"}
											>
												<SelectValue />
											</SelectTrigger>
											<SelectContent>
												{orderDocumentItemFields.map(([value, cn, en]) => (
													<SelectItem key={value} value={value}>
														{zh ? cn : en}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
										<Button
											variant="outline"
											onClick={() =>
												change({
													...form,
													columns: form.columns.filter(
														(item) => item.id !== column.id,
													),
												})
											}
										>
											{zh ? "移除列" : "Remove column"}
										</Button>
									</Field>
								))}
								<Button
									variant="outline"
									disabled={form.columns.length >= 100}
									onClick={() =>
										change({
											...form,
											columns: [
												...form.columns,
												{
													id: crypto.randomUUID(),
													address: "",
													field: "description",
												},
											],
										})
									}
								>
									{zh ? "添加明细列" : "Add item column"}
								</Button>
							</>
						) : null}
					</FieldSet>
					{error || save.error || templates.error ? (
						<Alert variant="destructive">
							<AlertDescription>
								{error ?? save.error?.message ?? templates.error?.message}
							</AlertDescription>
						</Alert>
					) : null}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={disabled}
							onClick={() => setOpen(false)}
						>
							{zh ? "关闭" : "Close"}
						</Button>
						<Button
							disabled={disabled || recoveryFailed || !file}
							onClick={() => save.mutate()}
						>
							{save.isPending
								? zh
									? "正在保存"
									: "Saving"
								: revision.templateId
									? zh
										? "保存新版本"
										: "Save new version"
									: zh
										? "上传模板"
										: "Upload template"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			<Dialog
				open={!!deleting}
				onOpenChange={(value) => {
					if (!value && !removal.isPending) setDeleting(null);
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							{zh
								? `删除模板“${deleting?.name ?? ""}”？`
								: `Delete template “${deleting?.name ?? ""}”?`}
						</DialogTitle>
						<DialogDescription>
							{zh
								? "删除后不能再使用此模板预览或生成单据。已有单据和所用模板版本记录会保留。"
								: "This template will no longer be available for previews or generation. Existing documents and their template version records are retained."}
						</DialogDescription>
					</DialogHeader>
					{removal.error ? (
						<Alert variant="destructive">
							<AlertDescription>{removal.error.message}</AlertDescription>
						</Alert>
					) : null}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={removal.isPending}
							onClick={() => setDeleting(null)}
						>
							{zh ? "取消" : "Cancel"}
						</Button>
						<Button
							variant="destructive"
							disabled={removal.isPending}
							onClick={() => removal.mutate()}
						>
							{removal.isPending
								? zh
									? "正在删除"
									: "Deleting"
								: zh
									? "确认删除"
									: "Delete template"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			{cellEditor ? (
				<OrderDocumentTemplateCellEditor
					key={`${userId}:${cellEditor.id}`}
					userId={userId}
					template={cellEditor}
					onClose={() => setCellEditor(null)}
					onSaved={() => {
						setCellEditor(null);
						void cache.invalidateQueries({
							queryKey: ["orderDocumentTemplates", userId],
						});
					}}
					onRefresh={() => {
						setCellEditor(null);
						void cache.invalidateQueries({
							queryKey: ["orderDocumentTemplates", userId],
						});
					}}
				/>
			) : null}
			{structureEditor ? (
				<OrderDocumentTemplateStructureEditor
					key={`${userId}:${structureEditor.id}`}
					userId={userId}
					template={structureEditor}
					onClose={() => setStructureEditor(null)}
					onSaved={() => {
						setStructureEditor(null);
						void cache.invalidateQueries({
							queryKey: ["orderDocumentTemplates", userId],
						});
					}}
				/>
			) : null}
		</>
	);
}
