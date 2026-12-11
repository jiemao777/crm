import { Button } from "@crm/ui/components/button";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { PageShell } from "@/components/page-shell";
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
		<PageShell surface="workbench">
			<header className="-mx-4 -mt-4 flex flex-wrap items-center justify-between gap-2 border-b bg-card px-4 py-2 md:[[data-ui-style=lark]_&]:-mx-6 md:[[data-ui-style=lark]_&]:-mt-5 md:[[data-ui-style=lark]_&]:px-6">
				<nav aria-label="当前位置" className="flex items-center gap-2 text-xs">
					<Link
						href={workspaceUrl(slug, "/suppliers")}
						className="text-muted-foreground hover:underline"
					>
						供应商
					</Link>
					<span aria-hidden="true" className="text-muted-foreground">
						/
					</span>
					<span aria-current="page" className="font-medium">
						新建供应商
					</span>
				</nav>
				<Button variant="outline" asChild>
					<Link href={workspaceUrl(slug, "/suppliers")}>
						<ArrowLeft data-icon="inline-start" aria-hidden="true" />
						返回供应商列表
					</Link>
				</Button>
			</header>
			<CreateSupplier />
		</PageShell>
	);
}
