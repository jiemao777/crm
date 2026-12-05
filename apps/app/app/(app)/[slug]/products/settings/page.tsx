import { Button } from "@crm/ui/components/button";
import {
	SettingsPage,
	SettingsPageHeader,
} from "@crm/ui/components/settings-page";
import Link from "next/link";
import { PageShell } from "@/components/page-shell";
import { TranslatedTitle } from "@/components/translated-text";
import { requireSession } from "@/lib/session";
import { ProductConfiguration } from "./product-configuration";

export const metadata = { title: "产品规格设置" };

export default async function ProductSettingsPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	await requireSession();
	const { slug } = await params;
	return (
		<PageShell surface="canvas">
			<SettingsPage variant="tabs">
				<SettingsPageHeader
					title={<TranslatedTitle k="nav.productSettings" />}
					actions={
						<Button asChild variant="outline">
							<Link href={`/${encodeURIComponent(slug)}/products`}>
								<TranslatedTitle k="nav.products" />
							</Link>
						</Button>
					}
				/>
				<ProductConfiguration />
			</SettingsPage>
		</PageShell>
	);
}
