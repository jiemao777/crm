import type { ComponentProps } from "react";
import "./mail-workspace.css";
import "./mail-reading.css";

export function MailWorkspace(props: ComponentProps<"div">) {
	return (
		<div
			data-slot="mail-workspace"
			className="mail-workspace flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
			{...props}
		/>
	);
}
