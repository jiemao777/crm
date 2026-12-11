"use client";
import { useUiStyle } from "@crm/ui/hooks/use-ui-style";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useSyncExternalStore } from "react";
import { useLanguage } from "@/lib/i18n";
import { operationsAccess } from "@/lib/operations/model";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

const OperationsDesk = dynamic(() => import("./workbench"));
const eventName = "pangoo-workbench-view";
function subscribe(notify: () => void) {
	window.addEventListener(eventName, notify);
	window.addEventListener("storage", notify);
	return () => {
		window.removeEventListener(eventName, notify);
		window.removeEventListener("storage", notify);
	};
}
export function OperationsSwitch({
	userId,
	email,
	children,
}: {
	userId: string;
	email: string;
	children: ReactNode;
}) {
	const access = useAccess();
	const { uiStyle } = useUiStyle();
	const { language } = useLanguage();
	const role = operationsAccess("pangoo", email, access.permission);
	const key = `pangoo:operations-workbench:${userId}`;
	const view = useSyncExternalStore(
		subscribe,
		() => {
			try {
				return localStorage.getItem(key);
			} catch {
				return null;
			}
		},
		() => null,
	);
	const tasks = useSearchParams().get("workbench") === "tasks";
	if (!role.eligible || uiStyle !== "lark" || tasks) return children;
	const ops =
		view === "operations" || (view !== "lark" && role.defaultOperations);
	const label = (zh: string, en: string) => localizeUiText(language, zh, en);
	function select(next: string) {
		try {
			localStorage.setItem(key, next);
		} catch {}
		window.dispatchEvent(new Event(eventName));
	}
	return (
		<div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
			<fieldset
				className="flex min-w-0 shrink-0 justify-end gap-1 border-b bg-background px-4 py-1.5 text-xs"
				aria-label={label("工作台视图", "Workbench view")}
			>
				{(
					[
						["operations", label("运营动态", "Operations live")],
						["lark", label("效率新版", "Efficiency view")],
					] as const
				).map(([value, title]) => (
					<button
						key={value}
						type="button"
						className="rounded-md px-3 py-1.5 aria-pressed:bg-primary/10 aria-pressed:text-primary"
						aria-pressed={ops === (value === "operations")}
						onClick={() => select(value)}
					>
						{title}
					</button>
				))}
			</fieldset>
			<div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-auto">
				{ops ? <OperationsDesk key={userId} userId={userId} /> : children}
			</div>
		</div>
	);
}
