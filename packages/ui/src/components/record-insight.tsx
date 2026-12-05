import { Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import { Spinner } from "./spinner";

export function RecordInsight({
	title,
	summary,
	fullText,
	expandLabel,
	meta,
	action,
	pending,
}: {
	title: string;
	summary: string;
	fullText?: string;
	expandLabel: string;
	meta?: ReactNode;
	action?: ReactNode;
	pending?: boolean;
}) {
	return (
		<section
			data-slot="record-insight"
			className="flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4"
		>
			<div className="flex min-w-0 items-center justify-between gap-2">
				<h3 className="flex min-w-0 items-center gap-2 font-semibold text-base">
					<Sparkles aria-hidden className="size-4 text-primary" />
					{title}
					{pending ? <Spinner /> : null}
				</h3>
				{action}
			</div>
			<p className="line-clamp-4 whitespace-pre-line break-words text-sm leading-relaxed text-muted-foreground">
				{summary}
			</p>
			{fullText ? (
				<details>
					<summary className="cursor-pointer rounded-md text-sm font-medium outline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">
						{expandLabel}
					</summary>
					<p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed">
						{fullText}
					</p>
				</details>
			) : null}
			{meta ? (
				<div className="text-xs text-muted-foreground">{meta}</div>
			) : null}
		</section>
	);
}
