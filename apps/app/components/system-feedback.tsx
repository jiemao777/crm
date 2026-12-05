"use client";

import ArrowLeft from "@carbon/icons-react/es/ArrowLeft";
import Close from "@carbon/icons-react/es/Close";
import Debug from "@carbon/icons-react/es/Debug";
import Upload from "@carbon/icons-react/es/Upload";
import {
	TopBarAction,
	TopBarActionContent,
} from "@crm/ui/components/app-top-bar";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Separator } from "@crm/ui/components/separator";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@crm/ui/components/sheet";
import { Tabs, TabsList, TabsTrigger } from "@crm/ui/components/tabs";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import {
	type ChangeEvent,
	type ClipboardEvent,
	type FormEvent,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { toast } from "sonner";
import { useTRPC } from "@/lib/trpc/client";

type FeedbackStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";
type FeedbackTab = "submit" | "mine" | "all";

type PanelState = {
	open: boolean;
	tab: FeedbackTab;
	selectedId: string | null;
};

let panelState: PanelState = { open: false, tab: "submit", selectedId: null };
const listeners = new Set<() => void>();

function emitPanel(next: PanelState) {
	panelState = next;
	for (const listener of listeners) listener();
}

function subscribePanel(listener: () => void) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

function getPanelSnapshot() {
	return panelState;
}

export function openFeedbackPanel(options?: {
	tab?: FeedbackTab;
	selectedId?: string | null;
}) {
	emitPanel({
		open: true,
		tab: options?.tab ?? (options?.selectedId ? "mine" : "submit"),
		selectedId: options?.selectedId ?? null,
	});
}

export const FEEDBACK_STATUS_LABELS: Record<FeedbackStatus, string> = {
	OPEN: "待处理",
	IN_PROGRESS: "处理中",
	RESOLVED: "已解决",
	CLOSED: "已关闭",
};

function statusVariant(
	status: FeedbackStatus,
): "default" | "secondary" | "outline" | "destructive" {
	if (status === "OPEN") return "destructive";
	if (status === "IN_PROGRESS") return "default";
	if (status === "RESOLVED") return "secondary";
	return "outline";
}

function formatTime(iso: string) {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return iso;
	return date.toLocaleString("zh-CN", {
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	});
}

type PendingImage = {
	id: string;
	file: File;
	previewUrl: string;
};

const MAX_IMAGES = 5;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_MIME = /^image\/(png|jpeg|jpg|webp|gif)$/i;

export function FeedbackAction() {
	const state = useSyncExternalStore(
		subscribePanel,
		getPanelSnapshot,
		getPanelSnapshot,
	);
	return (
		<>
			<TopBarAction
				aria-label="问题反馈"
				onClick={() => openFeedbackPanel({ tab: "submit", selectedId: null })}
			>
				<TopBarActionContent icon={<Debug />} label="反馈" />
			</TopBarAction>
			<FeedbackSheet state={state} />
		</>
	);
}

function FeedbackSheet({ state }: { state: PanelState }) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const summary = useQuery({
		...trpc.feedback.unreadSummary.queryOptions(),
		enabled: state.open,
	});
	const isOwner = summary.data?.isOwner ?? false;
	const activeTab: FeedbackTab =
		state.tab === "all" && !isOwner ? "mine" : state.tab;

	function invalidateAll() {
		void queryClient.invalidateQueries({
			queryKey: trpc.feedback.unreadSummary.queryKey(),
		});
		void queryClient.invalidateQueries({
			queryKey: trpc.feedback.list.queryKey(),
		});
		void queryClient.invalidateQueries({
			queryKey: trpc.feedback.detail.queryKey(),
		});
	}

	return (
		<Sheet
			open={state.open}
			onOpenChange={(next) => {
				if (!next) emitPanel({ ...state, open: false, selectedId: null });
			}}
		>
			<SheetContent
				side="right"
				size="customer"
				className="flex h-full flex-col gap-0 p-0"
			>
				<SheetHeader className="border-b px-5 py-4">
					<SheetTitle>系统问题反馈</SheetTitle>
					<SheetDescription>
						提交使用中遇到的 Bug 或异常，支持直接 Ctrl+V 粘贴截图；管理员 Peter
						将收到提醒并同步处理进度。
					</SheetDescription>
				</SheetHeader>

				{state.selectedId ? (
					<FeedbackDetailView
						feedbackId={state.selectedId}
						onBack={() => emitPanel({ ...state, selectedId: null })}
						onUpdated={invalidateAll}
					/>
				) : (
					<div className="flex min-h-0 flex-1 flex-col">
						<div className="border-b px-5 py-2.5">
							<Tabs
								value={activeTab}
								onValueChange={(value) =>
									emitPanel({
										...state,
										tab: value as FeedbackTab,
										selectedId: null,
									})
								}
							>
								<TabsList>
									<TabsTrigger value="submit">提交反馈</TabsTrigger>
									<TabsTrigger value="mine">我的反馈</TabsTrigger>
									{isOwner ? (
										<TabsTrigger value="all">全部反馈</TabsTrigger>
									) : null}
								</TabsList>
							</Tabs>
						</div>

						<div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
							{activeTab === "submit" ? (
								<FeedbackSubmitForm
									onCreated={(id) => {
										invalidateAll();
										emitPanel({
											open: true,
											tab: isOwner ? "all" : "mine",
											selectedId: id,
										});
									}}
								/>
							) : (
								<FeedbackListView
									scope={activeTab === "all" ? "all" : "mine"}
									onSelect={(id) => emitPanel({ ...state, selectedId: id })}
								/>
							)}
						</div>
					</div>
				)}
			</SheetContent>
		</Sheet>
	);
}

function FeedbackSubmitForm({
	onCreated,
}: {
	onCreated: (id: string) => void;
}) {
	const trpc = useTRPC();
	const pathname = usePathname();
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [title, setTitle] = useState("");
	const [description, setDescription] = useState("");
	const [includePath, setIncludePath] = useState(true);
	const [images, setImages] = useState<PendingImage[]>([]);
	const [submitting, setSubmitting] = useState(false);

	const createMutation = useMutation(trpc.feedback.create.mutationOptions());

	function appendFiles(files: File[]) {
		const valid: PendingImage[] = [];
		for (const file of files) {
			if (!ALLOWED_IMAGE_MIME.test(file.type)) {
				toast.error(`不支持的图片格式：${file.name || file.type}`);
				continue;
			}
			if (file.size > MAX_IMAGE_BYTES) {
				toast.error(`图片超过 10 MB 上限：${file.name || "粘贴图片"}`);
				continue;
			}
			if (images.length + valid.length >= MAX_IMAGES) {
				toast.error(`最多上传 ${MAX_IMAGES} 张截图`);
				break;
			}
			const ext = file.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
			const named = file.name
				? file
				: new File([file], `screenshot-${Date.now()}.${ext}`, {
						type: file.type,
					});
			valid.push({
				id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
				file: named,
				previewUrl: URL.createObjectURL(named),
			});
		}
		if (valid.length > 0) setImages((prev) => [...prev, ...valid]);
	}

	function handlePaste(event: ClipboardEvent<HTMLFormElement>) {
		const items = Array.from(event.clipboardData?.items ?? []);
		const pastedImages: File[] = [];
		for (const item of items) {
			if (item.kind === "file" && item.type.startsWith("image/")) {
				const file = item.getAsFile();
				if (file) pastedImages.push(file);
			}
		}
		if (pastedImages.length > 0) {
			event.preventDefault();
			appendFiles(pastedImages);
			toast.success(`已粘贴 ${pastedImages.length} 张截图`);
		}
	}

	function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
		const files = Array.from(event.target.files ?? []);
		if (files.length > 0) appendFiles(files);
		event.target.value = "";
	}

	function removeImage(id: string) {
		setImages((prev) => {
			const target = prev.find((item) => item.id === id);
			if (target) URL.revokeObjectURL(target.previewUrl);
			return prev.filter((item) => item.id !== id);
		});
	}

	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const cleanTitle = title.trim();
		const cleanDescription = description.trim();
		if (!cleanTitle) {
			toast.error("请填写问题标题");
			return;
		}
		if (!cleanDescription) {
			toast.error("请填写问题描述");
			return;
		}
		setSubmitting(true);
		try {
			const created = await createMutation.mutateAsync({
				title: cleanTitle,
				description: cleanDescription,
				pagePath: includePath ? pathname : null,
			});
			let uploadFailed = 0;
			for (const item of images) {
				const form = new FormData();
				form.append("file", item.file, item.file.name);
				const res = await fetch(
					`/api/feedback-attachments/${encodeURIComponent(created.id)}`,
					{
						method: "POST",
						body: form,
						credentials: "include",
					},
				);
				if (!res.ok) uploadFailed += 1;
			}
			for (const item of images) URL.revokeObjectURL(item.previewUrl);
			setTitle("");
			setDescription("");
			setImages([]);
			if (uploadFailed > 0) {
				toast.warning(
					`反馈已提交，但有 ${uploadFailed} 张截图上传失败，可在详情查看`,
				);
			} else {
				toast.success("反馈已提交，管理员 Peter 将收到未读通知");
			}
			onCreated(created.id);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "提交反馈失败，请重试",
			);
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<form onSubmit={handleSubmit} onPaste={handlePaste} className="space-y-4">
			<Field>
				<FieldLabel htmlFor="feedback-title">问题标题</FieldLabel>
				<Input
					id="feedback-title"
					value={title}
					onChange={(event) => setTitle(event.target.value)}
					placeholder="简述遇到的问题，例如：请款单筛选孚盟历史无显示"
					maxLength={200}
					required
				/>
			</Field>

			<Field>
				<FieldLabel htmlFor="feedback-description">问题描述</FieldLabel>
				<Textarea
					id="feedback-description"
					value={description}
					onChange={(event) => setDescription(event.target.value)}
					placeholder="请描述操作步骤、预期结果和实际现象（可直接在此按 Ctrl+V 粘贴截图）"
					rows={5}
					maxLength={5000}
					required
				/>
			</Field>

			<Field>
				<FieldLabel>截图附件（可选，最多 {MAX_IMAGES} 张）</FieldLabel>
				<input
					ref={fileInputRef}
					type="file"
					accept="image/png,image/jpeg,image/webp,image/gif"
					multiple
					className="hidden"
					onChange={handleFileChange}
				/>
				<div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/30 p-4 text-center">
					<p className="text-xs text-muted-foreground">
						支持直接按 <kbd className="rounded border px-1 py-0.5">Ctrl+V</kbd>{" "}
						粘贴截图，或点击下方按钮选择图片（PNG / JPG / WEBP / GIF，单张 ≤ 10
						MB）
					</p>
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={images.length >= MAX_IMAGES}
						onClick={() => fileInputRef.current?.click()}
					>
						<Upload className="size-4" />
						选择截图文件
					</Button>
				</div>
				{images.length > 0 ? (
					<div className="mt-2 grid grid-cols-3 gap-2">
						{images.map((item) => (
							<div
								key={item.id}
								className="group relative overflow-hidden rounded-md border bg-card"
							>
								<img
									src={item.previewUrl}
									alt={item.file.name}
									className="h-24 w-full object-cover"
								/>
								<button
									type="button"
									aria-label={`移除截图 ${item.file.name}`}
									onClick={() => removeImage(item.id)}
									className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm hover:bg-destructive hover:text-destructive-foreground"
								>
									<Close className="size-3.5" />
								</button>
							</div>
						))}
					</div>
				) : null}
			</Field>

			<div className="flex items-center justify-between rounded-md border bg-muted/20 px-3 py-2 text-xs">
				<label className="flex items-center gap-2">
					<input
						type="checkbox"
						checked={includePath}
						onChange={(event) => setIncludePath(event.target.checked)}
					/>
					<span>附带当前页面路径</span>
				</label>
				<span className="max-w-60 truncate font-mono text-muted-foreground">
					{pathname}
				</span>
			</div>

			<div className="flex justify-end gap-2 pt-2">
				<Button type="submit" disabled={submitting}>
					{submitting ? "正在提交..." : "提交反馈"}
				</Button>
			</div>
		</form>
	);
}

function FeedbackListView({
	scope,
	onSelect,
}: {
	scope: "mine" | "all";
	onSelect: (id: string) => void;
}) {
	const trpc = useTRPC();
	const [statusFilter, setStatusFilter] = useState<FeedbackStatus | "ALL">(
		"ALL",
	);
	const list = useQuery(
		trpc.feedback.list.queryOptions({
			scope,
			status: statusFilter === "ALL" ? undefined : statusFilter,
			page: 1,
			pageSize: 50,
		}),
	);

	return (
		<div className="space-y-3">
			<div className="flex items-center justify-between gap-2">
				<span className="text-xs text-muted-foreground">
					{list.data ? `共 ${list.data.total} 条反馈` : "正在读取..."}
				</span>
				<Select
					value={statusFilter}
					onValueChange={(value) =>
						setStatusFilter(value as FeedbackStatus | "ALL")
					}
				>
					<SelectTrigger className="w-32" aria-label="按状态筛选">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="ALL">全部状态</SelectItem>
						{(Object.keys(FEEDBACK_STATUS_LABELS) as FeedbackStatus[]).map(
							(key) => (
								<SelectItem key={key} value={key}>
									{FEEDBACK_STATUS_LABELS[key]}
								</SelectItem>
							),
						)}
					</SelectContent>
				</Select>
			</div>

			{list.isError ? (
				<p className="text-sm text-destructive">{list.error.message}</p>
			) : list.isPending ? (
				<p className="text-sm text-muted-foreground">正在加载反馈列表...</p>
			) : list.data.rows.length === 0 ? (
				<div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
					暂无反馈记录
				</div>
			) : (
				<div className="space-y-2">
					{list.data.rows.map((row) => (
						<button
							key={row.id}
							type="button"
							onClick={() => onSelect(row.id)}
							className="flex w-full flex-col gap-1.5 rounded-lg border bg-card p-3 text-left transition-colors hover:bg-accent/50"
						>
							<div className="flex items-start justify-between gap-2">
								<div className="flex min-w-0 items-center gap-1.5">
									{row.unread ? (
										<span className="size-2 shrink-0 rounded-full bg-primary" />
									) : null}
									<span className="truncate text-sm font-medium text-foreground">
										{row.title}
									</span>
								</div>
								<Badge variant={statusVariant(row.status)}>
									{FEEDBACK_STATUS_LABELS[row.status]}
								</Badge>
							</div>
							<p className="line-clamp-2 text-xs text-muted-foreground">
								{row.description}
							</p>
							<div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
								{scope === "all" ? (
									<span>提交人：{row.author.name}</span>
								) : null}
								<span>{formatTime(row.createdAt)}</span>
								{row.attachments.length > 0 ? (
									<span>{row.attachments.length} 张截图</span>
								) : null}
								{row.adminReply ? (
									<span className="text-primary">已有管理员回复</span>
								) : null}
							</div>
						</button>
					))}
				</div>
			)}
		</div>
	);
}

function FeedbackDetailView({
	feedbackId,
	onBack,
	onUpdated,
}: {
	feedbackId: string;
	onBack: () => void;
	onUpdated: () => void;
}) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const detail = useQuery({
		...trpc.feedback.detail.queryOptions({ id: feedbackId }),
	});
	const unreadInvalidatedRef = useRef<string | null>(null);
	if (detail.isSuccess && unreadInvalidatedRef.current !== feedbackId) {
		unreadInvalidatedRef.current = feedbackId;
		void queryClient.invalidateQueries({
			queryKey: trpc.feedback.unreadSummary.queryKey(),
		});
		void queryClient.invalidateQueries({
			queryKey: trpc.feedback.list.queryKey(),
		});
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="flex items-center gap-2 border-b px-5 py-2.5">
				<Button type="button" variant="ghost" size="sm" onClick={onBack}>
					<ArrowLeft className="size-4" />
					返回列表
				</Button>
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
				{detail.isError ? (
					<p className="text-sm text-destructive">{detail.error.message}</p>
				) : detail.isPending ? (
					<p className="text-sm text-muted-foreground">正在读取反馈详情...</p>
				) : (
					<div className="space-y-4">
						<div className="space-y-2">
							<div className="flex items-start justify-between gap-2">
								<h3 className="text-base font-semibold text-foreground">
									{detail.data.title}
								</h3>
								<Badge variant={statusVariant(detail.data.status)}>
									{FEEDBACK_STATUS_LABELS[detail.data.status]}
								</Badge>
							</div>
							<div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
								<span>提交人：{detail.data.author.name}</span>
								<span>提交时间：{formatTime(detail.data.createdAt)}</span>
								{detail.data.pagePath ? (
									<span className="font-mono">
										页面：{detail.data.pagePath}
									</span>
								) : null}
							</div>
						</div>

						<div className="rounded-lg border bg-muted/20 p-3 text-sm whitespace-pre-wrap text-foreground">
							{detail.data.description}
						</div>

						{detail.data.attachments.length > 0 ? (
							<div className="space-y-2">
								<h4 className="text-xs font-medium text-muted-foreground">
									截图附件（点击查看大图）
								</h4>
								<div className="grid grid-cols-2 gap-2">
									{detail.data.attachments.map((file) => {
										const src = `/api/feedback-attachments/${encodeURIComponent(detail.data.id)}/${encodeURIComponent(file.id)}`;
										return (
											<a
												key={file.id}
												href={src}
												target="_blank"
												rel="noreferrer"
												className="block overflow-hidden rounded-md border bg-card hover:border-primary"
											>
												<img
													src={src}
													alt={file.name}
													className="h-32 w-full object-cover"
												/>
											</a>
										);
									})}
								</div>
							</div>
						) : null}

						<Separator />

						{detail.data.isOwner ? (
							<OwnerReplyForm
								key={`${detail.data.id}:${detail.data.version}`}
								id={detail.data.id}
								version={detail.data.version}
								initialStatus={detail.data.status}
								initialReply={detail.data.adminReply ?? ""}
								onSaved={onUpdated}
							/>
						) : (
							<div className="space-y-2">
								<h4 className="text-xs font-medium text-muted-foreground">
									处理进度与管理员回复
								</h4>
								{detail.data.adminReply ? (
									<div className="rounded-lg border bg-card p-3 text-sm whitespace-pre-wrap">
										{detail.data.adminReply}
									</div>
								) : (
									<p className="text-xs text-muted-foreground">
										管理员暂未回复，当前状态：
										{FEEDBACK_STATUS_LABELS[detail.data.status]}
									</p>
								)}
								{detail.data.resolvedAt ? (
									<p className="text-xs text-muted-foreground">
										处理完成时间：{formatTime(detail.data.resolvedAt)}
									</p>
								) : null}
							</div>
						)}
					</div>
				)}
			</div>
		</div>
	);
}

function OwnerReplyForm({
	id,
	version,
	initialStatus,
	initialReply,
	onSaved,
}: {
	id: string;
	version: number;
	initialStatus: FeedbackStatus;
	initialReply: string;
	onSaved: () => void;
}) {
	const trpc = useTRPC();
	const [status, setStatus] = useState<FeedbackStatus>(initialStatus);
	const [reply, setReply] = useState(initialReply);
	const updateMutation = useMutation(trpc.feedback.update.mutationOptions());

	async function handleSave(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		try {
			await updateMutation.mutateAsync({
				id,
				version,
				status,
				adminReply: reply,
			});
			toast.success("处理状态已更新，已通知提交人");
			onSaved();
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "保存失败，请重试");
		}
	}

	return (
		<form onSubmit={handleSave} className="space-y-3">
			<h4 className="text-xs font-medium text-muted-foreground">
				管理员处理（保存后提交人将在消息铃铛收到提醒）
			</h4>
			<Field>
				<FieldLabel htmlFor="feedback-status">处理状态</FieldLabel>
				<Select
					value={status}
					onValueChange={(value) => setStatus(value as FeedbackStatus)}
				>
					<SelectTrigger id="feedback-status">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{(Object.keys(FEEDBACK_STATUS_LABELS) as FeedbackStatus[]).map(
							(key) => (
								<SelectItem key={key} value={key}>
									{FEEDBACK_STATUS_LABELS[key]}
								</SelectItem>
							),
						)}
					</SelectContent>
				</Select>
			</Field>
			<Field>
				<FieldLabel htmlFor="feedback-reply">回复说明</FieldLabel>
				<Textarea
					id="feedback-reply"
					value={reply}
					onChange={(event) => setReply(event.target.value)}
					placeholder="填写排查结果、修复说明或后续安排"
					rows={4}
					maxLength={5000}
				/>
				<FieldDescription>
					提交人可在「我的反馈」和消息通知中查看。
				</FieldDescription>
			</Field>
			<div className="flex justify-end">
				<Button type="submit" disabled={updateMutation.isPending}>
					{updateMutation.isPending ? "正在保存..." : "保存处理结果"}
				</Button>
			</div>
		</form>
	);
}
