import { SampleBrowser } from "@/components/crm/samples/sample-browser";
import {
	PageShell,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { requireSession } from "@/lib/session";

export default async function SamplesPage() {
	await requireSession();
	return (
		<PageShell surface="canvas">
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>寄样 / 打样</PageShellTitle>
				</PageShellHeading>
			</PageShellHeader>
			<PageShellContent>
				<SampleBrowser />
			</PageShellContent>
		</PageShell>
	);
}
