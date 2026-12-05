"use client";

import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useLanguage } from "@/lib/i18n";

type Attachment = { id: string; name: string; byteSize: number };
const labels = {
	zh: {
		title: "孚盟历史附件",
		empty: "暂无已核实的附件",
		loading: "正在读取附件",
		error: "无法读取附件，点击重试",
		download: "下载",
	},
	"zh-Hant": {
		title: "孚盟歷史附件",
		empty: "暫無已核實的附件",
		loading: "正在讀取附件",
		error: "無法讀取附件，點擊重試",
		download: "下載",
	},
	en: {
		title: "Archived Fumeng attachments",
		empty: "No verified attachments",
		loading: "Loading attachments",
		error: "Could not load attachments. Retry",
		download: "Download",
	},
};

export function FumengTradeAttachments({
	parent,
	id,
}: {
	parent: "orders" | "logistics";
	id: string;
}) {
	const { language, locale } = useLanguage();
	const text = labels[language];
	const path = `/api/fumeng-trade-attachments/${parent}/${encodeURIComponent(id)}`;
	const query = useQuery({
		queryKey: ["fumeng-trade-attachments", parent, id],
		queryFn: async ({ signal }) => {
			const response = await fetch(path, { signal, cache: "no-store" });
			if (!response.ok) throw new Error(text.error);
			return (await response.json()) as Attachment[];
		},
	});
	return (
		<section aria-label={text.title} className="space-y-2">
			<h3 className="text-sm font-medium">{text.title}</h3>
			{query.isPending ? (
				<p className="text-sm text-muted-foreground" role="status">
					{text.loading}
				</p>
			) : query.isError ? (
				<button
					className="text-sm text-primary underline"
					type="button"
					onClick={() => void query.refetch()}
				>
					{text.error}
				</button>
			) : query.data.length === 0 ? (
				<p className="text-sm text-muted-foreground">{text.empty}</p>
			) : (
				<ul className="divide-y">
					{query.data.map((item) => (
						<li
							key={item.id}
							className="flex items-center justify-between gap-2 py-2 text-sm"
						>
							<a
								className="flex min-w-0 items-center gap-2 text-primary hover:underline"
								href={`${path}/${encodeURIComponent(item.id)}`}
								download
								aria-label={`${text.download} ${item.name}`}
							>
								<Download aria-hidden="true" size={16} className="shrink-0" />
								<span className="break-all">{item.name}</span>
							</a>
							<span className="shrink-0 text-muted-foreground">
								{new Intl.NumberFormat(locale, {
									maximumFractionDigits: 1,
								}).format(item.byteSize / 1024)}{" "}
								KB
							</span>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
