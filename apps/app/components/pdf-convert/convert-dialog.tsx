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
import {
	Field,
	FieldContent,
	FieldDescription,
	FieldError,
	FieldGroup,
	FieldLabel,
	FieldLegend,
	FieldSet,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@crm/ui/components/radio-group";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Spinner } from "@crm/ui/components/spinner";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@crm/ui/components/tabs";
import { CircleAlert, Info } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ConvertJobStatus } from "./convert-job-status";
import {
	isConvertJobActive,
	isPdfConvertResult,
	type PdfCompressLevel,
	type PdfConvertCapabilities,
	type PdfConvertImageDpi,
	type PdfConvertImageFormat,
	type PdfConvertJob,
	type PdfConvertJobKind,
	PHASE_THREE_POLL_INTERVAL_MS,
	type PhaseThreeApi,
	parsePageRanges,
	validateDecryptPassword,
	validateEncryptPasswords,
} from "./phase-three-client";
import { phaseThreeErrorMessageFromError } from "./phase-three-errors";

export type ConvertDialogTab = "images" | "compress" | "security" | "docx";

const DPI_OPTIONS: PdfConvertImageDpi[] = [100, 150, 200, 300];

const COMPRESS_PRESETS: {
	value: PdfCompressLevel;
	label: string;
	description: string;
}[] = [
	{
		value: "low",
		label: "轻度压缩",
		description: "尽量保留画质，适合文字为主、需要清晰阅读的文件。",
	},
	{
		value: "medium",
		label: "标准压缩",
		description: "在画质与体积之间取得平衡，适合日常传输和归档。",
	},
	{
		value: "high",
		label: "极限压缩",
		description: "优先减小体积，适合扫描件，画质可能下降。",
	},
];

const TAB_ACTIONS: Record<ConvertDialogTab, string> = {
	images: "开始导出",
	compress: "开始压缩",
	security: "开始处理",
	docx: "开始转换",
};

function buildTabs(capabilities: PdfConvertCapabilities) {
	const tabs: { id: ConvertDialogTab; label: string }[] = [];
	if (capabilities.exportImages) tabs.push({ id: "images", label: "转图片" });
	if (capabilities.compress) tabs.push({ id: "compress", label: "压缩" });
	if (capabilities.encrypt || capabilities.decrypt)
		tabs.push({ id: "security", label: "加密 / 去密码" });
	if (capabilities.pdfToDocx) tabs.push({ id: "docx", label: "转 Word" });
	return tabs;
}

export function ConvertDialog({
	open,
	onOpenChange,
	initialTab,
	file,
	capabilities,
	api,
	onPdfCreated,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	initialTab?: ConvertDialogTab;
	file: { id: string; name: string; sha256: string; pageCount: number };
	capabilities: PdfConvertCapabilities;
	api: PhaseThreeApi;
	onPdfCreated?: () => void;
}) {
	const tabs = buildTabs(capabilities);
	const tabKey = tabs.map((tab) => tab.id).join("|");
	const [activeTab, setActiveTab] = useState<ConvertDialogTab>(
		tabs[0]?.id ?? "images",
	);
	const [imageFormat, setImageFormat] = useState<PdfConvertImageFormat>("png");
	const [imageDpi, setImageDpi] = useState<PdfConvertImageDpi>(150);
	const [imageRanges, setImageRanges] = useState("");
	const [compressLevel, setCompressLevel] =
		useState<PdfCompressLevel>("medium");
	const [securityMode, setSecurityMode] = useState<"encrypt" | "decrypt">(
		capabilities.encrypt ? "encrypt" : "decrypt",
	);
	const [openPassword, setOpenPassword] = useState("");
	const [permissionsPassword, setPermissionsPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [allowPrint, setAllowPrint] = useState(true);
	const [allowCopy, setAllowCopy] = useState(true);
	const [allowModify, setAllowModify] = useState(true);
	const [decryptPassword, setDecryptPassword] = useState("");
	const [docxStart, setDocxStart] = useState("");
	const [docxEnd, setDocxEnd] = useState("");
	const [attempted, setAttempted] = useState(false);
	const [starting, setStarting] = useState(false);
	const [error, setError] = useState("");
	const [job, setJob] = useState<PdfConvertJob | null>(null);
	const apiRef = useRef(api);
	const onPdfCreatedRef = useRef(onPdfCreated);
	const notifiedRef = useRef<string | null>(null);
	apiRef.current = api;
	onPdfCreatedRef.current = onPdfCreated;

	const parsedRange = parsePageRanges(imageRanges, file.pageCount);
	const rangeError = "error" in parsedRange ? parsedRange.error : "";
	const docxRange = parseDocxRange(docxStart, docxEnd, file.pageCount);
	const docxError = "error" in docxRange ? docxRange.error : "";
	const passwordError =
		securityMode === "encrypt"
			? validateEncryptPasswords({
					openPassword,
					permissionsPassword,
					confirmPassword,
				})
			: validateDecryptPassword(decryptPassword);
	const visiblePasswordError =
		attempted || (securityMode === "encrypt" && confirmPassword.length > 0)
			? passwordError
			: null;
	const activeJob = job ? isConvertJobActive(job.status) : false;

	useEffect(() => {
		if (!open) return;
		const ids = (tabKey ? tabKey.split("|") : []) as ConvertDialogTab[];
		const preferred =
			initialTab && ids.includes(initialTab) ? initialTab : ids[0];
		if (preferred) setActiveTab(preferred);
		setAttempted(false);
		setError("");
	}, [open, initialTab, tabKey]);

	useEffect(() => {
		if (!file.id) return;
		setJob(null);
		setImageRanges("");
		setDocxStart("");
		setDocxEnd("");
		setOpenPassword("");
		setPermissionsPassword("");
		setConfirmPassword("");
		setDecryptPassword("");
		setAttempted(false);
		setError("");
		notifiedRef.current = null;
	}, [file.id]);

	useEffect(() => {
		if (securityMode === "encrypt" && !capabilities.encrypt)
			setSecurityMode("decrypt");
		else if (securityMode === "decrypt" && !capabilities.decrypt)
			setSecurityMode("encrypt");
	}, [securityMode, capabilities.encrypt, capabilities.decrypt]);

	const activeJobId = job && activeJob ? job.jobId : null;
	useEffect(() => {
		if (!open || !activeJobId) return;
		const jobId = activeJobId;
		let disposed = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		async function poll() {
			try {
				const updated = await apiRef.current.jobStatus(jobId);
				if (disposed) return;
				setJob(updated);
				if (isConvertJobActive(updated.status)) {
					timer = setTimeout(poll, PHASE_THREE_POLL_INTERVAL_MS);
					return;
				}
				if (
					updated.status === "completed" &&
					isPdfConvertResult(updated) &&
					onPdfCreatedRef.current &&
					notifiedRef.current !== updated.jobId
				) {
					notifiedRef.current = updated.jobId;
					onPdfCreatedRef.current();
				}
			} catch (cause) {
				if (!disposed) setError(phaseThreeErrorMessageFromError(cause));
			}
		}
		timer = setTimeout(poll, PHASE_THREE_POLL_INTERVAL_MS);
		return () => {
			disposed = true;
			if (timer) clearTimeout(timer);
		};
	}, [open, activeJobId]);

	function tabProblem(): string {
		if (activeTab === "images") return rangeError;
		if (activeTab === "docx") return docxError;
		if (activeTab === "security") return passwordError ?? "";
		return "";
	}

	async function submit() {
		setAttempted(true);
		setError("");
		if (tabProblem()) return;
		setStarting(true);
		try {
			let started: { jobId: string };
			let kind: PdfConvertJobKind;
			if (activeTab === "images") {
				if ("error" in parsedRange) return;
				kind = "exportImages";
				const pages = imageRanges.trim() ? parsedRange.pages : undefined;
				started = await api.startExportImages({
					fileId: file.id,
					baseSha256: file.sha256,
					format: imageFormat,
					dpi: imageDpi,
					...(pages ? { pages } : {}),
				});
			} else if (activeTab === "compress") {
				kind = "compress";
				started = await api.startCompress({
					fileId: file.id,
					baseSha256: file.sha256,
					level: compressLevel,
				});
			} else if (activeTab === "security") {
				if (securityMode === "encrypt") {
					const problem = validateEncryptPasswords({
						openPassword,
						permissionsPassword,
						confirmPassword,
					});
					if (problem) return;
					kind = "encrypt";
					started = await api.startEncrypt({
						fileId: file.id,
						baseSha256: file.sha256,
						userPassword: openPassword,
						ownerPassword: permissionsPassword || openPassword,
						allowPrint,
						allowCopy,
						allowModify,
					});
				} else {
					const problem = validateDecryptPassword(decryptPassword);
					if (problem) return;
					kind = "decrypt";
					started = await api.startDecrypt({
						fileId: file.id,
						baseSha256: file.sha256,
						password: decryptPassword || undefined,
					});
				}
			} else {
				if ("error" in docxRange) return;
				kind = "pdfToDocx";
				started = await api.startPdfToDocx({
					fileId: file.id,
					baseSha256: file.sha256,
					...docxRange,
				});
			}
			notifiedRef.current = null;
			setJob({
				jobId: started.jobId,
				kind,
				status: "pending",
				sourceFileId: file.id,
				sourceName: file.name,
				createdAt: new Date().toISOString(),
			});
		} catch (cause) {
			setError(phaseThreeErrorMessageFromError(cause));
		} finally {
			setStarting(false);
		}
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent size="wide" scrollable>
				<DialogHeader>
					<DialogTitle>PDF 格式转换</DialogTitle>
					<DialogDescription>
						{file.name} 共 {file.pageCount} 页。转换在后台进行，不会修改原文件。
					</DialogDescription>
				</DialogHeader>
				{tabs.length ? (
					<Tabs
						value={activeTab}
						onValueChange={(value) => setActiveTab(value as ConvertDialogTab)}
					>
						<TabsList variant="line" scrollable>
							{tabs.map((tab) => (
								<TabsTrigger key={tab.id} value={tab.id}>
									{tab.label}
								</TabsTrigger>
							))}
						</TabsList>
						<TabsContent value="images" className="flex flex-col gap-4">
							<FieldGroup>
								<Field>
									<FieldLabel htmlFor="convert-image-format">
										图片格式
									</FieldLabel>
									<Select
										value={imageFormat}
										onValueChange={(value) =>
											setImageFormat(value as PdfConvertImageFormat)
										}
									>
										<SelectTrigger id="convert-image-format" className="w-full">
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="png">PNG（清晰，文件较大）</SelectItem>
											<SelectItem value="jpeg">JPEG（体积较小）</SelectItem>
										</SelectContent>
									</Select>
								</Field>
								<Field>
									<FieldLabel htmlFor="convert-image-dpi">清晰度</FieldLabel>
									<Select
										value={String(imageDpi)}
										onValueChange={(value) =>
											setImageDpi(Number(value) as PdfConvertImageDpi)
										}
									>
										<SelectTrigger id="convert-image-dpi" className="w-full">
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											{DPI_OPTIONS.map((dpi) => (
												<SelectItem key={dpi} value={String(dpi)}>
													{dpi} DPI
													{dpi === 150 ? "（推荐）" : ""}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</Field>
								<Field data-invalid={rangeError ? true : undefined}>
									<FieldLabel htmlFor="convert-image-pages">
										页码范围
									</FieldLabel>
									<Input
										id="convert-image-pages"
										value={imageRanges}
										aria-invalid={rangeError ? true : undefined}
										placeholder="例如：1-3, 5, 8-10"
										onChange={(event) => setImageRanges(event.target.value)}
									/>
									{rangeError ? (
										<FieldError>{rangeError}</FieldError>
									) : (
										<FieldDescription>
											留空表示全部 {file.pageCount} 页。
										</FieldDescription>
									)}
								</Field>
							</FieldGroup>
						</TabsContent>
						<TabsContent value="compress" className="flex flex-col gap-4">
							<FieldSet>
								<FieldLegend variant="label">压缩强度</FieldLegend>
								<RadioGroup
									value={compressLevel}
									onValueChange={(value) =>
										setCompressLevel(value as PdfCompressLevel)
									}
								>
									{COMPRESS_PRESETS.map((preset) => (
										<Field key={preset.value} orientation="horizontal">
											<RadioGroupItem
												id={`convert-compress-${preset.value}`}
												value={preset.value}
											/>
											<FieldContent>
												<FieldLabel
													htmlFor={`convert-compress-${preset.value}`}
												>
													{preset.label}
												</FieldLabel>
												<FieldDescription>
													{preset.description}
												</FieldDescription>
											</FieldContent>
										</Field>
									))}
								</RadioGroup>
							</FieldSet>
							<Alert>
								<Info aria-hidden="true" />
								<AlertDescription>
									压缩只生成新文件，不修改原文件。扫描件通常压缩效果更明显。
								</AlertDescription>
							</Alert>
						</TabsContent>
						<TabsContent value="security" className="flex flex-col gap-4">
							{capabilities.encrypt && capabilities.decrypt ? (
								<Field>
									<FieldLabel htmlFor="convert-security-mode">
										操作方式
									</FieldLabel>
									<Select
										value={securityMode}
										onValueChange={(value) =>
											setSecurityMode(value as "encrypt" | "decrypt")
										}
									>
										<SelectTrigger
											id="convert-security-mode"
											className="w-full"
										>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="encrypt">添加密码保护</SelectItem>
											<SelectItem value="decrypt">移除密码</SelectItem>
										</SelectContent>
									</Select>
								</Field>
							) : null}
							{securityMode === "encrypt" ? (
								<FieldGroup>
									<Field>
										<FieldLabel htmlFor="convert-open-password">
											打开密码
										</FieldLabel>
										<Input
											id="convert-open-password"
											type="password"
											autoComplete="new-password"
											value={openPassword}
											onChange={(event) => setOpenPassword(event.target.value)}
										/>
										<FieldDescription>
											打开 PDF 时需要输入的密码。
										</FieldDescription>
									</Field>
									<Field>
										<FieldLabel htmlFor="convert-permissions-password">
											权限密码（可选）
										</FieldLabel>
										<Input
											id="convert-permissions-password"
											type="password"
											autoComplete="new-password"
											value={permissionsPassword}
											onChange={(event) =>
												setPermissionsPassword(event.target.value)
											}
										/>
										<FieldDescription>
											用于限制打印、复制和修改；留空时沿用打开密码。
										</FieldDescription>
									</Field>
									<Field data-invalid={visiblePasswordError ? true : undefined}>
										<FieldLabel htmlFor="convert-confirm-password">
											确认打开密码
										</FieldLabel>
										<Input
											id="convert-confirm-password"
											type="password"
											autoComplete="new-password"
											value={confirmPassword}
											aria-invalid={visiblePasswordError ? true : undefined}
											onChange={(event) =>
												setConfirmPassword(event.target.value)
											}
										/>
										{visiblePasswordError ? (
											<FieldError>{visiblePasswordError}</FieldError>
										) : null}
									</Field>
									<FieldSet>
										<FieldLegend variant="label">允许的操作</FieldLegend>
										<Field orientation="horizontal">
											<Checkbox
												id="convert-allow-print"
												checked={allowPrint}
												onCheckedChange={(checked) =>
													setAllowPrint(checked === true)
												}
											/>
											<FieldLabel htmlFor="convert-allow-print">
												允许打印
											</FieldLabel>
										</Field>
										<Field orientation="horizontal">
											<Checkbox
												id="convert-allow-copy"
												checked={allowCopy}
												onCheckedChange={(checked) =>
													setAllowCopy(checked === true)
												}
											/>
											<FieldLabel htmlFor="convert-allow-copy">
												允许复制内容
											</FieldLabel>
										</Field>
										<Field orientation="horizontal">
											<Checkbox
												id="convert-allow-modify"
												checked={allowModify}
												onCheckedChange={(checked) =>
													setAllowModify(checked === true)
												}
											/>
											<FieldLabel htmlFor="convert-allow-modify">
												允许修改内容
											</FieldLabel>
										</Field>
									</FieldSet>
								</FieldGroup>
							) : (
								<Field data-invalid={visiblePasswordError ? true : undefined}>
									<FieldLabel htmlFor="convert-decrypt-password">
										密码
									</FieldLabel>
									<Input
										id="convert-decrypt-password"
										type="password"
										autoComplete="current-password"
										value={decryptPassword}
										aria-invalid={visiblePasswordError ? true : undefined}
										onChange={(event) => setDecryptPassword(event.target.value)}
									/>
									{visiblePasswordError ? (
										<FieldError>{visiblePasswordError}</FieldError>
									) : (
										<FieldDescription>
											输入 PDF 的打开密码；若文件只设置了权限密码，可以留空。
										</FieldDescription>
									)}
								</Field>
							)}
						</TabsContent>
						<TabsContent value="docx" className="flex flex-col gap-4">
							<FieldGroup>
								<div className="grid gap-4 sm:grid-cols-2">
									<Field data-invalid={docxError ? true : undefined}>
										<FieldLabel htmlFor="convert-docx-start">
											起始页码（可选）
										</FieldLabel>
										<Input
											id="convert-docx-start"
											type="number"
											min={1}
											max={file.pageCount}
											value={docxStart}
											aria-invalid={docxError ? true : undefined}
											placeholder="1"
											onChange={(event) => setDocxStart(event.target.value)}
										/>
									</Field>
									<Field data-invalid={docxError ? true : undefined}>
										<FieldLabel htmlFor="convert-docx-end">
											结束页码（可选）
										</FieldLabel>
										<Input
											id="convert-docx-end"
											type="number"
											min={1}
											max={file.pageCount}
											value={docxEnd}
											aria-invalid={docxError ? true : undefined}
											placeholder={String(file.pageCount)}
											onChange={(event) => setDocxEnd(event.target.value)}
										/>
									</Field>
								</div>
								{docxError ? (
									<FieldError>{docxError}</FieldError>
								) : (
									<FieldDescription>
										留空表示从第 1 页到最后一页。
									</FieldDescription>
								)}
							</FieldGroup>
							<Alert>
								<Info aria-hidden="true" />
								<AlertDescription>
									复杂表格或扫描件转换后可能存在排版偏差，请转换后核对。
								</AlertDescription>
							</Alert>
						</TabsContent>
					</Tabs>
				) : (
					<Alert>
						<Info aria-hidden="true" />
						<AlertDescription>当前没有可用的转换功能。</AlertDescription>
					</Alert>
				)}
				{job ? (
					<ConvertJobStatus
						jobs={[job]}
						api={api}
						onRefresh={onPdfCreated}
						onJobChange={setJob}
					/>
				) : null}
				{error ? (
					<Alert variant="destructive">
						<CircleAlert aria-hidden="true" />
						<AlertDescription>{error}</AlertDescription>
					</Alert>
				) : null}
				<DialogFooter>
					<Button variant="outline" onClick={() => onOpenChange(false)}>
						关闭
					</Button>
					{tabs.length ? (
						<Button
							disabled={starting || activeJob}
							onClick={() => void submit()}
						>
							{starting || activeJob ? <Spinner aria-label="正在处理" /> : null}
							{starting
								? "正在提交…"
								: activeJob
									? "转换中…"
									: job
										? "再次转换"
										: TAB_ACTIONS[activeTab]}
						</Button>
					) : null}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function parseDocxRange(
	startInput: string,
	endInput: string,
	totalPages: number,
): { startPage?: number; endPage?: number } | { error: string } {
	const startValue = startInput.trim();
	const endValue = endInput.trim();
	if (!startValue && !endValue) return {};
	const start = startValue ? Number(startValue) : 1;
	const end = endValue ? Number(endValue) : totalPages;
	if (!Number.isSafeInteger(start) || start < 1)
		return { error: "起始页码必须是大于 0 的整数。" };
	if (!Number.isSafeInteger(end) || end < 1)
		return { error: "结束页码必须是大于 0 的整数。" };
	if (start > end) return { error: "起始页码不能大于结束页码。" };
	if (end > totalPages)
		return { error: `页码超出文件范围（共 ${totalPages} 页）。` };
	return { startPage: start - 1, endPage: end - 1 };
}
