"use client";
import { Alert, AlertDescription, AlertTitle } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

export function CustomerFollowUpMentions() {
	const trpc = useTRPC();
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const mentions = useQuery({
		...trpc.companies.followUpMentions.queryOptions(),
		enabled: access.can("followup", "read"),
		refetchInterval: 30000,
	});
	const read = useMutation(
		trpc.companies.markFollowUpMentionRead.mutationOptions({
			onSuccess: () => mentions.refetch(),
		}),
	);
	if (
		!access.can("followup", "read") ||
		mentions.isError ||
		!mentions.data?.length
	)
		return null;
	return (
		<Alert>
			<AlertTitle>
				{zh ? localizeUiText(language, "跟进中的@提醒") : "Follow-up mentions"}
			</AlertTitle>
			<AlertDescription>
				{mentions.data.map((mention) => (
					<p key={mention.id}>
						{mention.actorName} · {mention.companyName} · {mention.body}
						<Button
							variant="ghost"
							disabled={read.isPending}
							onClick={() => read.mutate({ id: mention.id })}
						>
							{zh ? localizeUiText(language, "标记已读") : "Mark read"}
						</Button>
					</p>
				))}
				{read.isError ? <p role="alert">{read.error.message}</p> : null}
			</AlertDescription>
		</Alert>
	);
}
