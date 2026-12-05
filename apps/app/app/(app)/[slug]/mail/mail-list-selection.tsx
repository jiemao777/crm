"use client";

import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";

export function MailSelectionBanner({
	count,
	pageCount,
	total,
	all,
	busy,
	onAll,
	onClear,
}: {
	count: number;
	pageCount: number;
	total: number;
	all: boolean;
	busy: boolean;
	onAll: () => void;
	onClear: () => void;
}) {
	const { language } = useLanguage();
	if (!count) return null;
	return (
		<div
			data-slot="mail-selection-banner"
			className="flex flex-wrap items-center justify-center gap-2 border-b bg-primary/5 px-4 py-2 text-xs"
		>
			<span>
				{localizeUiText(
					language,
					all
						? `已选择全部 ${count} 封邮件`
						: count === pageCount
							? `已选择此页面上所有 ${count} 封邮件`
							: `已选择 ${count} 封邮件`,
					`${count} messages selected${all ? " across all pages" : " on this page"}`,
				)}
			</span>
			{!all && count === pageCount && total > pageCount ? (
				<Button variant="link" size="sm" disabled={busy} onClick={onAll}>
					{localizeUiText(
						language,
						`选择全部 ${total} 封邮件`,
						`Select all ${total} messages`,
					)}
				</Button>
			) : null}
			<Button variant="link" size="sm" disabled={busy} onClick={onClear}>
				{localizeUiText(language, "取消选择", "Clear selection")}
			</Button>
		</div>
	);
}

export function MailListPages({
	total,
	page,
	pages,
	loading,
	onPage,
}: {
	total: number | undefined;
	page: number;
	pages: number;
	loading: boolean;
	onPage: (page: number) => void;
}) {
	const { language } = useLanguage();
	return (
		<div data-slot="mail-pending-pages">
			<span aria-live="polite">
				{total === undefined
					? localizeUiText(language, "加载中…", "Loading…")
					: localizeUiText(
							language,
							`共 ${total} 封`,
							`${total} ${total === 1 ? "message" : "messages"}`,
						)}
			</span>
			<form
				key={page}
				onSubmit={(event) => {
					event.preventDefault();
					const next = Number(new FormData(event.currentTarget).get("page"));
					if (Number.isInteger(next) && next > 0 && next <= pages) onPage(next);
				}}
			>
				<Input
					name="page"
					type="number"
					min={1}
					max={pages}
					defaultValue={page}
					disabled={loading || !total}
					aria-label={localizeUiText(language, "页码", "Page number")}
				/>
			</form>
			<span>
				/ {pages}{" "}
				{localizeUiText(language, "页", pages === 1 ? "page" : "pages")}
			</span>
			<Button
				variant="ghost"
				size="icon-sm"
				disabled={loading || page <= 1}
				onClick={() => onPage(page - 1)}
				aria-label={localizeUiText(language, "上一页", "Previous page")}
			>
				<ChevronLeft />
			</Button>
			<Button
				variant="ghost"
				size="icon-sm"
				disabled={loading || page >= pages}
				onClick={() => onPage(page + 1)}
				aria-label={localizeUiText(language, "下一页", "Next page")}
			>
				<ChevronRight />
			</Button>
		</div>
	);
}
