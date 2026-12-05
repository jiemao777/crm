import { z } from "zod";
import { customerDocumentUploadReceipt } from "./customer-document-upload-receipt";

const confirmed = z.object({
	kind: z.enum(["FILE", "FOLDER"]),
	documents: z
		.array(
			z.object({
				id: z.string(),
				name: z.string(),
				version: z.number(),
				relativePath: z.string().optional(),
			}),
		)
		.min(1)
		.max(200),
});
const response = z.discriminatedUnion("status", [
	z.object({ status: z.literal("COMMITTED"), receipt: confirmed }),
	z.object({ status: z.literal("STOPPED"), receipt: z.null() }),
	z.object({ status: z.literal("UNCONFIRMED"), receipt: z.null() }),
]);

export function customerDocumentRequestToken(requestId: string) {
	return `server:${z.uuidv4().parse(requestId).toLowerCase()}`;
}

export async function recoverCustomerDocumentRequest(input: {
	companyId: string;
	folderId: string | null;
	publicPool: boolean;
	pending: string;
	stop: boolean;
	zh: boolean;
	onPermissionChanged: () => Promise<unknown>;
}) {
	const requestId = z.uuidv4().parse(input.pending.slice("server:".length));
	const query = input.folderId
		? `?${new URLSearchParams({ folderId: input.folderId })}`
		: "";
	const result = await fetch(
		`/api/customer-documents/${input.publicPool ? "public" : "private"}/${encodeURIComponent(input.companyId)}/upload-receipt/${requestId}${input.stop ? "/stop" : ""}${query}`,
		{
			method: input.stop ? "POST" : "GET",
			credentials: "same-origin",
			cache: "no-store",
		},
	);
	if (result.status === 401 || result.status === 403) {
		await input.onPermissionChanged();
		throw Error(
			input.zh
				? "登录或客户编辑权限已变化"
				: "Session or edit permission changed",
		);
	}
	if (!result.ok)
		throw Error(
			input.zh
				? "无法确认上传结果，请重新检查文档"
				: "Could not confirm the upload. Check again.",
		);
	const validation = response.safeParse(await result.json());
	if (!validation.success)
		throw Error(
			input.zh
				? "上传状态未确认，请重新检查"
				: "Upload status is unconfirmed. Check again.",
		);
	const parsed = validation.data;
	if (parsed.status === "UNCONFIRMED")
		throw Error(
			input.zh
				? "尚未确认上传完成，可稍后检查，或停止此请求后重新选择文件。"
				: "Upload is unconfirmed. Check later or stop this request before selecting files again.",
		);
	if (parsed.status === "STOPPED") return undefined;
	const folder = parsed.receipt.kind === "FOLDER";
	const documents = customerDocumentUploadReceipt(
		folder
			? { documents: parsed.receipt.documents }
			: parsed.receipt.documents[0],
		parsed.receipt.documents.map((document) =>
			folder ? (document.relativePath ?? "") : document.name,
		),
		folder,
	);
	if (!documents)
		throw Error(
			input.zh
				? "上传回执不完整，请重新检查"
				: "Upload receipt is incomplete. Check again.",
		);
	return folder ? undefined : documents;
}
