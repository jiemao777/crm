import { SampleDetail } from "@/components/crm/samples/sample-detail";
import {
	PageShell,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { requireSession } from "@/lib/session";

export default async function SamplePage({
	params,
	searchParams,
}: {
	params: Promise<{ sampleId: string }>;
	searchParams: Promise<{ revision?: string }>;
}) {
	await requireSession();
	const [{ sampleId }, { revision }] = await Promise.all([
		params,
		searchParams,
	]);
	return (
		<PageShell surface="canvas">
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>样品详情</PageShellTitle>
				</PageShellHeading>
			</PageShellHeader>
			<PageShellContent>
				<SampleDetail sampleId={sampleId} initialRevision={revision} />
			</PageShellContent>
		</PageShell>
	);
}
