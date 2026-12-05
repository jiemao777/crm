"use client";

import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Settings2 } from "lucide-react";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";

export type ReminderKind =
	RouterInputs["dashboard"]["saveReminderPreferences"]["hidden"][number];
export type DisplayOption = {
	kind: ReminderKind;
	label: string;
	group: string;
};
type Preferences = RouterOutputs["dashboard"]["reminderPreferences"];

export function WorkbenchReminderDisplay({
	options,
	settings,
}: {
	options: DisplayOption[];
	settings?: Preferences;
}) {
	const { language } = useLanguage();
	const zh = language !== "en";
	const trpc = useTRPC();
	const cache = useQueryClient();
	const [draft, setDraft] = useState<Preferences | null>(null);
	const save = useMutation(
		trpc.dashboard.saveReminderPreferences.mutationOptions({
			onSuccess: (data) => {
				cache.setQueryData(trpc.dashboard.reminderPreferences.queryKey(), data);
				setDraft(null);
			},
			onError: () => {
				void cache.invalidateQueries({
					queryKey: trpc.dashboard.reminderPreferences.queryKey(),
				});
			},
		}),
	);
	return (
		<Dialog
			open={draft !== null}
			onOpenChange={(open) => {
				if (save.isPending) return;
				save.reset();
				setDraft(open && settings ? settings : null);
			}}
		>
			<DialogTrigger asChild>
				<Button variant="outline" size="sm" disabled={!settings}>
					<Settings2 aria-hidden />
					{zh ? "显示设置" : "Display settings"}
				</Button>
			</DialogTrigger>
			{draft && (
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							{zh ? "跟进任务显示设置" : "Follow-up display settings"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? "选择希望在自己工作台上看到的提醒。"
								: "Choose which reminders appear on your workbench."}
						</DialogDescription>
					</DialogHeader>
					{[...new Set(options.map((item) => item.group))].map((group) => (
						<fieldset key={group} className="grid gap-2">
							<legend className="mb-2 font-medium">{group}</legend>
							{options
								.filter((item) => item.group === group)
								.map((item) => (
									<label className="flex items-center gap-2" key={item.kind}>
										<Checkbox
											checked={!draft.hidden.includes(item.kind)}
											disabled={save.isPending}
											onCheckedChange={(checked) =>
												setDraft({
													...draft,
													hidden: checked
														? draft.hidden.filter((k) => k !== item.kind)
														: [...draft.hidden, item.kind],
												})
											}
										/>
										{item.label}
									</label>
								))}
						</fieldset>
					))}
					{save.isError && <p role="alert">{save.error.message}</p>}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={save.isPending}
							onClick={() => setDraft(null)}
						>
							{zh ? "取消" : "Cancel"}
						</Button>
						<Button
							disabled={save.isPending}
							onClick={() =>
								save.mutate({
									version: draft.version,
									hidden: draft.hidden.filter((k): k is ReminderKind =>
										[
											"replyQueue",
											"replyRules",
											"dueMail",
											"followRules",
											"overdueTasks",
											"todayTasks",
										].includes(k),
									),
								})
							}
						>
							{zh ? "保存" : "Save"}
						</Button>
					</DialogFooter>
				</DialogContent>
			)}
		</Dialog>
	);
}
