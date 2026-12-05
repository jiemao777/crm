"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { workspaceUrl } from "@/lib/workspace-url";

export function CustomerPoolClaim({
	companyId,
	version,
	workspaceSlug,
	allowed,
}: {
	companyId: string;
	version: number;
	workspaceSlug: string;
	allowed: boolean;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const router = useRouter();
	const { language } = useLanguage();
	const zh = language !== "en";
	const pending = useRef(false);
	const requestId = useRef<string | null>(null);
	const mutation = useMutation({
		...trpc.companies.claimFromPool.mutationOptions(),
		retry: false,
		onSuccess: async () => {
			await Promise.all([
				client.invalidateQueries({
					queryKey: trpc.companies.pathKey(),
					refetchType: "none",
				}),
				client.invalidateQueries({
					queryKey: trpc.customerPool.pathKey(),
					refetchType: "none",
				}),
			]);
			router.push(workspaceUrl(workspaceSlug, `/companies/${companyId}`));
		},
		onError: async () => {
			await client.invalidateQueries({ queryKey: trpc.access.me.queryKey() });
		},
		onSettled: () => {
			pending.current = false;
		},
	});
	if (!allowed) return null;
	return (
		<>
			<Button
				disabled={mutation.isPending || mutation.isSuccess}
				onClick={() => {
					if (pending.current || !allowed || mutation.isSuccess) return;
					pending.current = true;
					requestId.current ??= crypto.randomUUID();
					mutation.mutate({ companyId, version, requestId: requestId.current });
				}}
			>
				{mutation.isPending
					? zh
						? localizeUiText(language, "正在移入私海")
						: "Claiming"
					: zh
						? localizeUiText(language, "移入私海")
						: "Claim customer"}
			</Button>
			{mutation.error ? (
				<Alert variant="destructive">
					<AlertDescription>{mutation.error.message}</AlertDescription>
				</Alert>
			) : null}
		</>
	);
}
