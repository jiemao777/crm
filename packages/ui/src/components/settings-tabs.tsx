"use client";

import { ScrollableTabsList } from "@crm/ui/components/scrollable-tabs-list";
import type { ComponentProps } from "react";

export function SettingsTabs(
	props: Omit<ComponentProps<typeof ScrollableTabsList>, "variant" | "scrollable">,
) {
	return <ScrollableTabsList {...props} variant="settings" />;
}
