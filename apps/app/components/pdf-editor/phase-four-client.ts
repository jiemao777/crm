import type {
	PdfEditDocument,
	pdfToolSignatureCreateInput,
	pdfToolSendInput,
} from "@crm/db/pdf-tools-contracts";
import type { z } from "zod";
import type { useTRPCClient } from "@/lib/trpc/client";

export type FormValues = NonNullable<PdfEditDocument["formValues"]>;
type Client = ReturnType<typeof useTRPCClient>;
type Api = Client["pdfTools"];
export type FormFields = Awaited<ReturnType<Api["formFields"]["query"]>>;
export type FormField = FormFields["fields"][number];
export type PageImages = Awaited<ReturnType<Api["pageImages"]["query"]>>;
export type PageImage = PageImages["pages"][number]["images"][number];
export type SavedSignature = Awaited<
	ReturnType<Api["signatures"]["list"]["query"]>
>[number];
export function phaseFourClient(client: Client) {
	const api = client.pdfTools;
	return {
		pageImages: (fileId: string) => api.pageImages.query({ fileId }),
		formFields: (fileId: string) => api.formFields.query({ fileId }),
		signatures: {
			list: () => api.signatures.list.query(),
			create: (input: z.input<typeof pdfToolSignatureCreateInput>) =>
				api.signatures.create.mutate(input),
			remove: (signatureId: string) =>
				api.signatures.delete.mutate({ signatureId }),
		},
		send: (input: z.input<typeof pdfToolSendInput>) =>
			api.sendToToolbox.mutate(input),
	};
}
export function signatureUrl(id: string) {
	return "/api/pdf-tools/signatures/" + encodeURIComponent(id);
}
export async function readSignature(signature: SavedSignature) {
	const response = await fetch(signatureUrl(signature.id));
	if (!response.ok) throw new Error("IMAGE_INVALID");
	const blob = await response.blob();
	const dataUrl = await new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});
	return { dataUrl, width: signature.width, height: signature.height };
}
export type SignatureLibrary = ReturnType<typeof phaseFourClient>["signatures"];
