import { Button } from "@crm/ui/components/button";
import Link from "next/link";
import type { ReactNode } from "react";
import {
	PageShell,
	PageShellActions,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import type { ShippingKey } from "./shipping-copy";
import { ShippingHeading } from "./shipping-ui";

export function ShippingShell({
	title,
	backHref,
	children,
}: {
	title: ShippingKey;
	backHref?: string;
	children: ReactNode;
}) {
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>
						<ShippingHeading label={title} />
					</PageShellTitle>
				</PageShellHeading>
				{backHref ? (
					<PageShellActions>
						<Button asChild variant="outline">
							<Link href={backHref}>
								<ShippingHeading label="back" />
							</Link>
						</Button>
					</PageShellActions>
				) : null}
			</PageShellHeader>
			<PageShellContent>{children}</PageShellContent>
		</PageShell>
	);
}
