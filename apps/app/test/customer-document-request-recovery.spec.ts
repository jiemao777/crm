import { expect, test } from "bun:test";
import {
	customerDocumentRequestToken,
	recoverCustomerDocumentRequest,
} from "../lib/customer-document-request-recovery";

test("request recovery preserves unknown outcomes and validates stop and committed replies", async () => {
	const previous = globalThis.fetch;
	const requestId = crypto.randomUUID();
	const pending = customerDocumentRequestToken(requestId);
	let body: unknown = { status: "UNCONFIRMED", receipt: null };
	let status = 200;
	let permissionChanged = 0;
	let method: string | undefined;
	let url = "";
	globalThis.fetch = (async (
		target: string | URL | Request,
		options?: RequestInit,
	) => {
		url = String(target);
		method = options?.method;
		return Response.json(body, { status });
	}) as typeof fetch;
	const input = {
		companyId: "owned company",
		folderId: "owned folder",
		publicPool: false,
		pending,
		stop: false,
		zh: true,
		onPermissionChanged: async () => {
			permissionChanged++;
		},
	};
	try {
		await expect(recoverCustomerDocumentRequest(input)).rejects.toThrow(
			"尚未确认",
		);
		expect(method).toBe("GET");
		expect(url).toContain(
			`owned%20company/upload-receipt/${requestId}?folderId=owned+folder`,
		);
		body = { status: "STOPPED", receipt: null };
		expect(
			await recoverCustomerDocumentRequest({ ...input, stop: true }),
		).toBeUndefined();
		expect(method).toBe("POST");
		expect(url).toContain(`${requestId}/stop?`);
		body = {
			status: "COMMITTED",
			receipt: {
				kind: "FILE",
				documents: [{ id: "owned", name: "file.txt", version: 1 }],
			},
		};
		expect(await recoverCustomerDocumentRequest(input)).toEqual([
			{ id: "owned", name: "file.txt" },
		]);
		body = {
			status: "COMMITTED",
			receipt: {
				kind: "FILE",
				documents: [{ id: "", name: "file.txt", version: 1 }],
			},
		};
		await expect(recoverCustomerDocumentRequest(input)).rejects.toThrow(
			"不完整",
		);
		body = { status: "STOPPED", receipt: { id: "unexpected" } };
		await expect(recoverCustomerDocumentRequest(input)).rejects.toThrow(
			"未确认",
		);
		status = 403;
		await expect(recoverCustomerDocumentRequest(input)).rejects.toThrow(
			"权限已变化",
		);
		expect(permissionChanged).toBe(1);
	} finally {
		globalThis.fetch = previous;
	}
});
