import type { Language } from "@/lib/i18n-core";
import {
	assignmentBacklogHours,
	dueSoonHours,
	type InquiryRow,
	type Snapshot,
} from "@/lib/operations/model";

export function durationText(
	ms: number,
	language: Language,
	remaining = false,
) {
	const minutes = Math.max(0, (remaining ? Math.ceil : Math.floor)(ms / 60000));
	const locale = { zh: "zh-CN", "zh-Hant": "zh-TW", en: "en-US" }[language];
	const unit = minutes >= 1440 ? "day" : minutes >= 60 ? "hour" : "minute";
	const size = unit === "day" ? 1440 : unit === "hour" ? 60 : 1;
	const format = (value: number, name: "day" | "hour" | "minute") =>
		new Intl.NumberFormat(locale, {
			style: "unit",
			unit: name,
			unitDisplay: "short",
		}).format(value);
	if (ms < 60000) return `< ${format(1, "minute")}`;
	const main = format(Math.floor(minutes / size), unit);
	const remainder = minutes % size;
	if (unit === "hour" && remainder)
		return `${main} ${format(remainder, "minute")}`;
	if (unit === "day" && minutes < 7 * 1440 && remainder >= 60)
		return `${main} ${format(Math.floor(remainder / 60), "hour")}`;
	return main;
}

export function ResponseClock({
	row,
	snapshot,
	language,
	formatTime,
}: {
	row: InquiryRow;
	snapshot: Snapshot;
	language: Language;
	formatTime: (timestamp: string) => string;
}) {
	const now = Date.parse(snapshot.now);
	const elapsed = now - Date.parse(row.receivedAt);
	const words = {
		zh: ["已等候", "已超时", "剩余", "收到"],
		"zh-Hant": ["已等候", "已逾時", "剩餘", "收到"],
		en: ["Waiting", "Overdue", "Due in", "Received"],
	}[language];
	let tone = "neutral",
		text = words[3];
	let timestamp = row.receivedAt;
	let timeLabel = { zh: "收到时间", "zh-Hant": "收到時間", en: "Received" }[
		language
	];
	if (row.status === "UNASSIGNED") {
		tone = elapsed >= assignmentBacklogHours * 3600000 ? "aged" : "neutral";
		text = `${words[0]} ${durationText(elapsed, language)}`;
	} else if (row.status === "ASSIGNED" && row.assignedAt) {
		const deadline = Date.parse(row.assignedAt) + snapshot.hours * 3600000;
		const left = deadline - now;
		tone =
			left <= 0
				? "overdue"
				: left <= dueSoonHours * 3600000
					? "soon"
					: "neutral";
		text =
			words[left <= 0 ? 1 : 2] +
			" " +
			durationText(Math.abs(left), language, left > 0);
		timestamp = new Date(deadline).toISOString();
		timeLabel = {
			zh: "首响截止",
			"zh-Hant": "首響截止",
			en: "First reply deadline",
		}[language];
	}
	return (
		<span className="op-clock" data-tone={tone}>
			<b>{text}</b>
			<time
				dateTime={timestamp}
				title={`${timeLabel} · ${formatTime(timestamp)}`}
			>
				<span className="sr-only">{timeLabel} </span>
				{formatTime(timestamp)}
			</time>
		</span>
	);
}
