import type { ReactNode } from "react";
import {
	AuthHeadingSwitch,
	AuthShellSwitch,
} from "@/components/lark-auth-shell";
import { getAppTitle, isIngchoBrand } from "@/lib/branding";

export function AuthShell({ children }: { children: ReactNode }) {
	return (
		<AuthShellSwitch ingchoBrand={isIngchoBrand()} appTitle={getAppTitle()}>
			{children}
		</AuthShellSwitch>
	);
}

export function AuthHeading({
	emailSignIn,
	title,
	description,
}: {
	title: ReactNode;
	description: ReactNode;
	emailSignIn?: boolean;
}) {
	return (
		<AuthHeadingSwitch
			emailSignIn={emailSignIn}
			ingchoBrand={isIngchoBrand()}
			appTitle={getAppTitle()}
			title={title}
			description={description}
		/>
	);
}
