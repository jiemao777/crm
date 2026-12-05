"use client";

import { useUiStyle } from "@crm/ui/hooks/use-ui-style";
import dynamic from "next/dynamic";
import type { ReactNode } from "react";

const LarkShell = dynamic(() =>
	import("@/components/lark-shell").then((module) => module.LarkShell),
);

const AppHeader = dynamic(() =>
	import("@/components/app-header").then((module) => module.AppHeader),
);

const AppIconRail = dynamic(() =>
	import("@/components/app-icon-rail").then((module) => module.AppIconRail),
);

type User = { name: string; email: string; image: string | null };

export function WorkspaceShellSwitch({
	user,
	ingchoBrand,
	children,
}: {
	user: User;
	ingchoBrand: boolean;
	children: ReactNode;
}) {
	const { uiStyle } = useUiStyle();

	if (uiStyle === "lark") {
		return (
			<LarkShell user={user} ingchoBrand={ingchoBrand}>
				{children}
			</LarkShell>
		);
	}

	return (
		<>
			<AppHeader ingchoBrand={ingchoBrand} user={user} />
			<div className="flex min-h-0 flex-1">
				<AppIconRail />
				{children}
			</div>
		</>
	);
}
