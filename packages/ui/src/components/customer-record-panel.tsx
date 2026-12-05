import type { ReactNode } from "react";
import "./customer-record-panel.css";

export function CustomerRecordPanel({ kind, children }: {
	kind: "profile" | "business" | "tips" | "documents" | "history" | "research" | "analytics" | "contacts" | "custom-fields";
	children: ReactNode;
}) {
	return <div data-slot="customer-record-panel" data-kind={kind}>{children}</div>;
}
