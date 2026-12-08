"use client";

import type { PdfToolAttachmentKind } from "@crm/db/pdf-tools-contracts";
import { Button } from "@crm/ui/components/button";
import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { failureMessage, usePdfCapabilities } from "./pdf-tool-client";

export function SendToPdfTools(source: {
	kind: PdfToolAttachmentKind;
	documentId: string;
}) {
	const capabilities = usePdfCapabilities();
	const api = useTRPC();
	const cache = useCrmCache();
	const send = useMutation(
		api.pdfTools.sendToToolbox.mutationOptions({ onSuccess: cache.pdfFiles }),
	);
	const url = useWorkspaceUrl();
	const { t, language } = useLanguage();
	if (!capabilities.data?.enabled) return null;
	if (send.isSuccess)
		return (
			<>
				<span role="status">{t("pdfTools.sent")}</span>
				<Button asChild size="sm" variant="link">
					<Link href={url("/pdf-tools")}>{t("pdfTools.visit")}</Link>
				</Button>
			</>
		);
	return (
		<>
			<Button
				size="sm"
				variant="outline"
				disabled={send.isPending}
				onClick={() => send.mutate(source)}
			>
				{t("pdfTools.send")}
			</Button>
			{send.error && (
				<span role="alert">{failureMessage(send.error, language)}</span>
			)}
		</>
	);
}
