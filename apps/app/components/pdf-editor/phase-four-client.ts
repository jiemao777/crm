import type {
	PdfEditDocument,
	PdfFormFieldType,
	pdfToolSignatureCreateInput,
	pdfToolSendInput,
} from "@crm/db/pdf-tools-contracts";
import type { z } from "zod";
import type { useTRPCClient } from "@/lib/trpc/client";
import type { Box } from "./geometry";

export type FormValues = NonNullable<PdfEditDocument["formValues"]>;
export type FormField = {
	name: string;
	type: PdfFormFieldType;
	value: FormValues[string] | null;
	options?: string[];
	readOnly: boolean;
	required: boolean;
	multiline?: boolean;
	maxLength?: number;
	widgets: (Box & { page: number })[];
};
export type FormFields = {
	supported: boolean;
	reason?: "xfa" | "none";
	fields: FormField[];
};
export type PageImage = Box & {
	imageId: string;
	coversPage: boolean;
	deletable: boolean;
	reason?: "shared" | "inline" | "nested";
};
export type PageImages = { pages: { page: number; images: PageImage[] }[] };
export type SavedSignature = {
	id: string;
	name: string;
	width: number;
	height: number;
	createdAt: string;
};
type Client = ReturnType<typeof useTRPCClient>;
type FileQuery<T> = { query(input: { fileId: string }): Promise<T> };
type SignatureClient = {
	list: { query(): Promise<SavedSignature[]> };
	create: {
		mutate(
			input: z.input<typeof pdfToolSignatureCreateInput>,
		): Promise<unknown>;
	};
	delete: { mutate(input: { signatureId: string }): Promise<unknown> };
};
type NewProcedures = {
	pageImages: FileQuery<PageImages>;
	formFields: FileQuery<FormFields>;
	signatures: SignatureClient;
};
export function phaseFourClient(client: Client) {
	const api = client.pdfTools as unknown as NewProcedures;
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
			client.pdfTools.sendToToolbox.mutate(input),
	};
}
export function phaseFourCapabilities(value: object) {
	return {
		removeImage: "removeImage" in value && value.removeImage === true,
		forms: "forms" in value && value.forms === true,
		signatures: "signatures" in value && value.signatures === true,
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
