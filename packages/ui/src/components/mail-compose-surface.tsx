"use client";

import type { ComponentProps, ReactNode } from "react";
import { Dialog, DialogContent } from "@crm/ui/components/dialog";
import "./mail-compose.css";
import "./mail-compose-refinement.css";
import "./mail-compose-contacts.css";

type ComposeSurfaceProps = ComponentProps<typeof DialogContent> & {
	"data-quick-compact"?: boolean;
	"data-editor-expanded"?: boolean;
	"data-contact-open"?: boolean;
	contacts?: ReactNode;
};

export function InlineComposeRoot({ children }: ComponentProps<typeof Dialog>) {
	return <>{children}</>;
}
export function InlineComposeContent({
	children,
	"aria-label": label,
	"data-quick-compact": compact,
	"data-editor-expanded": expanded,
	onDragOver,
	onDropCapture,
}: ComposeSurfaceProps) {
	return (
		<section
			data-slot="mail-compose"
			data-compose-layout="inline"
			data-quick-compact={compact}
			data-editor-expanded={expanded}
			aria-label={label}
			onDragOver={onDragOver}
			onDropCapture={onDropCapture}
			className="mail-compose flex min-h-96 flex-col overflow-hidden rounded-lg border bg-card"
		>
			{children}
		</section>
	);
}

export function WorkspaceComposeContent({
	children,
	contacts,
	"aria-label": label,
	"data-editor-expanded": expanded,
	"data-contact-open": contactsOpen,
	onDragOver,
	onDropCapture,
}: ComposeSurfaceProps) {
	return (
		<section
			data-slot="mail-compose"
			data-compose-layout="workspace"
			data-editor-expanded={expanded}
			data-contact-open={contactsOpen}
			aria-label={label}
			onDragOver={onDragOver}
			onDropCapture={onDropCapture}
			className="mail-compose flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
		>
			<div
				data-slot="mail-compose-main"
				className="flex min-h-0 min-w-0 flex-1 flex-col"
			>
				{children}
			</div>
			{contacts}
		</section>
	);
}
