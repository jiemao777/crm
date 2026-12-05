"use client";

import { MAX_MAIL_ATTACHMENT_BYTES } from "@crm/db/mail-content";
import {
	localMeetingInstant,
	meetingDraftMimeType,
	meetingInviteDraft,
} from "@crm/db/mail-meeting-invite";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { Textarea } from "@crm/ui/components/textarea";
import { useQuery } from "@tanstack/react-query";
import { CalendarPlus, Cloud, FileText, Package } from "lucide-react";
import {
	type ReactNode,
	useDeferredValue,
	useId,
	useRef,
	useState,
} from "react";
import { useLanguage } from "@/lib/i18n";
import { quotationMailDetails } from "@/lib/quotation-mail-details";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess, useRecordAccess } from "@/lib/use-access";

type Material = "cloud" | "product" | "order" | "meeting";
const PAGE_SIZE = 20;
const actions = [
	{
		id: "cloud",
		Icon: Cloud,
		label: ["云文档", "雲端文件", "Cloud documents"],
	},
	{ id: "product", Icon: Package, label: ["产品", "產品", "Products"] },
	{ id: "order", Icon: FileText, label: ["单据", "單據", "Sales documents"] },
	{
		id: "meeting",
		Icon: CalendarPlus,
		label: ["会议邀约", "會議邀約", "Meeting invitation"],
	},
] as const;

function useLabels() {
	const { language } = useLanguage();
	return (zh: string, hant: string, en: string) =>
		language === "en" ? en : language === "zh-Hant" ? hant : zh;
}

type PickRow = {
	id: string;
	label: string;
	detail?: string;
	disabled?: boolean;
	pick: () => void;
};
type ListSpec = {
	rows: PickRow[];
	total: number;
	pending: boolean;
	failed: boolean;
	retry?: () => void;
};

function MaterialList({
	list,
	page,
	setPage,
}: {
	list: ListSpec;
	page: number;
	setPage: (page: number) => void;
}) {
	const label = useLabels();
	if (list.pending)
		return <p role="status">{label("正在读取…", "正在讀取…", "Loading…")}</p>;
	if (list.failed)
		return (
			<div role="alert" className="flex items-center gap-2">
				{label("读取失败。", "讀取失敗。", "Could not load records.")}
				{list.retry && (
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={list.retry}
					>
						{label("重试", "重試", "Retry")}
					</Button>
				)}
			</div>
		);
	return (
		<>
			{list.rows.length ? (
				<ul className="max-h-60 divide-y overflow-auto">
					{list.rows.map((row) => (
						<li key={row.id}>
							<Button
								type="button"
								disabled={row.disabled}
								variant="ghost"
								onClick={row.pick}
								className="h-auto min-h-8 w-full justify-start gap-2 rounded-control px-2 text-left"
							>
								<span className="min-w-0 break-words">{row.label}</span>
								{row.detail && (
									<span className="min-w-0 break-words text-muted-foreground text-xs">
										{row.detail}
									</span>
								)}
							</Button>
						</li>
					))}
				</ul>
			) : (
				<p className="text-muted-foreground">
					{label("没有匹配记录", "沒有符合的紀錄", "No matching records")}
				</p>
			)}
			{list.total > PAGE_SIZE && (
				<div className="flex items-center justify-between gap-2">
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={page === 1}
						onClick={() => setPage(page - 1)}
					>
						{label("上一页", "上一頁", "Previous")}
					</Button>
					<span role="status">
						{page} / {Math.ceil(list.total / PAGE_SIZE)}
					</span>
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={page * PAGE_SIZE >= list.total}
						onClick={() => setPage(page + 1)}
					>
						{label("下一页", "下一頁", "Next")}
					</Button>
				</div>
			)}
		</>
	);
}

function useListSearch() {
	const [search, setSearch] = useState("");
	const [selectedPage, setPage] = useState(1);
	const q = useDeferredValue(search.trim());
	return {
		search,
		q,
		page: q === search.trim() ? selectedPage : 1,
		setPage,
		setSearch(value: string) {
			setSearch(value);
			setPage(1);
		},
	};
}

function SearchInput({
	title,
	search,
}: {
	title: string;
	search: ReturnType<typeof useListSearch>;
}) {
	return (
		<Input
			aria-label={title}
			placeholder={title}
			maxLength={100}
			value={search.search}
			onChange={(event) => search.setSearch(event.currentTarget.value)}
		/>
	);
}

function Products({
	busy,
	insert,
}: {
	busy: boolean;
	insert: (text: string) => void;
}) {
	const label = useLabels();
	const trpc = useTRPC();
	const search = useListSearch();
	const query = useQuery(
		trpc.products.list.queryOptions({
			q: search.q,
			page: search.page,
			pageSize: PAGE_SIZE,
		}),
	);
	return (
		<>
			<SearchInput
				title={label(
					"搜索名称、编号或型号",
					"搜尋名稱、編號或型號",
					"Search by product name, code or model",
				)}
				search={search}
			/>
			<MaterialList
				page={search.page}
				setPage={search.setPage}
				list={{
					rows: (query.data?.rows ?? []).map((row) => ({
						id: row.id,
						label: row.name,
						detail: [row.code, row.model].filter(Boolean).join(" · "),
						disabled: busy,
						pick: () =>
							insert(
								[
									row.name,
									row.code && `SKU: ${row.code}`,
									row.model && `Model: ${row.model}`,
								]
									.filter(Boolean)
									.join("\n"),
							),
					})),
					total: query.data?.total ?? 0,
					pending: query.isPending,
					failed: query.isError,
					retry: () => void query.refetch(),
				}}
			/>
		</>
	);
}

type CompanySelection = { id: string; name: string };
type Attach = (load: () => Promise<File>) => void;

function DocumentFiles({
	companyId,
	orderOnly,
	busy,
	attach,
	allowed,
}: {
	companyId: string;
	orderOnly: boolean;
	busy: boolean;
	attach: Attach;
	allowed: boolean;
}) {
	const label = useLabels();
	const trpc = useTRPC();
	const search = useListSearch();
	const query = useQuery({
		...trpc.companies.documentList.queryOptions({
			companyId,
			...(orderOnly ? { source: "SALES_ORDER" as const } : {}),
			q: search.q,
			page: search.page,
			pageSize: PAGE_SIZE,
		}),
		enabled: allowed,
	});
	if (!allowed)
		return (
			<p>
				{label(
					"你没有此客户的文件下载权限。",
					"你沒有此客戶的檔案下載權限。",
					"You do not have permission to download files for this customer.",
				)}
			</p>
		);
	if (query.data?.storageAvailable === false)
		return (
			<p>
				{label(
					"文档存储当前不可用。",
					"文件儲存目前無法使用。",
					"Document storage is currently unavailable.",
				)}
			</p>
		);
	return (
		<>
			<SearchInput
				title={label("搜索文件名", "搜尋檔案名稱", "Search by file name")}
				search={search}
			/>
			<MaterialList
				page={search.page}
				setPage={search.setPage}
				list={{
					rows: (query.data?.rows ?? []).map((row) => ({
						id: row.id,
						label: row.name,
						detail:
							Number(row.byteSize) > MAX_MAIL_ATTACHMENT_BYTES
								? label("超过 10 MB", "超過 10 MB", "Over 10 MB")
								: row.folder?.name,
						disabled: busy || Number(row.byteSize) > MAX_MAIL_ATTACHMENT_BYTES,
						pick: () =>
							attach(async () => {
								const response = await fetch(
									`/api/customer-documents/private/${encodeURIComponent(companyId)}/${encodeURIComponent(row.id)}`,
									{
										cache: "no-store",
										redirect: "error",
									},
								);
								if (!response.ok)
									throw new Error(
										label(
											"无法下载此文件。",
											"無法下載此檔案。",
											"Could not download this file.",
										),
									);
								if (
									Number(response.headers.get("content-length")) >
									MAX_MAIL_ATTACHMENT_BYTES
								)
									throw new Error(
										label(
											"附件最大为 10 MB。",
											"附件大小上限為 10 MB。",
											"Attachments must be 10 MB or smaller.",
										),
									);
								const blob = await response.blob();
								return new File([blob], row.name, { type: row.contentType });
							}),
					})),
					total: query.data?.total ?? 0,
					pending: query.isPending,
					failed: query.isError,
					retry: () => void query.refetch(),
				}}
			/>
		</>
	);
}

function Quotations({
	companyId,
	busy,
	insert,
}: {
	companyId: string;
	busy: boolean;
	insert: (text: string) => void;
}) {
	const label = useLabels();
	const trpc = useTRPC();
	const search = useListSearch();
	const [deal, setDeal] = useState<{ id: string; name: string } | null>(null);
	const list = useQuery({
		...trpc.deals.list.queryOptions({
			companyId,
			q: search.q,
			page: search.page,
			pageSize: PAGE_SIZE,
		}),
		enabled: deal === null,
	});
	const detail = useQuery({
		...trpc.deals.byId.queryOptions({ id: deal?.id ?? "" }),
		enabled: deal !== null,
	});
	if (deal) {
		const quotes =
			detail.isSuccess && detail.data.company.id === companyId
				? detail.data.quotations
				: [];
		return (
			<>
				<div className="flex flex-wrap items-center gap-2">
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={busy}
						onClick={() => setDeal(null)}
					>
						{label("更换询盘", "更換詢盤", "Change inquiry")}
					</Button>
					<span>{deal.name}</span>
				</div>
				{detail.isPending && (
					<p role="status">{label("正在读取…", "正在讀取…", "Loading…")}</p>
				)}
				{detail.isError && (
					<p role="alert">
						{label(
							"读取报价失败。",
							"讀取報價失敗。",
							"Could not load quotations.",
						)}
					</p>
				)}
				{detail.isSuccess && !quotes.length && (
					<p>
						{label(
							"此询盘没有报价。",
							"此詢盤沒有報價。",
							"This inquiry has no quotations.",
						)}
					</p>
				)}
				<ul className="max-h-60 divide-y overflow-auto">
					{quotes.map((quote) => (
						<li key={quote.id}>
							<Button
								type="button"
								variant="ghost"
								className="w-full justify-start rounded-control"
								disabled={busy}
								onClick={() => insert(quotationMailDetails(quote))}
							>
								{quote.quoteNumber} · v{quote.version}
							</Button>
						</li>
					))}
				</ul>
			</>
		);
	}
	return (
		<>
			<SearchInput
				title={label("搜索询盘", "搜尋詢盤", "Search inquiries")}
				search={search}
			/>
			<MaterialList
				page={search.page}
				setPage={search.setPage}
				list={{
					rows: (list.data?.rows ?? []).map((row) => ({
						id: row.id,
						label: row.name,
						detail: row.inquiryNo ?? undefined,
						disabled: busy,
						pick: () => setDeal({ id: row.id, name: row.name }),
					})),
					total: list.data?.total ?? 0,
					pending: list.isPending,
					failed: list.isError,
					retry: () => void list.refetch(),
				}}
			/>
		</>
	);
}

function CompanyMaterials({
	company,
	orderOnly,
	busy,
	attach,
	insert,
	back,
}: {
	company: CompanySelection;
	orderOnly: boolean;
	busy: boolean;
	attach: Attach;
	insert: (value: string) => void;
	back: () => void;
}) {
	const label = useLabels();
	const access = useAccess();
	const recordAccess = useRecordAccess("company", company.id);
	const [quote, setQuote] = useState(false);
	const download =
		access.permission?.enabled === false
			? ["owner", "admin"].includes(access.permission.systemRole)
			: access.can("company", "download");
	if (access.pending || recordAccess.pending)
		return (
			<p role="status">
				{label("正在读取权限…", "正在讀取權限…", "Checking permissions…")}
			</p>
		);
	const canRead = access.can("company", "read") && recordAccess.can("read");
	return (
		<>
			<div className="flex flex-wrap items-center gap-2">
				<Button
					type="button"
					variant="outline"
					size="sm"
					disabled={busy}
					onClick={back}
				>
					{label("更换客户", "更換客戶", "Change customer")}
				</Button>
				<span className="min-w-0 break-words">{company.name}</span>
			</div>
			{!canRead ? (
				<p role="alert">
					{label(
						"无法读取此客户。",
						"無法讀取此客戶。",
						"Could not access this customer.",
					)}
				</p>
			) : (
				<>
					{orderOnly && (
						<div className="flex flex-wrap gap-2">
							<Button
								type="button"
								variant={quote ? "outline" : "secondary"}
								size="sm"
								aria-pressed={!quote}
								disabled={busy}
								onClick={() => setQuote(false)}
							>
								{label("订单文件", "訂單檔案", "Order files")}
							</Button>
							<Button
								type="button"
								variant={quote ? "secondary" : "outline"}
								size="sm"
								aria-pressed={quote}
								disabled={busy}
								onClick={() => setQuote(true)}
							>
								{label("插入报价正文", "插入報價內文", "Insert quotation text")}
							</Button>
						</div>
					)}
					{quote ? (
						<Quotations companyId={company.id} busy={busy} insert={insert} />
					) : (
						<DocumentFiles
							companyId={company.id}
							orderOnly={orderOnly}
							busy={busy}
							attach={attach}
							allowed={download && recordAccess.can("download")}
						/>
					)}
				</>
			)}
		</>
	);
}

function CustomerPicker({
	busy,
	attach,
	insert,
	orderOnly,
}: {
	busy: boolean;
	attach: Attach;
	insert: (text: string) => void;
	orderOnly: boolean;
}) {
	const label = useLabels();
	const trpc = useTRPC();
	const search = useListSearch();
	const [company, setCompany] = useState<CompanySelection | null>(null);
	const query = useQuery({
		...trpc.companies.list.queryOptions({
			q: search.q,
			page: search.page,
			pageSize: PAGE_SIZE,
		}),
		enabled: company === null,
	});
	if (company)
		return (
			<CompanyMaterials
				company={company}
				orderOnly={orderOnly}
				busy={busy}
				attach={attach}
				insert={insert}
				back={() => setCompany(null)}
			/>
		);
	return (
		<>
			<SearchInput
				title={label("搜索客户", "搜尋客戶", "Search customers")}
				search={search}
			/>
			<MaterialList
				page={search.page}
				setPage={search.setPage}
				list={{
					rows: (query.data?.rows ?? []).map((row) => ({
						id: row.id,
						label: row.name,
						disabled: busy,
						pick: () => setCompany({ id: row.id, name: row.name }),
					})),
					total: query.data?.total ?? 0,
					pending: query.isPending,
					failed: query.isError,
					retry: () => void query.refetch(),
				}}
			/>
		</>
	);
}

function MeetingFields({
	subject,
	busy,
	attach,
}: {
	subject: string;
	busy: boolean;
	attach: Attach;
}) {
	const label = useLabels();
	const id = useId();
	const [title, setTitle] = useState(subject);
	const [start, setStart] = useState("");
	const [end, setEnd] = useState("");
	const [location, setLocation] = useState("");
	const [description, setDescription] = useState("");
	const [invalid, setInvalid] = useState(false);
	const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	function addInvitation() {
		const startDate = localMeetingInstant(start);
		const endDate = localMeetingInstant(end);
		const content =
			startDate &&
			endDate &&
			meetingInviteDraft({
				title,
				location,
				description,
				start: startDate,
				end: endDate,
			});
		if (!content) {
			setInvalid(true);
			return;
		}
		setInvalid(false);
		attach(
			async () =>
				new File([content], "meeting-invitation.ics", {
					type: meetingDraftMimeType,
				}),
		);
	}
	return (
		<>
			<Field>
				<FieldLabel htmlFor={`${id}-title`}>
					{label("会议主题", "會議主旨", "Meeting title")}
				</FieldLabel>
				<Input
					id={`${id}-title`}
					value={title}
					onChange={(event) => setTitle(event.currentTarget.value)}
					maxLength={500}
					disabled={busy}
				/>
			</Field>
			<div className="grid gap-2 sm:grid-cols-2">
				<Field>
					<FieldLabel htmlFor={`${id}-start`}>
						{label("开始时间", "開始時間", "Start time")}
					</FieldLabel>
					<Input
						id={`${id}-start`}
						type="datetime-local"
						value={start}
						onChange={(event) => setStart(event.currentTarget.value)}
						disabled={busy}
					/>
				</Field>
				<Field>
					<FieldLabel htmlFor={`${id}-end`}>
						{label("结束时间", "結束時間", "End time")}
					</FieldLabel>
					<Input
						id={`${id}-end`}
						type="datetime-local"
						value={end}
						onChange={(event) => setEnd(event.currentTarget.value)}
						disabled={busy}
					/>
				</Field>
			</div>
			<p className="text-muted-foreground">
				{label("设备时区", "裝置時區", "Device time zone")} · {timezone}
			</p>
			<Field>
				<FieldLabel htmlFor={`${id}-location`}>
					{label(
						"地点或会议链接",
						"地點或會議連結",
						"Location or meeting link",
					)}
				</FieldLabel>
				<Input
					id={`${id}-location`}
					value={location}
					onChange={(event) => setLocation(event.currentTarget.value)}
					maxLength={500}
					disabled={busy}
				/>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${id}-description`}>
					{label("议程", "議程", "Agenda")}
				</FieldLabel>
				<Textarea
					id={`${id}-description`}
					value={description}
					onChange={(event) => setDescription(event.currentTarget.value)}
					maxLength={2000}
					disabled={busy}
				/>
			</Field>
			{invalid && (
				<p role="alert" className="text-destructive">
					{label(
						"请输入主题和有效时间，结束时间须晚于开始时间。",
						"請輸入主旨和有效時間，結束時間須晚於開始時間。",
						"Enter a title and valid times. The end must be after the start.",
					)}
				</p>
			)}
			<Button
				type="button"
				className="justify-self-end"
				disabled={busy}
				onClick={addInvitation}
			>
				{label("添加邀请附件", "加入邀請附件", "Attach invitation")}
			</Button>
		</>
	);
}

export function MailComposeMaterials({
	disabled,
	subject,
	onAttach,
	onInsert,
}: {
	disabled: boolean;
	subject?: string;
	onAttach: (load: () => Promise<File>) => Promise<boolean>;
	onInsert?: (text: string) => Promise<void>;
}) {
	const label = useLabels();
	const [active, setActive] = useState<Material | null>(null);
	const [busy, setBusy] = useState(false);
	const busyRef = useRef(false);
	const lastTrigger = useRef<HTMLButtonElement | null>(null);
	const [failure, setFailure] = useState<string | null>(null);

	async function apply(operation: () => Promise<boolean>) {
		if (busyRef.current) return;
		busyRef.current = true;
		setBusy(true);
		setFailure(null);
		try {
			if ((await operation()) !== false) setActive(null);
			else
				setFailure(
					label(
						"无法添加到草稿。",
						"無法加入草稿。",
						"Could not add to the draft.",
					),
				);
		} catch (error) {
			setFailure(
				error instanceof Error
					? error.message
					: label(
							"无法添加到草稿。",
							"無法加入草稿。",
							"Could not add to the draft.",
						),
			);
		} finally {
			busyRef.current = false;
			setBusy(false);
		}
	}

	const attach: Attach = (load) => void apply(() => onAttach(load));
	const insert = (text: string) =>
		void apply(async () => {
			if (!onInsert) return false;
			await onInsert(text);
			return true;
		});
	const activeAction = actions.find((action) => action.id === active);
	let contents: ReactNode;
	if (active === "product") contents = <Products busy={busy} insert={insert} />;
	if (active === "cloud" || active === "order")
		contents = (
			<CustomerPicker
				key={active}
				busy={busy}
				orderOnly={active === "order"}
				attach={attach}
				insert={insert}
			/>
		);
	if (active === "meeting")
		contents = (
			<MeetingFields subject={subject ?? ""} busy={busy} attach={attach} />
		);
	return (
		<>
			{actions
				.filter(({ id }) => (id === "meeting") === (subject !== undefined))
				.map(({ id, Icon, label: text }) => (
					<Button
						key={id}
						type="button"
						size="sm"
						variant="ghost"
						disabled={disabled}
						onClick={(event) => {
							lastTrigger.current = event.currentTarget;
							setFailure(null);
							setActive(id);
						}}
					>
						<Icon data-icon="inline-start" />
						{label(text[0], text[1], text[2])}
					</Button>
				))}
			<Dialog
				open={active !== null}
				onOpenChange={(open) => {
					if (!open && !busyRef.current) setActive(null);
				}}
			>
				<DialogContent
					className="max-h-[calc(100dvh-2rem)] overflow-auto text-sm"
					onCloseAutoFocus={(event) => {
						event.preventDefault();
						lastTrigger.current?.focus();
					}}
				>
					<DialogHeader>
						<DialogTitle>
							{activeAction &&
								label(
									activeAction.label[0],
									activeAction.label[1],
									activeAction.label[2],
								)}
						</DialogTitle>
						<DialogDescription>
							{active === "meeting"
								? label(
										"以邮件发送时，收件人和抄送人将作为与会者。",
										"以電子郵件寄出時，收件者和副本收件者將成為與會者。",
										"When sent from CRM, To and Cc recipients become attendees.",
									)
								: label(
										"选择要添加到当前草稿的内容。",
										"選擇要加入目前草稿的內容。",
										"Choose what to add to this draft.",
									)}
						</DialogDescription>
					</DialogHeader>
					{contents}
					{busy && (
						<p role="status">{label("正在添加…", "正在加入…", "Adding…")}</p>
					)}
					{failure && (
						<p role="alert" className="text-destructive">
							{failure}
						</p>
					)}
				</DialogContent>
			</Dialog>
		</>
	);
}
