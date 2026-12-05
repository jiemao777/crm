import { notFound } from "next/navigation";
import { CustomerScheduleDesktopNotifications } from "@/components/crm/customer-schedule-desktop-notifications";
import { MailForegroundSync } from "@/components/crm/mail-foreground-sync";
import { QuickSwitcher } from "@/components/crm/quick-switcher";
import { RecordSheetHost } from "@/components/crm/record-sheet/record-sheet-host";
import { MobileNavProvider } from "@/components/mobile-nav";
import { WorkspaceShellSwitch } from "@/components/workspace-shell-switch";
import { isIngchoBrand } from "@/lib/branding";
import { requireGoogleAccess } from "@/lib/session";
import { HydrateClient } from "@/lib/trpc/hydrate";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { MailDesktopNotifications } from "./mail/mail-desktop-notifications";
import { MailPushRegistration } from "./mail/mail-push-registration";

export default async function AppLayout({
	children,
	params,
}: Readonly<{
	children: React.ReactNode;
	params: Promise<{ slug: string }>;
}>) {
	const queryClient = getServerQueryClient();
	const trpc = getServerTrpc();
	const [{ user }, { slug }, workspace] = await Promise.all([
		requireGoogleAccess(),
		params,
		queryClient.fetchQuery(trpc.workspace.get.queryOptions()).catch(() => null),
		queryClient.prefetchQuery(trpc.access.me.queryOptions()),
	]);

	if (workspace && workspace.slug !== slug) notFound();

	return (
		<MobileNavProvider>
			<div data-slot="workspace-shell" className="isolate flex h-svh flex-col">
				<HydrateClient>
					<WorkspaceShellSwitch
						ingchoBrand={isIngchoBrand()}
						user={{
							name: user.name,
							email: user.email,
							image: user.image ?? null,
						}}
					>
						{children}
					</WorkspaceShellSwitch>
				</HydrateClient>

				<RecordSheetHost />

				<QuickSwitcher />

				<MailDesktopNotifications key={user.id} userId={user.id} slug={slug} />
				<MailPushRegistration key={`push:${slug}`} slug={slug} />
				<MailForegroundSync />
				<CustomerScheduleDesktopNotifications
					key={`schedules:${user.id}`}
					userId={user.id}
					slug={slug}
				/>
			</div>
		</MobileNavProvider>
	);
}
