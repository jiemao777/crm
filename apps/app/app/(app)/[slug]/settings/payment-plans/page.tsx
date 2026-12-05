import { redirect } from "next/navigation";
import { requireSession } from "@/lib/session";
import { workspaceUrl } from "@/lib/workspace-url";

export default async function PaymentPlansPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	await requireSession();
	const { slug } = await params;
	redirect(workspaceUrl(slug, "/settings/orders?tab=payment-plans"));
}
