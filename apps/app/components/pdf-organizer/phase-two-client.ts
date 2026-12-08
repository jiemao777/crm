import type {
	PdfToolPagePlanInput,
	PdfToolSplitInput,
	pdfToolSaveEditsInput,
} from "@crm/db/pdf-tools-contracts";
import type { z } from "zod";
import type { useTRPCClient } from "@/lib/trpc/client";

type PdfClient = ReturnType<typeof useTRPCClient>["pdfTools"];
type SavedFile = Awaited<ReturnType<PdfClient["saveEdits"]["mutate"]>>;
type Mutation<Input, Output> = { mutate(input: Input): Promise<Output> };

export function pageOperations(
	client: PdfClient,
	confirmSignatureLoss: () => boolean,
) {
	const api = client as PdfClient & {
		organize: Mutation<PdfToolPagePlanInput, SavedFile>;
		split: Mutation<PdfToolSplitInput, { files: SavedFile[] }>;
	};
	async function save(mutate: (acknowledged: boolean) => Promise<SavedFile>) {
		try {
			return await mutate(false);
		} catch (cause) {
			if (!(cause instanceof Error) || cause.message !== "PDF_SIGNED")
				throw cause;
			if (!confirmSignatureLoss())
				throw new DOMException("Cancelled", "AbortError");
			return mutate(true);
		}
	}
	return {
		organize: (input: PdfToolPagePlanInput) =>
			save((acknowledgeSignatureLoss) =>
				api.organize.mutate({ ...input, acknowledgeSignatureLoss }),
			),
		split: (input: PdfToolSplitInput) => api.split.mutate(input),
		saveEdits: (input: z.input<typeof pdfToolSaveEditsInput>) =>
			save((acknowledgeSignatureLoss) =>
				client.saveEdits.mutate({ ...input, acknowledgeSignatureLoss }),
			),
	};
}

export function pageCapabilities(data: object) {
	return {
		redaction: "redaction" in data && data.redaction === true,
		organize: "organize" in data && data.organize === true,
	};
}
