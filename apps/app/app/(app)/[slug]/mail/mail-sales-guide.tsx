"use client";

import {
	type MailDocument,
	mailDocumentText,
	plainMailDocument,
	readMailDocument,
	renderMailDocument,
} from "@crm/db/mail-content";
import {
	SALES_GUIDE_DEFAULT_FLOW,
	SALES_GUIDE_DEFAULTS,
	SALES_GUIDE_DOCUMENT_TEMPLATES,
	type SalesGuideEntry,
	type SalesGuideKind,
	type SalesGuideLink,
	salesGuideLinks,
} from "@crm/db/mail-sales-guide";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Input } from "@crm/ui/components/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import {
	SettingsActionBar,
	SettingsEmpty,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@crm/ui/components/tabs";
import { Textarea } from "@crm/ui/components/textarea";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	ArrowDownWideNarrow,
	ArrowLeftRight,
	Filter,
	Pencil,
	Plus,
	Search,
	Trash2,
} from "lucide-react";
import { useParams } from "next/navigation";
import { lazy, Suspense, useId, useState } from "react";
import { toast } from "sonner";
import { useMailEditorLabels } from "@/lib/mail-editor-labels";
import { useTRPC } from "@/lib/trpc/client";
import { SalesGuideLinks } from "./sales-guide-links";

type Edit = {
	links: SalesGuideLink[];
	document?: MailDocument;
	id?: string;
	expectedVersion?: number;
	kind: SalesGuideKind;
	title: string;
	body: string;
	scope: "PERSONAL" | "TEAM";
	file?: { filename: string; contentBase64: string };
};
const names = { script: "话术", document: "文档", advice: "建议" };
const MailEditor = lazy(() =>
	import("@crm/ui/components/mail-editor").then((module) => ({
		default: module.MailEditor,
	})),
);

export function MailSalesGuide({
	appearance,
	canReply,
	onReply,
	management = false,
	fixedKind,
}: {
	appearance?: "settings";
	management?: boolean;
	fixedKind?: SalesGuideKind;
	canReply: boolean;
	onReply: (body: string, document?: MailDocument) => Promise<boolean>;
}) {
	const { slug } = useParams<{ slug: string }>();
	const editorId = useId();
	const [association, setAssociation] = useState("all");
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const labels = useMailEditorLabels();
	const settingsAppearance = appearance === "settings";
	const editDialog = useDialogReturnFocus();
	const previewDialog = useDialogReturnFocus();
	const deleteDialog = useDialogReturnFocus();
	const templateDialog = useDialogReturnFocus();
	const [page, setPage] = useState(0);
	const save = useMutation(trpc.mailLibrary.saveGuide.mutationOptions());
	const remove = useMutation(trpc.mailLibrary.removeGuide.mutationOptions());
	const [stageIndex, setStageIndex] = useState(0);
	const [flowId, setFlowId] = useState("standard");
	const [stepId, setStep] = useState("standard-step-0-0");
	const configuration = useQuery(
		trpc.mailLibrary.guideConfiguration.queryOptions(),
	);
	const flows = configuration.data?.flows ?? [SALES_GUIDE_DEFAULT_FLOW];
	const [selectedKind, setKind] = useState<SalesGuideKind>("script");
	const kind = fixedKind ?? selectedKind;
	const [search, setSearch] = useState("");
	const [searchOpen, setSearchOpen] = useState(false);
	const [scope, setScope] = useState("all");
	const [oldest, setOldest] = useState(false);
	const [flowOpen, setFlowOpen] = useState(false);
	const [edit, setEdit] = useState<Edit | null>(null);
	const [preview, setPreview] = useState<SalesGuideEntry | null>(null);
	const [deleting, setDeleting] = useState<SalesGuideEntry | null>(null);
	const [templatesOpen, setTemplatesOpen] = useState(false);
	const [replying, setReplying] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const flow =
		flows.find((item) => item.id === flowId) ??
		flows[0] ??
		SALES_GUIDE_DEFAULT_FLOW;
	const stage = flow.stages[stageIndex] ??
		flow.stages[0] ?? { id: "", name: "暂无阶段", steps: [] };
	const stepEntry =
		stage.steps.find((item) => item.id === stepId) ?? stage.steps[0];
	const step = stepEntry?.name ?? "";
	const selectedLink = stepEntry
		? {
				flowId: flow.id,
				stageId: stage.id,
				stepId: stepEntry.id,
				stage: stage.name,
				step,
			}
		: undefined;
	const query = useQuery(
		trpc.mailLibrary.salesGuide.queryOptions(
			{
				page,
				kind,
				search,
				scope: scope === "TEAM" || scope === "PERSONAL" ? scope : undefined,
				link: management ? undefined : selectedLink,
				unlinked: management && association === "unlinked",
			},
			{ enabled: management || !!selectedLink },
		),
	);
	const rows = [
		...(query.data?.rows ?? []),
		...(management ? [] : SALES_GUIDE_DEFAULTS),
	].filter(
		(row) =>
			(management
				? association === "all" || salesGuideLinks(row).length === 0
				: salesGuideLinks(row).some(
						(link) => link.stepId === selectedLink?.stepId,
					)) &&
			row.kind === kind &&
			(scope === "all" || row.scope === scope) &&
			`${row.title} ${row.body} ${row.filename ?? ""}`
				.toLowerCase()
				.includes(search.toLowerCase()),
	);
	if (oldest) rows.reverse();
	const busy = save.isPending || remove.isPending || replying;
	function newEntry(nextKind = kind) {
		setError(null);
		setEdit({
			kind: nextKind,
			title: "",
			body: "",
			scope: "PERSONAL",
			links: management || !selectedLink ? [] : [selectedLink],
		});
	}
	async function persist() {
		if (!edit || busy) return;
		try {
			await save.mutateAsync({ ...edit, stage: stage.name, step });
			await queryClient.invalidateQueries({
				queryKey: trpc.mailLibrary.salesGuide.pathKey(),
			});
			await query.refetch();
			setEdit(null);
			toast.success("已保存到谈单指南");
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
		}
	}
	async function reply(body: string, document?: unknown) {
		setReplying(true);
		try {
			if (
				await onReply(body, document ? readMailDocument(document) : undefined)
			) {
				setPreview(null);
				toast.success("已插入回复草稿，请核对后发送");
			}
		} finally {
			setReplying(false);
		}
	}
	const associationFilter = (
		<select
			aria-label="关联状态"
			value={association}
			onChange={(event) => {
				setAssociation(event.target.value);
				setPage(0);
			}}
		>
			<option value="all">全部环节</option>
			<option value="unlinked">未关联环节</option>
		</select>
	);
	const toolbar = (
		<div
			className={
				settingsAppearance
					? "flex flex-wrap items-center justify-end gap-1"
					: "flex justify-end gap-1 my-2"
			}
			role="toolbar"
			aria-label="指南操作"
		>
			{kind === "script" ? (
				<Popover>
					<PopoverTrigger asChild>
						<Button
							size={settingsAppearance ? "sm" : "icon-sm"}
							variant={settingsAppearance ? "default" : "ghost"}
							aria-label="添加话术"
						>
							<Plus
								data-icon={settingsAppearance ? "inline-start" : undefined}
							/>
							{settingsAppearance && "添加话术"}
						</Button>
					</PopoverTrigger>
					<PopoverContent className="grid gap-1">
						<Button variant="ghost" asChild>
							<a
								href={`/${slug}/mail/sales-guide/import`}
								target="_blank"
								rel="noreferrer"
							>
								导入话术
							</a>
						</Button>
						<Button
							variant="ghost"
							onClick={(event) => {
								if (settingsAppearance)
									editDialog.rememberTrigger(event.currentTarget);
								newEntry("script");
							}}
						>
							新建话术
						</Button>
						{!fixedKind && (
							<Button variant="ghost" asChild>
								<a
									href={`/${slug}/mail/sales-guide`}
									target="_blank"
									rel="noreferrer"
								>
									话术列表
								</a>
							</Button>
						)}
					</PopoverContent>
				</Popover>
			) : kind === "document" ? (
				<Popover>
					<PopoverTrigger asChild>
						<Button
							size={settingsAppearance ? "sm" : "icon-sm"}
							variant={settingsAppearance ? "default" : "ghost"}
							aria-label="新建文档"
						>
							<Plus
								data-icon={settingsAppearance ? "inline-start" : undefined}
							/>
							{settingsAppearance && "新建文档"}
						</Button>
					</PopoverTrigger>
					<PopoverContent>
						<Button
							variant="ghost"
							onClick={(event) => {
								if (settingsAppearance) {
									templateDialog.rememberTrigger(event.currentTarget);
									editDialog.rememberTrigger(event.currentTarget);
								}
								setTemplatesOpen(true);
							}}
						>
							从模板库新建
						</Button>
						<Button
							variant="ghost"
							onClick={(event) => {
								if (settingsAppearance)
									editDialog.rememberTrigger(event.currentTarget);
								newEntry("document");
							}}
						>
							上传文件／新建文档
						</Button>
					</PopoverContent>
				</Popover>
			) : (
				<Button
					size={settingsAppearance ? "sm" : "icon-sm"}
					variant={settingsAppearance ? "default" : "ghost"}
					aria-label={`新建${names[kind]}`}
					onClick={(event) => {
						if (settingsAppearance)
							editDialog.rememberTrigger(event.currentTarget);
						newEntry();
					}}
				>
					<Plus data-icon={settingsAppearance ? "inline-start" : undefined} />
					{settingsAppearance && `新建${names[kind]}`}
				</Button>
			)}
			<Button
				size="icon-sm"
				variant="ghost"
				aria-label="搜索指南"
				aria-pressed={searchOpen}
				onClick={() => {
					setSearchOpen(!searchOpen);
					setSearch("");
				}}
			>
				<Search />
			</Button>
			<Popover>
				<PopoverTrigger asChild>
					<Button size="icon-sm" variant="ghost" aria-label="筛选指南来源">
						<Filter />
					</Button>
				</PopoverTrigger>
				<PopoverContent>
					<label className="grid gap-2">
						来源
						<select
							aria-label="指南来源"
							value={scope}
							onChange={(e) => {
								setScope(e.target.value);
								setPage(0);
							}}
						>
							<option value="all">全部</option>
							<option value="TEAM">公司</option>
							<option value="PERSONAL">个人</option>
						</select>
					</label>
				</PopoverContent>
			</Popover>
			<Button
				size="icon-sm"
				variant="ghost"
				aria-label="切换指南排序"
				aria-pressed={oldest}
				onClick={() => setOldest(!oldest)}
			>
				<ArrowDownWideNarrow />
			</Button>
		</div>
	);
	const emptyAction = (
		<Button
			variant="outline"
			size="sm"
			onClick={(event) => {
				if (kind === "document") {
					if (settingsAppearance) {
						templateDialog.rememberTrigger(event.currentTarget);
						editDialog.rememberTrigger(event.currentTarget);
					}
					setTemplatesOpen(true);
				} else {
					if (settingsAppearance)
						editDialog.rememberTrigger(event.currentTarget);
					newEntry();
				}
			}}
		>
			新建{names[kind]}
		</Button>
	);
	function entryActions(row: SalesGuideEntry) {
		return (
			<>
				<Button
					variant="link"
					size="xs"
					onClick={(event) => {
						if (settingsAppearance)
							previewDialog.rememberTrigger(event.currentTarget);
						setPreview(row);
					}}
				>
					预览
				</Button>
				{kind === "script" && !fixedKind ? (
					<Button
						variant="link"
						size="xs"
						disabled={!canReply || busy}
						onClick={() => void reply(row.body, row.document)}
					>
						快速回复
					</Button>
				) : kind === "document" && !row.id.startsWith("builtin") ? (
					<Button variant="link" size="xs" asChild>
						<a href={`/api/mail/library/assets/guide/${row.id}`} download>
							下载
						</a>
					</Button>
				) : null}
			</>
		);
	}
	return (
		<section
			className={settingsAppearance ? "grid min-w-0 gap-4" : "space-y-3"}
			data-slot="mail-sales-guide"
			aria-label="谈单指南资料库"
		>
			{management ? (
				!settingsAppearance && (
					<div className="flex items-center justify-between">
						{!fixedKind && <h1 className="text-lg font-semibold">话术列表</h1>}
						{associationFilter}
					</div>
				)
			) : (
				<div className="rounded-lg border p-3 space-y-3">
					<Popover open={flowOpen} onOpenChange={setFlowOpen}>
						<PopoverTrigger asChild>
							<Button variant="ghost" size="sm" aria-label="切换销售流程阶段">
								{flow.name} &gt; {stage.name}
								<ArrowLeftRight />
							</Button>
						</PopoverTrigger>
						<PopoverContent align="start">
							<div className="max-h-80 overflow-y-auto space-y-3">
								{flows.map((entryFlow) => (
									<div key={entryFlow.id}>
										<p className="mb-2 font-medium">
											{entryFlow.id === "standard" ? "默认 · " : ""}
											{entryFlow.name}
										</p>
										{entryFlow.stages.map((entry, index) => (
											<details
												key={entry.id}
												open={
													(entryFlow.id === flow.id && index === stageIndex) ||
													undefined
												}
											>
												<summary className="cursor-pointer py-1">
													{entry.name}
												</summary>
												{entry.steps.map((item) => (
													<Button
														key={item.id}
														variant="ghost"
														size="sm"
														onClick={() => {
															setFlowId(entryFlow.id);
															setStageIndex(index);
															setStep(item.id);
															setPage(0);
															setSearch("");
															setFlowOpen(false);
														}}
													>
														{item.name}
													</Button>
												))}
											</details>
										))}
									</div>
								))}
							</div>
							<Button variant="link" asChild>
								<a
									href={`/${slug}/mail/sales-guide/flows`}
									target="_blank"
									rel="noreferrer"
								>
									销售流程管理
								</a>
							</Button>
						</PopoverContent>
					</Popover>
					<section className="flex flex-wrap gap-1" aria-label="销售步骤">
						{stage.steps.map((item) => (
							<Button
								key={item.id}
								size="xs"
								variant={item.id === stepEntry?.id ? "secondary" : "ghost"}
								aria-pressed={item.id === stepEntry?.id}
								onClick={() => {
									setStep(item.id);
									setPage(0);
									setSearch("");
								}}
							>
								{item.name}
							</Button>
						))}
					</section>
				</div>
			)}
			<div className={settingsAppearance ? "min-w-0" : "rounded-lg border p-3"}>
				<Tabs
					value={kind}
					onValueChange={(value) => {
						setKind(value as SalesGuideKind);
						setPage(0);
						setSearch("");
					}}
				>
					{!fixedKind && (
						<TabsList variant="line">
							{Object.entries(names).map(([value, label]) => (
								<TabsTrigger key={value} value={value}>
									{label}
								</TabsTrigger>
							))}
						</TabsList>
					)}
					{settingsAppearance ? (
						<SettingsActionBar actions={toolbar}>
							{associationFilter}
						</SettingsActionBar>
					) : (
						toolbar
					)}
					{searchOpen ? (
						<Input
							aria-label="搜索话术文档建议"
							placeholder="搜索标题或内容"
							value={search}
							maxLength={200}
							onChange={(e) => {
								setSearch(e.target.value);
								setPage(0);
							}}
						/>
					) : null}
					{!management && !selectedLink ? (
						<p className="py-6 text-muted-foreground">
							该流程尚未添加环节，请先到销售流程管理中配置。
						</p>
					) : query.isPending ? (
						<p role="status">正在加载…</p>
					) : query.error ? (
						<div role="alert">
							<p>{query.error.message}</p>
							<Button onClick={() => void query.refetch()}>重试</Button>
						</div>
					) : (
						<TabsContent
							value={kind}
							{...(fixedKind && {
								role: "presentation",
								"aria-labelledby": undefined,
								tabIndex: undefined,
							})}
						>
							{rows.length ? (
								<ul className="space-y-2">
									{rows.map((row) => (
										<li
											key={row.id}
											className="bg-muted/40 p-3 space-y-2"
											data-guide-id={row.id}
										>
											<div className="flex items-start justify-between gap-2">
												<h4 className="text-sm font-medium">
													<span className="mr-1 text-xs text-muted-foreground">
														{row.id.startsWith("builtin")
															? "示例"
															: row.scope === "TEAM"
																? "公司"
																: "个人"}
													</span>
													{row.title}
												</h4>
												{row.canEdit ? (
													<div className="flex">
														<Button
															size="icon-xs"
															variant="ghost"
															aria-label={`编辑${row.title}`}
															onClick={(event) => {
																if (settingsAppearance)
																	editDialog.rememberTrigger(
																		event.currentTarget,
																	);
																setError(null);
																setEdit({
																	id: row.id,
																	links: salesGuideLinks(row),
																	expectedVersion: row.version,
																	kind: row.kind,
																	title: row.title,
																	body: row.body,
																	document: row.document
																		? readMailDocument(row.document)
																		: undefined,
																	scope: row.scope,
																});
															}}
														>
															<Pencil />
														</Button>
														<Button
															size="icon-xs"
															variant={
																settingsAppearance
																	? "destructive-link"
																	: "ghost"
															}
															aria-label={`删除${row.title}`}
															onClick={(event) => {
																if (settingsAppearance)
																	deleteDialog.rememberTrigger(
																		event.currentTarget,
																	);
																setDeleting(row);
															}}
														>
															<Trash2 />
														</Button>
													</div>
												) : null}
											</div>
											<p
												className={
													kind === "advice"
														? "whitespace-pre-wrap text-sm leading-6"
														: "line-clamp-2 text-xs leading-5 text-muted-foreground"
												}
											>
												{row.body || row.filename}
											</p>
											<p className="text-xs text-muted-foreground">
												{salesGuideLinks(row)
													.map((link) => link.step)
													.join("、") || "未关联环节"}
											</p>
											{row.filename ? (
												<p className="break-all text-xs text-muted-foreground">
													{row.filename} · {Math.ceil((row.size ?? 0) / 1024)}{" "}
													KB
												</p>
											) : null}
											<div className="flex justify-end gap-2">
												{settingsAppearance ? (
													<SettingsRowActions>
														{entryActions(row)}
													</SettingsRowActions>
												) : (
													entryActions(row)
												)}
											</div>
										</li>
									))}
								</ul>
							) : settingsAppearance ? (
								<SettingsEmpty>
									<div className="grid justify-items-center gap-3">
										<span>暂无相关{names[kind]}</span>
										{emptyAction}
									</div>
								</SettingsEmpty>
							) : (
								<div className="py-10 text-center space-y-3">
									<p className="text-muted-foreground">暂无相关{names[kind]}</p>
									{emptyAction}
								</div>
							)}
							{page > 0 || query.data?.truncated ? (
								<div
									className={
										settingsAppearance
											? "mt-4 flex flex-wrap items-center justify-end gap-2"
											: "mt-4 flex items-center justify-between"
									}
								>
									<Button
										variant="outline"
										size="sm"
										disabled={!page}
										onClick={() => setPage(page - 1)}
									>
										上一页
									</Button>
									<span className="text-xs">第 {page + 1} 页</span>
									<Button
										variant="outline"
										size="sm"
										disabled={!query.data?.truncated}
										onClick={() => setPage(page + 1)}
									>
										下一页
									</Button>
								</div>
							) : null}
						</TabsContent>
					)}
				</Tabs>
			</div>
			<Dialog
				open={!!preview}
				onOpenChange={(open) => {
					if (!open) setPreview(null);
				}}
			>
				<DialogContent
					onCloseAutoFocus={
						settingsAppearance ? previewDialog.restoreFocus : undefined
					}
				>
					<DialogHeader>
						<DialogTitle>{preview?.title}</DialogTitle>
					</DialogHeader>
					<p className="text-xs text-muted-foreground">
						{preview
							? salesGuideLinks(preview)
									.map((link) => `${link.stage} > ${link.step}`)
									.join("、") || "未关联环节"
							: ""}
					</p>
					{preview?.document ? (
						<iframe
							title="话术内容预览"
							sandbox=""
							className="h-72 w-full border-0"
							srcDoc={renderMailDocument(preview.document).html}
						/>
					) : (
						<div className="max-h-96 overflow-y-auto whitespace-pre-wrap break-words text-sm leading-6">
							{preview?.body || "此文档为上传文件，请下载后查看。"}
						</div>
					)}
					{preview?.filename ? <p>{preview.filename}</p> : null}
					<DialogFooter>
						{preview?.kind === "script" && !fixedKind ? (
							<Button
								disabled={!canReply || busy}
								onClick={() => void reply(preview.body, preview.document)}
							>
								快速回复
							</Button>
						) : preview?.kind === "document" ? (
							<Button asChild>
								<a
									href={`/api/mail/library/assets/guide/${preview.id}`}
									download
								>
									下载文档
								</a>
							</Button>
						) : null}
					</DialogFooter>
				</DialogContent>
			</Dialog>
			<Dialog open={templatesOpen} onOpenChange={setTemplatesOpen}>
				<DialogContent
					onCloseAutoFocus={
						settingsAppearance && !edit
							? templateDialog.restoreFocus
							: undefined
					}
				>
					<DialogHeader>
						<DialogTitle>从模板库新建文档</DialogTitle>
					</DialogHeader>
					<p className="text-sm text-muted-foreground">
						选择空白业务模板，填写实际信息后保存到当前步骤。
					</p>
					{SALES_GUIDE_DOCUMENT_TEMPLATES.map((template) => (
						<Button
							key={template.title}
							variant="outline"
							onClick={() => {
								setTemplatesOpen(false);
								setError(null);
								setEdit({
									kind: "document",
									scope: "PERSONAL",
									links: selectedLink && !fixedKind ? [selectedLink] : [],
									...template,
								});
							}}
						>
							{template.title}
						</Button>
					))}
				</DialogContent>
			</Dialog>
			<Dialog
				open={!!edit}
				onOpenChange={(open) => {
					if (!open && !busy) setEdit(null);
				}}
			>
				<DialogContent
					size="wide"
					onCloseAutoFocus={
						settingsAppearance ? editDialog.restoreFocus : undefined
					}
					scrollable
					className="sm:max-w-[750px] p-6 [--background:var(--card)]"
				>
					<DialogHeader>
						<DialogTitle>
							{edit?.id ? "编辑" : "新建"}
							{edit ? names[edit.kind] : ""}
						</DialogTitle>
					</DialogHeader>
					{edit ? (
						<form
							className="grid gap-4"
							onSubmit={(e) => {
								e.preventDefault();
								void persist();
							}}
						>
							<fieldset className="grid gap-2">
								<legend className="mb-2">选择分类</legend>
								<div className="flex gap-6">
									<label className="flex gap-2 items-center">
										<input
											type="radio"
											name="guide-scope"
											checked={edit.scope === "PERSONAL"}
											onChange={() => setEdit({ ...edit, scope: "PERSONAL" })}
										/>
										个人{names[edit.kind]}
									</label>
									{query.data?.canManageTeam ? (
										<label className="flex gap-2 items-center">
											<input
												type="radio"
												name="guide-scope"
												checked={edit.scope === "TEAM"}
												onChange={() => setEdit({ ...edit, scope: "TEAM" })}
											/>
											公司{names[edit.kind]}
										</label>
									) : null}
								</div>
								<p className="text-xs text-muted-foreground">
									{edit.scope === "PERSONAL"
										? "个人内容仅个人可见及应用"
										: "公司内容工作区成员可见及应用"}
								</p>
							</fieldset>
							<SalesGuideLinks
								value={edit.links}
								onChange={(links) => setEdit({ ...edit, links })}
							/>
							<label className="grid gap-2" htmlFor={`${editorId}-title`}>
								标题
								<Input
									id={`${editorId}-title`}
									required
									maxLength={120}
									value={edit.title}
									onChange={(e) => setEdit({ ...edit, title: e.target.value })}
								/>
							</label>

							{edit.kind === "script" ? (
								<div className="grid gap-2">
									<span>内容</span>
									<Suspense fallback={<p>正在加载编辑器…</p>}>
										<MailEditor
											initialContent={
												edit.document ?? plainMailDocument(edit.body)
											}
											labels={labels}
											imageUrl={() => ""}
											disabled={busy}
											onInvalid={setError}
											onChange={(document) =>
												setEdit((current) =>
													current
														? {
																...current,
																document,
																body: mailDocumentText(document),
															}
														: null,
												)
											}
										/>
									</Suspense>
									<p className="text-xs text-muted-foreground">
										支持富文本。使用前替换占位内容并核对业务事实。
									</p>
								</div>
							) : (
								<label className="grid gap-2" htmlFor={`${editorId}-body`}>
									{edit.kind === "document" ? "文档正文／说明" : "内容"}
									<Textarea
										id={`${editorId}-body`}
										rows={8}
										maxLength={20000}
										value={edit.body}
										onChange={(e) => setEdit({ ...edit, body: e.target.value })}
									/>
								</label>
							)}
							{edit.kind === "document" ? (
								<label className="grid gap-2" htmlFor={`${editorId}-file`}>
									上传文件（可选，最大 2 MB）
									<Input
										id={`${editorId}-file`}
										type="file"
										accept=".pdf,.txt,.docx,.xlsx,.png,.jpg,.jpeg"
										onChange={async (e) => {
											const file = e.target.files?.[0];
											if (!file) return;
											if (file.size > 2 * 1024 * 1024) {
												setError("文件超过 2 MB。");
												return;
											}
											const reader = new FileReader();
											reader.onload = () => {
												const contentBase64 = String(reader.result).split(
													",",
													2,
												)[1];
												if (contentBase64 === undefined) {
													setError("读取文件失败。");
													return;
												}
												setEdit((current) =>
													current
														? {
																...current,
																title: current.title || file.name,
																file: {
																	filename: file.name,
																	contentBase64,
																},
															}
														: null,
												);
											};
											reader.onerror = () => setError("读取文件失败。");
											reader.readAsDataURL(file);
										}}
									/>
									{edit.file?.filename}
								</label>
							) : null}
							{error ? (
								<p role="alert" className="text-destructive">
									{error}
								</p>
							) : null}
							<DialogFooter>
								<Button
									type="button"
									variant="outline"
									disabled={busy}
									onClick={() => setEdit(null)}
								>
									取消
								</Button>
								<Button type="submit" disabled={busy}>
									保存
								</Button>
							</DialogFooter>
						</form>
					) : null}
				</DialogContent>
			</Dialog>
			<Dialog
				open={!!deleting}
				onOpenChange={(open) => {
					if (!open) setDeleting(null);
				}}
			>
				<DialogContent
					onCloseAutoFocus={
						settingsAppearance ? deleteDialog.restoreFocus : undefined
					}
				>
					<DialogHeader>
						<DialogTitle>删除指南内容</DialogTitle>
					</DialogHeader>
					<p>确定移除“{deleting?.title}”？</p>
					<DialogFooter>
						<Button variant="outline" onClick={() => setDeleting(null)}>
							取消
						</Button>
						<Button
							disabled={busy}
							onClick={async () => {
								if (!deleting) return;
								try {
									await remove.mutateAsync({
										id: deleting.id,
										expectedVersion: deleting.version,
									});
									setDeleting(null);
									await queryClient.invalidateQueries({
										queryKey: trpc.mailLibrary.salesGuide.pathKey(),
									});
									await query.refetch();
								} catch (cause) {
									toast.error(
										cause instanceof Error ? cause.message : String(cause),
									);
								}
							}}
						>
							删除
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</section>
	);
}
