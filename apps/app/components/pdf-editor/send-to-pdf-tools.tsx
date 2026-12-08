"use client";

import type { PdfToolSendKind } from "@crm/db/pdf-tools-contracts";
import { Button } from "@crm/ui/components/button";
import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { phaseFourClient } from "./phase-four-client";
import { useTRPCClient } from "@/lib/trpc/client";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { failureMessage, usePdfCapabilities } from "./pdf-tool-client";

export function SendToPdfTools(source: {
	kind: PdfToolSendKind;
	documentId: string;
}) {
	const capabilities = usePdfCapabilities();
	const api = phaseFourClient(useTRPCClient());
	const cache = useCrmCache();
	const send = useMutation({ mutationFn: api.send, onSuccess: cache.pdfFiles });
	const url = useWorkspaceUrl();
	const { t, language } = useLanguage();
	if (!capabilities.data?.enabled) return null;
	if (send.isSuccess)
		return (
			<>
				<span role="status">{t("pdfTools.sent")}</span>
				<Button asChild size="sm" variant="link">
					<Link aria-label={t("pdfTools.visit")} href={url("/pdf-tools")}>
						{t("pdfTools.visit")}
					</Link>
				</Button>
			</>
		);
	return (
		<>
			<Button
				size="sm"
				variant="outline"
				aria-label={t("pdfTools.send")}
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
