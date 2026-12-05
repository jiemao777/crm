import { requireSession } from "@/lib/session";
import { SubordinateMailWorkspace } from "./subordinate-mail-workspace";

export default async function SubordinateMailPage() {
	await requireSession();
	return (
		<main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
			<SubordinateMailWorkspace />
		</main>
	);
}
