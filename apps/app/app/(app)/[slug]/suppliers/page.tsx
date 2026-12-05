import type { Metadata } from "next";
import {
	PageShell,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { requireSession } from "@/lib/session";
import { SupplierList } from "./supplier-list";

export const metadata: Metadata = { title: "供应商" };

export default async function SuppliersPage() {
	await requireSession();
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>供应商</PageShellTitle>
				</PageShellHeading>
			</PageShellHeader>
			<PageShellContent>
				<SupplierList />
			</PageShellContent>
		</PageShell>
	);
}
