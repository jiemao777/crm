"use client";

import type { ComponentProps, ReactNode } from "react";
import { Portal } from "radix-ui";
import "./assistant-sidebar.css";

export function AssistantPortal(props: ComponentProps<typeof Portal.Root>) {
	return <Portal.Root {...props} />;
}

export function WorkspaceBrand({
	children,
	wordmark,
	...props
}: ComponentProps<"a"> & { wordmark?: ReactNode }) {
	return (
		<a
			data-slot="workspace-brand"
			className="min-w-0 truncate text-lg font-semibold tracking-tight text-foreground focus-visible:outline-2 focus-visible:outline-ring"
			{...props}
		>
			{wordmark ?? (
				<>
					<span className="sm:hidden">CRM</span>
					<span className="hidden sm:inline">{children}</span>
				</>
			)}
		</a>
	);
}

export function AssistantSurface({ expanded, hidden, ...props }: ComponentProps<"div"> & { expanded: boolean }) {
	return <div data-slot="assistant-surface" hidden={hidden} className={hidden ? "hidden" : expanded ? "fixed bottom-0 right-0 top-14 left-0 sm:left-[72px] z-50 flex flex-col overflow-hidden bg-card" : "fixed right-0 top-0 z-50 flex h-dvh w-[min(400px,100vw)] flex-col overflow-hidden border-l bg-card shadow-lg"} {...props} />;
}
