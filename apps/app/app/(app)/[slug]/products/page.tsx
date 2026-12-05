import { Button } from "@crm/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import {
	PageShell,
	PageShellActions,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { TranslatedTitle } from "@/components/translated-text";
import { requireSession } from "@/lib/session";
import { ProductsCatalog } from "./products-catalog";

export const metadata: Metadata = { title: "产品" };

export default async function ProductsPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	await requireSession();
	const { slug } = await params;
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>
						<TranslatedTitle k="nav.products" />
					</PageShellTitle>
				</PageShellHeading>
				<PageShellActions>
					<Button asChild variant="outline">
						<Link href={`/${encodeURIComponent(slug)}/products/settings`}>
							<TranslatedTitle k="nav.productSettings" />
						</Link>
					</Button>
				</PageShellActions>
			</PageShellHeader>
			<PageShellContent>
				<ProductsCatalog />
			</PageShellContent>
		</PageShell>
	);
}
