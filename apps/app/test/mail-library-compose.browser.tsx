import { Button } from "@crm/ui/components/button";
import { FieldGroup } from "@crm/ui/components/field";
import { Toaster } from "@crm/ui/components/sonner";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { toast } from "sonner";
import {
	ComposeDialog,
	type ComposeDraft,
} from "../app/(app)/[slug]/mail/compose-dialog";
import { MailLibraryDialog } from "../app/(app)/[slug]/mail/mail-library-dialog";
import { MailSettings } from "../app/(app)/[slug]/settings/mail/mail-settings";
import { QuotationPanel } from "../components/crm/record-sheet/quotation-panel";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";
import type { RouterOutputs } from "../lib/trpc/types";

const root = document.getElementById("root");
const token = root?.dataset.token;
const alpha = root?.dataset.alpha;
const beta = root?.dataset.beta;
const source = root?.dataset.source;
if (!root || !token || !alpha || !beta || !source)
	throw new Error("Missing fixture data");
const language = root.dataset.language === "en" ? "en" : "zh";
const txt = (zh: string, en: string) => (language === "zh" ? zh : en);
let blockedNetwork = 0;
const originalFetch = window.fetch.bind(window);
window.fetch = Object.assign(
	(input: Parameters<typeof fetch>[0], init?: RequestInit) => {
		const url = new URL(
			input instanceof Request ? input.url : String(input),
			window.location.href,
		);
		if (url.origin !== window.location.origin) {
			blockedNetwork++;
			return Promise.reject(new Error("Fixture blocks external network."));
		}
		const headers = new Headers(init?.headers);
		headers.set("x-fixture-token", token);
		return originalFetch(input, { ...init, headers });
	},
	window.fetch,
);

const stamp = "2026-10-08T00:00:00.000Z";
const inquiry: RouterOutputs["deals"]["byId"] = {
	id: "quotation-memory-inquiry",
	name: "Memory stainless fittings inquiry",
	leadSource: null,
	inquiryNo: "MEM-INQ-001",
	stage: "QUOTED",
	stageChangedAt: stamp,
	inquiryReceivedAt: stamp,
	createdAt: stamp,
	amountCents: 24000,
	currency: "USD",
	expectedOrderDate: null,
	requiredDeliveryDate: null,
	productSummary: "Stainless fittings",
	specification: "316 stainless steel",
	quantity: "20",
	unit: "PCS",
	targetPriceCents: null,
	incoterm: "FOB",
	originPort: "Shanghai",
	destinationPort: "Seattle",
	paymentTerms: "30% deposit",
	quoteValidUntil: "2026-12-31T00:00:00.000Z",
	quotedAt: null,
	closedAt: null,
	closedReason: null,
	score: null,
	scoreSummary: null,
	scoredAt: null,
	forecastContext: null,
	forecastContextManual: null,
	forecastUpdatedAt: null,
	company: {
		id: "quotation-memory-company",
		name: "Memory buyer company",
		domain: "buyer.example.test",
		industry: "Manufacturing",
		iconUrl: null,
		iconDarkUrl: null,
		iconTone: null,
		logoUrl: null,
		poolState: "PRIVATE",
	},
	owner: {
		id: "m13-owner",
		name: "M13 Seller",
		email: "m13-owner@example.test",
		image: null,
	},
	emailThreads: [],
	contacts: [
		{
			id: "quotation-memory-buyer",
			firstName: "Alice",
			lastName: "Buyer",
			nickname: null,
			email: "buyer@example.test",
			title: "Purchasing",
			imageUrl: null,
			role: "buyer",
		},
	],
	quotations: [
		{
			id: "quotation-memory-quote",
			quoteNumber: "MEM-Q-001",
			updatedAt: "2026-10-08T00:00:00.000Z",
			version: 2,
			status: "DRAFT",
			currency: "USD",
			incoterm: "FOB",
			originPort: "Shanghai",
			destinationPort: "Seattle",
			paymentTerms: "30% deposit",
			leadTimeDays: 14,
			validUntil: "2026-12-31T00:00:00.000Z",
			customerReference: null,
			quotationDate: null,
			paymentNetDays: null,
			deliveryTerms: null,
			packingRequirements: null,
			grossProfit: null,
			notes: "Memory quotation only",
			subtotalCents: 24000,
			totalCents: 24000,
			sentAt: null,
			createdAt: stamp,
			items: [
				{
					id: "quotation-memory-line",
					productName: "Stainless fitting",
					sku: "MEM-316",
					specification: "316 stainless steel",
					quantity: 20,
					unit: "PCS",
					unitPriceCents: 1200,
					lineTotalCents: 24000,
					unitPrice: "12",
					lineTotal: "240",
					costAmount: null,
					costCurrency: null,
					productId: null,
					notes: null,
				},
			],
		},
	],
};

function asCompose(
	draft: RouterOutputs["google"]["startCompose"]["draft"],
): ComposeDraft {
	return {
		draftId: draft.id,
		senderOwnerId: draft.senderOwnerId,
		senderAccountId: draft.senderAccountId,
		senderAliasId: draft.senderAliasId,
		trackingRequested: draft.trackingRequested,
		readReceiptRequested: draft.readReceiptRequested,
		contentVersion: draft.contentVersion,
		threadId: draft.threadId ?? undefined,
		inReplyTo: draft.inReplyTo ?? undefined,
		references: draft.references ?? undefined,
		to: draft.to,
		cc: draft.cc,
		bcc: draft.bcc,
		subject: draft.subject,
		body: draft.body,
		editorDocument: draft.editorDocument,
		composeMode: draft.composeMode as ComposeDraft["composeMode"],
		originMessageId: draft.originMessageId,
		attachments: draft.attachments,
	};
}

function ComposeFixture() {
	const trpc = useTRPC();
	const [draft, setDraft] = useState<ComposeDraft | null>(null);
	const [library, setLibrary] = useState(false);
	const [failure, setFailure] = useState("");
	const [notices, setNotices] = useState<string[]>([]);
	const starter = useMutation(trpc.google.startCompose.mutationOptions());
	async function start(
		mode: "NEW" | "REPLY" | "FORWARD",
		mailboxAccountId?: string,
		values?: { customerName: string; companyName: string },
	) {
		setFailure("");
		setNotices([]);
		try {
			const result = await starter.mutateAsync({
				mode,
				mailboxAccountId,
				messageId: mode === "NEW" ? undefined : source,
				omitAttachmentIds: [],
				values,
			});
			setDraft(asCompose(result.draft));
			setNotices(result.notices);
			for (const notice of result.notices) toast.warning(notice);
		} catch (error) {
			setFailure(error instanceof Error ? error.message : String(error));
		}
	}
	return (
		<FieldGroup>
			<div>
				<Button variant="outline" onClick={() => setLibrary(true)}>
					{txt("模板与签名库", "Templates and signature")}
				</Button>
				<Button variant="outline" onClick={() => void start("NEW")}>
					{txt("新邮件（默认邮箱）", "New mail (default mailbox)")}
				</Button>
				<Button variant="outline" onClick={() => void start("NEW", alpha)}>
					{txt("新邮件 Alpha", "New mail Alpha")}
				</Button>
				<Button variant="outline" onClick={() => void start("NEW", beta)}>
					{txt("新邮件 Beta", "New mail Beta")}
				</Button>
				<Button
					variant="outline"
					onClick={() =>
						void start("NEW", beta, {
							customerName: "Alice Buyer",
							companyName: "Buyer Fixture Co",
						})
					}
				>
					{txt("新邮件 Beta（带客户信息）", "New mail Beta (with customer)")}
				</Button>
				<Button variant="outline" onClick={() => void start("REPLY")}>
					{txt("回复样本邮件", "Reply to sample")}
				</Button>
				<Button variant="outline" onClick={() => void start("FORWARD")}>
					{txt("转发样本邮件", "Forward sample")}
				</Button>
			</div>
			{failure ? <p role="alert">{failure}</p> : null}
			{notices.map((notice) => (
				<p key={notice}>{notice}</p>
			))}
			<output hidden data-testid="blocked-network">
				{String(blockedNetwork)}
			</output>
			<MailLibraryDialog open={library} onOpenChange={setLibrary} />
			{draft ? (
				<ComposeDialog
					key={draft.draftId}
					initial={draft}
					onOpenChange={(open) => {
						if (!open) setDraft(null);
					}}
					onSent={() => setDraft(null)}
				/>
			) : null}
		</FieldGroup>
	);
}

createRoot(root).render(
	<LanguageProvider initialLanguage={language}>
		<TRPCReactProvider>
			{root.dataset.page === "settings" ? (
				<MailSettings />
			) : root.dataset.page === "quotation" ? (
				<QuotationPanel inquiry={inquiry} />
			) : (
				<ComposeFixture />
			)}
			<Toaster />
		</TRPCReactProvider>
	</LanguageProvider>,
);
