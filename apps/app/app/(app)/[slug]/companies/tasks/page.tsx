import { PageShell, PageShellContent } from "@/components/page-shell";
import { requireSession } from "@/lib/session";
import { CustomerTaskWorkspace } from "./customer-task-workspace";

export default async function CustomerFollowTasksPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	await requireSession();
	const { slug } = await params;
	return (
		<PageShell>
			<PageShellContent>
				<CustomerTaskWorkspace slug={slug} />
			</PageShellContent>
		</PageShell>
	);
}
