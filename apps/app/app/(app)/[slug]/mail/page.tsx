import type { Metadata } from "next";
import { getRequestTranslation } from "@/lib/i18n-server";
import { mailListInput } from "@/lib/mail-list-input";
import { requireSession } from "@/lib/session";
import { HydrateClient } from "@/lib/trpc/hydrate";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { MailboxClient } from "./mailbox-client";

export async function generateMetadata(): Promise<Metadata> {
	return { title: await getRequestTranslation("mail.title") };
}

export default async function MailPage({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	const [, search] = await Promise.all([requireSession(), searchParams]);
	const firstInboxPage = Object.entries(search).every(
		([key, value]) =>
			value === undefined ||
			(key === "mailPage" && value === "1") ||
			(key === "folder" && value === "inbox"),
	);
	if (firstInboxPage) {
		const queryClient = getServerQueryClient();
		const trpc = getServerTrpc();
		const preferences = await queryClient
			.fetchQuery(trpc.mailSettings.preferences.queryOptions({}))
			.catch(() => null);
		if (preferences) {
			void queryClient.prefetchQuery(
				trpc.google.threads.queryOptions({
					...mailListInput(preferences.effective),
					page: 1,
				}),
			);
		}
	}

	return (
		<div className="flex min-h-0 min-w-0 flex-1 flex-col">
			<HydrateClient>
				<MailboxClient />
			</HydrateClient>
		</div>
	);
}
