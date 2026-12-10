import Link from "next/link";
import {
	PageShell,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { requireSession } from "@/lib/session";
import { workspaceUrl } from "@/lib/workspace-url";
import { CreateSupplier } from "./create-supplier";
export const metadata = { title: "新建供应商" };
export default async function NewSupplierPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	const [{ slug }] = await Promise.all([params, requireSession()]);
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>新建供应商</PageShellTitle>
				</PageShellHeading>
				<Link href={workspaceUrl(slug, "/suppliers")}>返回供应商列表</Link>
			</PageShellHeader>
			<PageShellContent>
				<CreateSupplier />
			</PageShellContent>
		</PageShell>
	);
}
