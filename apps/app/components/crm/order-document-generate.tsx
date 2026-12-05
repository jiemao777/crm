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
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Spinner } from "@crm/ui/components/spinner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { z } from "zod";
import { useLanguage } from "@/lib/i18n";
import {
	orderDocumentExportSteps,
	orderedOrderDocumentExportSteps,
	updateOrderDocumentExportSteps,
} from "@/lib/order-document-export-steps";
import { orderDocumentStructureOperation } from "@/lib/order-document-structure-draft";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess, useRecordAccess } from "@/lib/use-access";
import { CustomerDocumentFolderTree } from "./customer-document-folder-tree";
import { OrderDocumentExportStructure } from "./order-document-export-structure";
import { OrderDocumentGridPreview } from "./order-document-grid-preview";
import {
	OrderDocumentPrintSettings,
	orderDocumentPrintSettings,
} from "./order-document-print-settings";
import {
	OrderDocumentTemplateCellEditor,
	orderDocumentCellEdit,
} from "./order-document-template-cell-editor";
import { OrderDocumentTemplateManager } from "./order-document-template-manager";

const pendingGeneration = z
	.object({
		requestId: z.uuidv4(),
		folderId: z.string().nullable(),
		templateId: z.string().min(1),
		templateVersion: z.number().int().positive(),
		expectedSnapshotSha256: z.string().regex(/^[0-9a-f]{64}$/),
		edits: z.array(orderDocumentCellEdit).min(1).max(200).optional(),
		printSettings: orderDocumentPrintSettings.optional(),
		structureOperations: z
			.array(orderDocumentStructureOperation)
			.min(1)
			.max(100)
			.optional(),
		exportSteps: orderDocumentExportSteps.optional(),
		format: z.enum(["XLSX", "PDF"]).default("XLSX"),
	})
	.strict();
const templateList = z.array(
	z.object({
		id: z.string(),
		name: z.string(),
		version: z.number().int().positive(),
		kind: z.enum(["PI", "CI", "PL", "CONTRACT"]).default("PI"),
		builtIn: z.boolean().default(false),
	}),
);
const orderPreview = z.object({
	sha256: z.string().regex(/^[0-9a-f]{64}$/),
	numberedSha256: z
		.string()
		.regex(/^[0-9a-f]{64}$/)
		.optional(),
	snapshot: z.object({
		order: z.object({
			number: z.string(),
			currency: z.string(),
			totalAmount: z.string(),
		}),
	}),
});

async function responseBody(response: Response) {
	const body: unknown = await response.json();
	if (!response.ok)
		throw new Error(
			z.object({ message: z.string() }).safeParse(body).data?.message ??
				"单据操作失败 / Document operation failed",
		);
	return body;
}

export function OrderDocumentGenerate({
	companyId,
	orderId,
	shipmentId,
}: {
	companyId: string;
	orderId: string;
	shipmentId?: string;
}) {
	const { language } = useLanguage();
	const zh = language === "zh";
	const templateSelectId = useId();
	const trpc = useTRPC();
	const cache = useQueryClient();
	const access = useAccess();
	const record = useRecordAccess("company", companyId, true);
	const permission = access.permission;
	const allowed =
		!!permission &&
		(permission.enabled
			? access.can("company", "read") &&
				access.can("company", "update") &&
				record.can("read") &&
				record.can("update")
			: permission.systemRole === "owner" || permission.systemRole === "admin");
	const [open, setOpen] = useState(false);
	const [editingExport, setEditingExport] = useState(false);
	const [generated, setGenerated] = useState(false);
	const [recoveryError, setRecoveryError] = useState<string | null>(null);
	const [draft, setDraft] = useState<{
		requestId: string;
		folderId: string | null;
		templateId: string | null;
		templateVersion: number;
		expectedSnapshotSha256?: string;
		edits?: z.infer<typeof orderDocumentCellEdit>[];
		printSettings?: z.infer<typeof orderDocumentPrintSettings>;
		structureOperations?: z.infer<typeof orderDocumentStructureOperation>[];
		exportSteps?: z.infer<typeof orderDocumentExportSteps>;
		format?: "XLSX" | "PDF";
	}>(() => ({
		requestId: crypto.randomUUID(),
		folderId: null,
		templateId: null,
		templateVersion: 1,
	}));
	const requestKey = permission
		? `crm:pending-order-generation:${JSON.stringify(shipmentId ? [permission.userId, companyId, orderId, shipmentId] : [permission.userId, companyId, orderId])}`
		: null;
	const templates = useQuery({
		queryKey: ["orderDocumentTemplates", permission?.userId],
		enabled: open && allowed,
		queryFn: async () =>
			templateList.parse(
				await responseBody(
					await fetch("/api/order-document-templates", {
						credentials: "include",
					}),
				),
			),
	});
	const preview = useQuery({
		queryKey: [
			"orderDocumentPreview",
			permission?.userId,
			companyId,
			orderId,
			shipmentId,
		],
		enabled: open && allowed,
		queryFn: async () =>
			orderPreview.parse(
				await responseBody(
					await fetch(
						`/api/order-documents/${encodeURIComponent(companyId)}/orders/${encodeURIComponent(orderId)}/preview${shipmentId ? `?shipmentId=${encodeURIComponent(shipmentId)}` : ""}`,
						{ credentials: "include" },
					),
				),
			),
	});
	const selectable = templates.data?.filter(
		(template) => !shipmentId || template.kind !== "PI",
	);
	const selected = selectable?.find(
		(template) => template.id === draft.templateId,
	);
	const editingAllowed = selected?.kind === "PI";
	const snapshotSha256 = editingAllowed
		? preview.data?.sha256
		: (preview.data?.numberedSha256 ?? preview.data?.sha256);
	const capabilities = useQuery({
		queryKey: ["orderDocumentCapabilities", permission?.userId, companyId],
		enabled: open && allowed,
		staleTime: 0,
		refetchInterval: 15000,
		retry: false,
		queryFn: async ({ signal }) =>
			z
				.object({ pdf: z.boolean() })
				.parse(
					await responseBody(
						await fetch(
							`/api/order-documents/${encodeURIComponent(companyId)}/capabilities`,
							{ credentials: "include", signal },
						),
					),
				),
	});
	const ready =
		allowed &&
		!recoveryError &&
		!templates.isError &&
		!preview.isError &&
		!!snapshotSha256 &&
		!!selected &&
		((draft.format ?? "XLSX") !== "PDF" ||
			(capabilities.data?.pdf === true &&
				!capabilities.isError &&
				!capabilities.isFetching));
	const refresh = () =>
		Promise.all([
			cache.invalidateQueries({
				queryKey: trpc.companies.documentList.pathKey(),
			}),
			cache.invalidateQueries({ queryKey: trpc.access.me.pathKey() }),
			cache.invalidateQueries({
				queryKey: trpc.access.recordPermissions.pathKey(),
			}),
			cache.invalidateQueries({ queryKey: trpc.deals.orders.pathKey() }),
			cache.invalidateQueries({
				queryKey: trpc.deals.orderDocuments.pathKey(),
			}),
			cache.invalidateQueries({ queryKey: ["orderDocumentTemplates"] }),
			cache.invalidateQueries({ queryKey: ["orderDocumentPreview"] }),
		]);
	const mutation = useMutation({
		mutationFn: async () => {
			if (!ready || !requestKey || !preview.data)
				throw new Error(
					zh ? "请确认订单和模板权限" : "Confirm order and template access",
				);
			const input = pendingGeneration.parse({
				...draft,
				expectedSnapshotSha256: draft.expectedSnapshotSha256 ?? snapshotSha256,
			});
			sessionStorage.setItem(requestKey, JSON.stringify(input));
			setDraft(input);
			return z
				.object({
					id: z.string(),
					name: z.string(),
					version: z.number().int().positive(),
				})
				.parse(
					await responseBody(
						await fetch(
							`/api/order-documents/${encodeURIComponent(companyId)}/generate`,
							{
								method: "POST",
								credentials: "include",
								headers: { "content-type": "application/json" },
								body: JSON.stringify({ ...input, orderId, shipmentId }),
							},
						),
					),
				);
		},
		onSuccess: async () => {
			if (requestKey) {
				try {
					sessionStorage.removeItem(requestKey);
				} catch {}
			}
			setGenerated(true);
			setOpen(false);
			await refresh();
		},
		onError: refresh,
	});
	const previewDownload = useMutation({
		mutationFn: async () => {
			if (!ready || !preview.data)
				throw new Error(
					zh ? "请确认订单和模板权限" : "Confirm order and template access",
				);
			const response = await fetch(
				`/api/order-documents/${encodeURIComponent(companyId)}/preview-file`,
				{
					method: "POST",
					credentials: "include",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({
						orderId,
						shipmentId,
						templateId: draft.templateId,
						templateVersion: draft.templateVersion,
						expectedSnapshotSha256:
							draft.expectedSnapshotSha256 ?? snapshotSha256,
						edits: draft.edits,
						printSettings: draft.printSettings,
						structureOperations: draft.structureOperations,
						exportSteps: draft.exportSteps,
						format: draft.format ?? "XLSX",
					}),
				},
			);
			if (!response.ok) await responseBody(response);
			if (
				!response.headers
					.get("content-type")
					?.startsWith(
						(draft.format ?? "XLSX") === "PDF"
							? "application/pdf"
							: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
					)
			)
				throw new Error(
					zh ? "预览文件格式无效" : "Invalid preview file format",
				);
			const blob = await response.blob();
			const encodedFilename = response.headers
				.get("content-disposition")
				?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
			const filename = encodedFilename
				? decodeURIComponent(encodedFilename)
				: "order-preview.xlsx";
			const url = URL.createObjectURL(blob);
			try {
				const link = document.createElement("a");
				link.href = url;
				link.download = filename;
				document.body.append(link);
				link.click();
				link.remove();
			} finally {
				setTimeout(() => URL.revokeObjectURL(url), 1000);
			}
		},
		onError: refresh,
	});
	const busy = mutation.isPending || previewDownload.isPending;
	if (!allowed) return null;
	return (
		<>
			<Button
				variant="ghost"
				disabled={generated || busy}
				onClick={() => {
					mutation.reset();
					previewDownload.reset();
					setRecoveryError(null);
					try {
						const saved = requestKey
							? sessionStorage.getItem(requestKey)
							: null;
						if (saved) setDraft(pendingGeneration.parse(JSON.parse(saved)));
					} catch {
						setRecoveryError(
							zh
								? "无法恢复上次生成，请检查浏览器存储后重试"
								: "Unable to recover the previous generation. Check browser storage and retry.",
						);
					}
					setOpen(true);
				}}
			>
				{generated
					? zh
						? "已生成到客户文档"
						: "Generated to customer documents"
					: zh
						? "生成单据"
						: "Generate document"}
			</Button>
			<Dialog
				open={open}
				onOpenChange={(value) => {
					if (!busy) {
						setOpen(value);
						if (!value) setEditingExport(false);
					}
				}}
			>
				<DialogContent size="wide" scrollable>
					<DialogHeader>
						<DialogTitle>
							{zh ? "生成订单单据" : "Generate order document"}
						</DialogTitle>
						<DialogDescription>
							{preview.data
								? `${preview.data.snapshot.order.number} · ${preview.data.snapshot.order.currency} ${preview.data.snapshot.order.totalAmount}`
								: zh
									? "选择Excel模板并保存到客户文档"
									: "Select an Excel template and save to customer documents"}
						</DialogDescription>
					</DialogHeader>
					{templates.isPending || preview.isPending ? <Spinner /> : null}
					<FieldGroup>
						<Field>
							<FieldLabel htmlFor={templateSelectId}>
								{zh ? "单据模板" : "Document template"}
							</FieldLabel>
							<Select
								value={
									draft.templateId
										? `${draft.templateId}:${draft.templateVersion}`
										: ""
								}
								disabled={busy || templates.isPending}
								onValueChange={(value) => {
									const template = selectable?.find(
										(item) => `${item.id}:${item.version}` === value,
									);
									if (template)
										setDraft({
											...draft,
											templateId: template.id,
											templateVersion: template.version,
											requestId: crypto.randomUUID(),
											expectedSnapshotSha256: undefined,
											edits: undefined,
											printSettings: undefined,
											structureOperations: undefined,
											exportSteps: undefined,
										});
								}}
							>
								<SelectTrigger id={templateSelectId}>
									<SelectValue
										placeholder={zh ? "选择模板" : "Select template"}
									/>
								</SelectTrigger>
								<SelectContent>
									{selectable?.map((template) => (
										<SelectItem
											key={template.id}
											value={`${template.id}:${template.version}`}
										>
											{template.builtIn && language !== "en"
												? {
														PI: "形式发票",
														CI:
															language === "zh-Hant" ? "商業發票" : "商业发票",
														PL: language === "zh-Hant" ? "裝箱單" : "装箱单",
														CONTRACT:
															language === "zh-Hant" ? "銷售合約" : "销售合同",
													}[template.kind]
												: template.name}{" "}
											· v{template.version}
										</SelectItem>
									))}
									{selected && selected.version !== draft.templateVersion ? (
										<SelectItem
											value={`${selected.id}:${draft.templateVersion}`}
										>
											{selected.name} · v{draft.templateVersion}
										</SelectItem>
									) : null}
								</SelectContent>
							</Select>
						</Field>
						<Field>
							<FieldLabel>{zh ? "导出格式" : "Export format"}</FieldLabel>
							<Select
								value={draft.format ?? "XLSX"}
								disabled={busy || !selected || !preview.data}
								onValueChange={(format) => {
									if (
										(format !== "PDF" && format !== "XLSX") ||
										!requestKey ||
										!preview.data ||
										busy
									)
										return;
									try {
										const next = pendingGeneration.parse({
											...draft,
											format,
											requestId: crypto.randomUUID(),
											expectedSnapshotSha256:
												draft.expectedSnapshotSha256 ?? snapshotSha256,
										});
										sessionStorage.setItem(requestKey, JSON.stringify(next));
										setDraft(next);
										setRecoveryError(null);
									} catch {
										setRecoveryError(
											zh
												? "无法保存导出格式，请检查浏览器存储"
												: "Cannot save export format. Check browser storage.",
										);
									}
								}}
							>
								<SelectTrigger aria-label={zh ? "导出格式" : "Export format"}>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="XLSX">Excel</SelectItem>
									<SelectItem
										value="PDF"
										disabled={
											!capabilities.data?.pdf ||
											capabilities.isError ||
											capabilities.isFetching
										}
									>
										PDF
									</SelectItem>
								</SelectContent>
							</Select>
						</Field>
					</FieldGroup>
					{capabilities.isError || capabilities.data?.pdf === false ? (
						<Alert>
							<AlertDescription>
								{zh
									? "PDF 转换暂不可用，可继续导出 Excel。"
									: "PDF conversion is unavailable. Excel export is available."}
							</AlertDescription>
						</Alert>
					) : null}
					{permission ? (
						<OrderDocumentTemplateManager userId={permission.userId} />
					) : null}
					{permission && draft.templateId && preview.data ? (
						<Button
							variant="outline"
							disabled={!ready || busy}
							onClick={() => setEditingExport(true)}
						>
							{zh ? "编辑导出副本" : "Edit export copy"}
						</Button>
					) : null}
					{editingAllowed && permission && selected && preview.data ? (
						<OrderDocumentExportStructure
							companyId={companyId}
							disabled={!ready || busy}
							previewInput={{
								orderId,
								templateId: selected.id,
								templateVersion: draft.templateVersion,
								expectedSnapshotSha256:
									draft.expectedSnapshotSha256 ?? preview.data.sha256,
								edits: draft.edits,
								printSettings: draft.printSettings,
								structureOperations: draft.structureOperations,
								exportSteps: draft.exportSteps,
							}}
							steps={orderedOrderDocumentExportSteps(draft)}
							onApply={(operation) => {
								if (!requestKey || !ready || busy)
									throw new Error(
										zh ? "无法保存导出草稿" : "Cannot save export draft",
									);
								const next = pendingGeneration.parse({
									...updateOrderDocumentExportSteps(draft, {
										kind: "STRUCTURE",
										operations: [operation],
									}),
									requestId: crypto.randomUUID(),
									expectedSnapshotSha256:
										draft.expectedSnapshotSha256 ?? preview.data.sha256,
								});
								sessionStorage.setItem(requestKey, JSON.stringify(next));
								setDraft(next);
							}}
							onUndo={() => {
								if (!requestKey || !ready || busy)
									throw new Error(
										zh ? "无法保存导出草稿" : "Cannot save export draft",
									);
								const next = pendingGeneration.parse({
									...updateOrderDocumentExportSteps(draft, null),
									requestId: crypto.randomUUID(),
									expectedSnapshotSha256:
										draft.expectedSnapshotSha256 ?? preview.data.sha256,
								});
								sessionStorage.setItem(requestKey, JSON.stringify(next));
								setDraft(next);
							}}
						/>
					) : null}
					{editingAllowed && permission && selected && preview.data ? (
						<OrderDocumentPrintSettings
							key={`${draft.templateId}:${draft.templateVersion}`}
							userId={permission.userId}
							companyId={companyId}
							orderId={orderId}
							templateId={selected.id}
							templateVersion={draft.templateVersion}
							expectedSnapshotSha256={
								draft.expectedSnapshotSha256 ?? preview.data.sha256
							}
							value={draft.printSettings ?? []}
							disabled={!ready || busy}
							onChange={(printSettings) => {
								if (!requestKey || !preview.data || !ready || busy)
									throw new Error(
										zh ? "无法保存页面设置" : "Cannot save page settings",
									);
								const next = pendingGeneration.parse({
									...draft,
									printSettings: printSettings.length
										? printSettings
										: undefined,
									requestId: crypto.randomUUID(),
									expectedSnapshotSha256:
										draft.expectedSnapshotSha256 ?? preview.data.sha256,
								});
								sessionStorage.setItem(requestKey, JSON.stringify(next));
								setDraft(next);
							}}
						/>
					) : null}
					{editingAllowed &&
					permission &&
					selected &&
					preview.data &&
					editingExport ? (
						<OrderDocumentTemplateCellEditor
							userId={permission.userId}
							template={{ ...selected, version: draft.templateVersion }}
							onClose={() => setEditingExport(false)}
							onSaved={() => setEditingExport(false)}
							onRefresh={() => void refresh()}
							exportDraft={{
								companyId,
								orderId,
								expectedSnapshotSha256:
									draft.expectedSnapshotSha256 ?? preview.data.sha256,
								edits: draft.edits ?? [],
								structureOperations: draft.structureOperations,
								exportSteps: draft.exportSteps,
								onApply: (edits) => {
									if (!requestKey || !preview.data || !ready || busy)
										throw new Error(
											zh ? "无法保存导出草稿" : "Cannot save export draft",
										);
									const next = pendingGeneration.parse({
										...draft,
										edits: edits.length ? edits : undefined,
										requestId: crypto.randomUUID(),
										expectedSnapshotSha256:
											draft.expectedSnapshotSha256 ?? preview.data.sha256,
									});
									sessionStorage.setItem(requestKey, JSON.stringify(next));
									setDraft(next);
								},
							}}
						/>
					) : null}
					{permission && draft.templateId && preview.data ? (
						<OrderDocumentGridPreview
							key={`${permission.userId}:${draft.templateId}:${draft.templateVersion}:${preview.data.sha256}`}
							userId={permission.userId}
							companyId={companyId}
							orderId={orderId}
							templateId={draft.templateId}
							templateVersion={draft.templateVersion}
							expectedSnapshotSha256={
								draft.expectedSnapshotSha256 ?? preview.data.sha256
							}
							edits={draft.edits}
							printSettings={draft.printSettings}
							structureOperations={draft.structureOperations}
							exportSteps={draft.exportSteps}
							allowed={ready && !busy}
						/>
					) : null}
					{selectable?.length === 0 ? (
						<Alert>
							<AlertDescription>
								{zh
									? "暂无单据模板，请先上传模板"
									: "No document templates. Upload a template first."}
							</AlertDescription>
						</Alert>
					) : null}
					<CustomerDocumentFolderTree
						companyId={companyId}
						publicPool={false}
						permissionKey={JSON.stringify(permission)}
						selected={draft.folderId}
						disabled={busy}
						hideAll
						onSelect={(folderId) => {
							if (!busy && (folderId ?? null) !== draft.folderId)
								setDraft({
									...draft,
									folderId: folderId ?? null,
									requestId: crypto.randomUUID(),
									expectedSnapshotSha256:
										draft.edits || draft.printSettings
											? draft.expectedSnapshotSha256
											: undefined,
								});
						}}
					/>
					{recoveryError ||
					mutation.error ||
					previewDownload.error ||
					templates.error ||
					preview.error ? (
						<Alert variant="destructive">
							<AlertDescription>
								{recoveryError ??
									mutation.error?.message ??
									previewDownload.error?.message ??
									templates.error?.message ??
									preview.error?.message}
							</AlertDescription>
						</Alert>
					) : null}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={busy}
							onClick={() => setOpen(false)}
						>
							{zh ? "取消" : "Cancel"}
						</Button>
						<Button
							variant="outline"
							disabled={!ready || busy}
							onClick={() => previewDownload.mutate()}
						>
							{previewDownload.isPending
								? zh
									? "正在准备预览"
									: "Preparing preview"
								: zh
									? `下载${draft.format === "PDF" ? "PDF" : "Excel"}预览`
									: `Download ${draft.format === "PDF" ? "PDF" : "Excel"} preview`}
						</Button>
						<Button disabled={!ready || busy} onClick={() => mutation.mutate()}>
							{mutation.isPending
								? zh
									? "正在生成"
									: "Generating"
								: zh
									? "生成并归档"
									: "Generate and archive"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
