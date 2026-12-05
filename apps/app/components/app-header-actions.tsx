"use client";

import { TopBarPageActions } from "@crm/ui/components/app-top-bar";
import { useMailWideLayout } from "@crm/ui/hooks/use-mail-wide-layout";
import { useMountEffect } from "@crm/ui/hooks/use-mount-effect";
import { type ReactNode, useState } from "react";
import { createPortal } from "react-dom";

export function AppHeaderActions({
	children,
	label,
}: {
	children: ReactNode;
	label: string;
}) {
	const [container, setContainer] = useState<HTMLElement | null>();
	const wide = useMailWideLayout();

	useMountEffect(() => {
		setContainer(document.getElementById("app-header-actions"));
	});

	const actions = (
		<TopBarPageActions aria-label={label} inline={!wide || !container}>
			{children}
		</TopBarPageActions>
	);

	if (container === undefined) return null;
	return wide && container ? createPortal(actions, container) : actions;
}
