"use client";

import { Button } from "@crm/ui/components/button";
import {
	MailOrganizationHint,
	MailOrganizationStack,
} from "@crm/ui/components/mail-organization-layout";
import { useState } from "react";
import {
	type ImportJob,
	type ImportOptions,
	type ImportReviewAction,
	MailImportDialogView,
} from "./mail-import-dialog";

const accounts = [
	{
		id: "fixture-account",
		email: "sales@example.test",
		label: "销售邮箱",
		enabled: true,
	},
	{
		id: "disabled-account",
		email: "disabled@example.test",
		label: "已停用邮箱",
		enabled: false,
	},
];
const folders = [
	{
		id: "folder-root",
		name: "历史归档",
		parentId: null,
		mailboxAccountId: null,
	},
	{
		id: "folder-child",
		name: "2026",
		parentId: "folder-root",
		mailboxAccountId: "fixture-account",
	},
];
const historical = {
	mailboxAccountId: "fixture-account",
	folderId: null,
	skipRules: true,
	skipAutomation: true,
	autoCreate: false,
} as const;
const initialJobs: ImportJob[] = [
	{
		id: "running",
		mailboxAccountId: "fixture-account",
		filename: "外贸询盘历史归档_2026_很长的文件名测试.zip",
		size: "15728640",
		status: "RUNNING",
		version: 1,
		total: 48,
		imported: 39,
		duplicates: 3,
		failed: 1,
		pending: 5,
		lastError: null,
		cancelRequested: false,
		storageDeletedAt: null,
		options: historical,
	},
	{
		id: "blocked",
		mailboxAccountId: "fixture-account",
		filename: "old-mail.pst",
		size: "13984768",
		status: "BLOCKED",
		version: 2,
		total: 9,
		imported: 8,
		duplicates: 0,
		failed: 1,
		pending: 0,
		lastError: "Choose your own enabled mailbox account.",
		cancelRequested: false,
		storageDeletedAt: null,
		options: historical,
	},
	{
		id: "completed",
		mailboxAccountId: "fixture-account",
		filename: "archive.mbox",
		size: "1048576",
		status: "COMPLETED",
		version: 3,
		total: 4,
		imported: 3,
		duplicates: 1,
		failed: 0,
		pending: 0,
		lastError: null,
		cancelRequested: true,
		storageDeletedAt: "2026-10-08T08:00:00.000Z",
		options: historical,
	},
];

export function MailImportDialogFixture({
	mode = "normal",
}: {
	mode?: "normal" | "uploading" | "error";
}) {
	const [open, setOpen] = useState(true);
	const [jobs, setJobs] = useState(initialJobs);
	const [selected, setSelected] = useState("running");
	const [page, setPage] = useState(0);
	const [progress, setProgress] = useState<number | null>(
		mode === "uploading" ? 42 : null,
	);
	const [error, setError] = useState<string | null>(
		mode === "error" ? "内存验收错误：上传连接中断，请重试。" : null,
	);
	const [action, setAction] = useState("尚未执行操作");
	const entries = Array.from({ length: page === 0 ? 20 : 4 }, (_, index) => {
		const ordinal = page * 20 + index;
		return {
			id: `fixture-${selected}-${ordinal}`,
			ordinal,
			entryKey: `zip:${ordinal}:客户往来/${ordinal + 1}.eml`,
			status:
				ordinal === 2 ? "FAILED" : ordinal === 1 ? "DUPLICATE" : "IMPORTED",
			error:
				ordinal === 2 ? "The message has no valid sender email address." : null,
			rfcMessageId: `<fixture-${ordinal}@example.test>`,
		};
	});
	async function upload(file: File, options: ImportOptions) {
		const id = `memory-upload-${jobs.length}`;
		setJobs((previous) => [
			{
				id,
				mailboxAccountId: options.mailboxAccountId,
				filename: file.name,
				size: String(file.size),
				status: "PENDING",
				version: 0,
				total: 0,
				imported: 0,
				duplicates: 0,
				failed: 0,
				pending: 0,
				lastError: null,
				cancelRequested: false,
				storageDeletedAt: null,
				options,
			},
			...previous,
		]);
		setSelected(id);
		setPage(0);
		setAction(
			`内存上传：${file.name}；skipRules=${options.skipRules}；skipAutomation=${options.skipAutomation}；autoCreate=false`,
		);
	}
	async function perform(review: ImportReviewAction) {
		setJobs((previous) =>
			previous.map((job) =>
				job.id !== review.job.id
					? job
					: review.type === "retry"
						? {
								...job,
								status: "PENDING",
								cancelRequested: false,
								lastError: null,
								version: job.version + 1,
							}
						: {
								...job,
								status: review.type === "cancel" ? "CANCELLED" : job.status,
								cancelRequested: true,
								storageDeletedAt: "2026-10-08T08:00:00.000Z",
								version: job.version + 1,
							},
			),
		);
		setAction(`内存确认：${review.type} ${review.job.id}`);
	}
	return (
		<MailOrganizationStack>
			<MailOrganizationHint>
				导入 UI 内存验收数据，不连接 API。
			</MailOrganizationHint>
			<Button onClick={() => setOpen(true)}>打开导入</Button>
			<output id="import-fixture-action">{action}</output>
			<MailImportDialogView
				open={open}
				onOpenChange={setOpen}
				language="zh"
				locale="zh-CN"
				accounts={accounts}
				folders={folders}
				jobs={jobs}
				selectedId={selected}
				onSelectJob={(id) => {
					setSelected(id);
					setPage(0);
				}}
				entries={entries}
				ledgerLoading={false}
				canPrevious={page > 0}
				canNext={page === 0}
				onPrevious={() => setPage(0)}
				onNext={() => setPage(1)}
				loading={false}
				error={error}
				canWrite
				busy={progress !== null}
				uploadProgress={progress}
				onUpload={upload}
				onAbortUpload={() => {
					setProgress(null);
					setError("内存验收：上传已取消，部分文件已清理。");
					setAction("内存上传取消");
				}}
				onAction={perform}
				onRefresh={() => setAction("内存记录已刷新")}
			/>
		</MailOrganizationStack>
	);
}
