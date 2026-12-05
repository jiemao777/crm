import { requireSession } from "@/lib/session";
import { ComposeWindow, ContactComposeWindow } from "./compose-window";

export default async function ComposePage({
	searchParams,
}: {
	searchParams: Promise<{ draftId?: string; contactId?: string }>;
}) {
	await requireSession();
	const { draftId, contactId } = await searchParams;
	if (!draftId && typeof contactId === "string" && contactId)
		return <ContactComposeWindow key={contactId} contactId={contactId} />;
	return <ComposeWindow draftId={draftId ?? ""} />;
}
