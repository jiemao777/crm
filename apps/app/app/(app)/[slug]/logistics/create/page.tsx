import { PageTransition } from "@/components/page-transition";
import { requireSession } from "@/lib/session";
import { CreateLogistics } from "./logistics-create-form";

export const metadata = { title: "新建物流公司" };

export default async function CreateLogisticsPage() {
	await requireSession();
	return (
		<PageTransition>
			<main className="flex min-h-0 min-w-0 flex-1 flex-col bg-muted/40">
				<CreateLogistics />
			</main>
		</PageTransition>
	);
}
