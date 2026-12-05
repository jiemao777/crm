import { HydrateClient } from "@/lib/trpc/hydrate";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { SettingsFrame } from "./settings-frame";
import { SettingsSidebar } from "./settings-sidebar";

export default async function SettingsLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	await getServerQueryClient().prefetchQuery(
		getServerTrpc().access.me.queryOptions(),
	);
	return (
		<SettingsFrame
			sidebar={
				<HydrateClient>
					<SettingsSidebar />
				</HydrateClient>
			}
		>
			{children}
		</SettingsFrame>
	);
}
