import Calendar from "@carbon/icons-react/es/Calendar";
import Email from "@carbon/icons-react/es/Email";
import Information from "@carbon/icons-react/es/Information";
import Notebook from "@carbon/icons-react/es/Notebook";
import SendAlt from "@carbon/icons-react/es/SendAlt";
import Task from "@carbon/icons-react/es/Task";
import { Icon } from "@crm/ui/components/icon";
import { cn } from "@crm/ui/lib/utils";

type Kind = "mail-in" | "mail-out" | "note" | "meeting" | "task" | "other";

const icons = { "mail-in": Email, "mail-out": SendAlt, note: Notebook, meeting: Calendar, task: Task, other: Information };

export function CustomerLatestActivityCell({ kind, text, label }: { kind: Kind; text: string; label: string }) {
	return (
		<span data-slot="customer-latest-activity" data-kind={kind} className="flex min-w-0 items-center gap-2" title={text}>
			<Icon icon={icons[kind]} size={18} className={cn("size-[18px] shrink-0", kind === "mail-in" ? "text-activity-mail-in" : kind === "mail-out" ? "text-activity-mail-out" : "text-muted-foreground")} />
			<span className="sr-only">{label}: </span>
			<span className="truncate">{text}</span>
		</span>
	);
}
