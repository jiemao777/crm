"use client";

import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import {
	ArrowUp,
	Bot,
	ChartNoAxesCombined,
	Grid2X2,
	Mail,
	MessageSquareReply,
	MessagesSquare,
	Paperclip,
	Square,
	TextCursorInput,
	UserPlus,
	UserRoundPen,
	Wrench,
	X,
} from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { toast } from "sonner";
import {
	type AssistantTaskId,
	assistantFileError,
	assistantTasks,
	assistantText,
} from "@/lib/assistant-tasks";
import { useLanguage } from "@/lib/i18n";

const icons = {
	reply: MessageSquareReply,
	advice: MessagesSquare,
	polish: TextCursorInput,
	customer: UserPlus,
	followup: UserRoundPen,
	mail: Mail,
	usage: ChartNoAxesCombined,
	settings: Wrench,
};

export type AssistantFile = {
	id: string;
	name: string;
	size: number;
	type: string;
	data: string;
};

export function AssistantWelcome({
	onTask,
	canCreateCustomer,
	children,
}: {
	onTask: (id: AssistantTaskId, prompt: string) => void;
	canCreateCustomer: boolean;
	children?: ReactNode;
}) {
	const { language } = useLanguage();
	return (
		<div className="assistant-welcome">
			<h2>
				<Bot aria-hidden="true" />
				{assistantText(
					language,
					"Hi，我是 CRM 助手",
					"Hi, I’m your CRM assistant",
					"Hi，我是 CRM 助手",
				)}
			</h2>
			<p>
				{assistantText(
					language,
					"随时为您整理客户资料、沟通建议与邮件草稿。选择任务，或直接告诉我您需要什么。",
					"Get help with customer records, communication and email drafts. Choose a task or tell me what you need.",
					"隨時為您整理客戶資料、溝通建議與郵件草稿。選擇任務，或直接告訴我您需要什麼。",
				)}
			</p>
			{children}
			<div className="assistant-tasks">
				{assistantTasks(language)
					.filter((task) => task.id !== "customer" || canCreateCustomer)
					.map((task) => {
						const Icon = icons[task.id];
						return (
							<button
								type="button"
								className="assistant-task"
								key={task.id}
								onClick={() => onTask(task.id, task.prompt)}
							>
								<Icon aria-hidden="true" />
								<span>{task.label}</span>
							</button>
						);
					})}
			</div>
		</div>
	);
}

export function AssistantComposer({
	draft,
	onDraftChange,
	files,
	onFilesChange,
	locked,
	offline,
	busy,
	cancelling,
	canCancel,
	onCancel,
	onSend,
	canCreateCustomer,
	onTask,
}: {
	draft: string;
	onDraftChange: (value: string) => void;
	files: AssistantFile[];
	onFilesChange: (files: AssistantFile[]) => void;
	locked: boolean;
	offline: boolean;
	busy: boolean;
	cancelling: boolean;
	canCancel: boolean;
	onCancel: () => void;
	onSend: () => void;
	canCreateCustomer: boolean;
	onTask: (id: AssistantTaskId, prompt: string) => void;
}) {
	const { language } = useLanguage();
	const text = (zh: string, en: string, hant?: string) =>
		assistantText(language, zh, en, hant);
	const [skills, setSkills] = useState(false);
	const [search, setSearch] = useState("");
	const [reading, setReading] = useState(false);
	const fileInput = useRef<HTMLInputElement>(null);
	const textarea = useRef<HTMLTextAreaElement>(null);
	const matchingTasks = assistantTasks(language).filter(
		(task) =>
			(task.id !== "customer" || canCreateCustomer) &&
			task.label.toLowerCase().includes(search.toLowerCase()),
	);
	const addFiles = async (selected: File[]) => {
		const error = assistantFileError([...files, ...selected]);
		if (error) {
			toast.error(
				error === "count"
					? text(
							"最多选择 5 个附件",
							"Choose up to 5 files",
							"最多選擇 5 個附件",
						)
					: error === "size"
						? text(
								"附件总大小不能超过 5 MB",
								"Files must total 5 MB or less",
								"附件總大小不能超過 5 MB",
							)
						: text(
								"支持 PDF、文本、CSV、PNG、JPEG 和 WebP",
								"Supported: PDF, text, CSV, PNG, JPEG and WebP",
								"支援 PDF、文字、CSV、PNG、JPEG 和 WebP",
							),
			);
			return;
		}
		setReading(true);
		try {
			const added = await Promise.all(
				selected.map(async (file) => ({
					id: crypto.randomUUID(),
					name: file.name,
					size: file.size,
					type: file.type,
					data: await new Promise<string>((resolve, reject) => {
						const reader = new FileReader();
						reader.onload = () => resolve(String(reader.result));
						reader.onerror = () =>
							reject(
								new Error(
									text("无法读取附件", "Could not read file", "無法讀取附件"),
								),
							);
						reader.readAsDataURL(file);
					}),
				})),
			);
			onFilesChange([...files, ...added]);
		} catch {
			toast.error(
				text(
					"无法读取附件，请重新选择",
					"Could not read files. Choose them again.",
					"無法讀取附件，請重新選擇",
				),
			);
		} finally {
			setReading(false);
		}
	};
	return (
		<div className="assistant-composer-wrap">
			<form
				className="assistant-composer"
				onSubmit={(event) => {
					event.preventDefault();
					if (!reading) onSend();
				}}
			>
				{files.length > 0 && (
					<div className="assistant-files">
						{files.map((file) => (
							<div className="assistant-file" key={file.id}>
								<Paperclip className="size-3" />
								<span title={file.name}>{file.name}</span>
								<Button
									type="button"
									size="icon-sm"
									variant="ghost"
									disabled={locked || reading}
									aria-label={`${text("移除附件", "Remove attachment", "移除附件")} ${file.name}`}
									onClick={() =>
										onFilesChange(files.filter((item) => item.id !== file.id))
									}
								>
									<X className="size-3" />
								</Button>
							</div>
						))}
					</div>
				)}
				<textarea
					ref={textarea}
					aria-label={text(
						"向 CRM 助手提问",
						"Ask CRM assistant",
						"向 CRM 助手提問",
					)}
					placeholder={text(
						"向 CRM 助手提问",
						"Ask CRM assistant",
						"向 CRM 助手提問",
					)}
					rows={2}
					value={draft}
					disabled={locked}
					onChange={(event) => onDraftChange(event.target.value)}
					onKeyDown={(event) => {
						if (
							event.key === "Enter" &&
							!event.shiftKey &&
							!event.nativeEvent.isComposing &&
							event.nativeEvent.keyCode !== 229
						) {
							event.preventDefault();
							if (!reading) onSend();
						}
					}}
				/>
				<div className="assistant-composer-tools">
					<div>
						<Popover open={skills} onOpenChange={setSkills}>
							<PopoverTrigger asChild>
								<Button
									type="button"
									size="icon-sm"
									variant="ghost"
									disabled={locked}
									aria-label={text("快捷任务", "Quick tasks", "快捷任務")}
								>
									<Grid2X2 className="size-4" />
								</Button>
							</PopoverTrigger>
							<PopoverContent align="start">
								<Input
									value={search}
									onChange={(event) => setSearch(event.target.value)}
									placeholder={text("搜索工具", "Search tools", "搜尋工具")}
									aria-label={text("搜索工具", "Search tools", "搜尋工具")}
								/>
								{matchingTasks.map((task) => (
									<Button
										key={task.id}
										variant="ghost"
										className="justify-start"
										onClick={() => {
											setSkills(false);
											onTask(task.id, task.prompt);
											if (task.id !== "usage" && task.id !== "customer")
												textarea.current?.focus();
										}}
									>
										{task.label}
									</Button>
								))}
								{matchingTasks.length === 0 && (
									<p>
										{text(
											"没有匹配的工具",
											"No matching tools",
											"沒有符合的工具",
										)}
									</p>
								)}
							</PopoverContent>
						</Popover>
						<Button
							type="button"
							size="icon-sm"
							variant="ghost"
							disabled={locked || reading}
							aria-label={text("添加附件", "Add attachment", "新增附件")}
							title={text(
								"最多 5 个文件，总计 5 MB；发送前仅保留在本机",
								"Up to 5 files, 5 MB total; stays local until sent",
								"最多 5 個檔案，總計 5 MB；傳送前僅保留在本機",
							)}
							onClick={() => fileInput.current?.click()}
						>
							<Paperclip className="size-4" />
						</Button>
						<input
							ref={fileInput}
							type="file"
							hidden
							multiple
							accept=".pdf,.txt,.csv,.png,.jpg,.jpeg,.webp"
							onChange={(event) => {
								const selected = Array.from(event.target.files ?? []);
								event.target.value = "";
								void addFiles(selected);
							}}
						/>
					</div>
					{busy ? (
						<Button
							type="button"
							size="icon-sm"
							variant="ghost"
							disabled={!canCancel || cancelling}
							onClick={onCancel}
							aria-label={text("停止生成", "Stop generation", "停止生成")}
						>
							<Square className="size-4" />
						</Button>
					) : (
						<Button
							type="submit"
							size="icon-sm"
							disabled={locked || offline || reading || !draft.trim()}
							aria-label={text("发送", "Send", "傳送")}
						>
							<ArrowUp className="size-4" />
						</Button>
					)}
				</div>
			</form>
			<p className="assistant-disclaimer">
				{text(
					"内容由 AI 生成 · Enter 发送，Shift+Enter 换行",
					"AI-generated content · Enter to send, Shift+Enter for a new line",
					"內容由 AI 生成 · Enter 傳送，Shift+Enter 換行",
				)}
			</p>
		</div>
	);
}
