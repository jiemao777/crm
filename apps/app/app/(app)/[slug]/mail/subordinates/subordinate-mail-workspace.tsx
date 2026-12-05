"use client";

import { useRouter } from "next/navigation";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { SubordinateMail } from "./subordinate-mail";

export function SubordinateMailWorkspace() {
	const router = useRouter();
	const workspaceUrl = useWorkspaceUrl();
	return (
		<SubordinateMail onNavigate={(path) => router.push(workspaceUrl(path))} />
	);
}
