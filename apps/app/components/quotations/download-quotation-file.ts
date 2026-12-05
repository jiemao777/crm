async function templatePdfBlob(response: Response) {
	const result = await response.json().catch(() => null);
	if (typeof result?.data !== "string")
		throw new Error("未收到报价 PDF，请重新下载");
	let decoded: string;
	try {
		decoded = atob(result.data);
	} catch {
		throw new Error("报价 PDF 数据不完整，请重新下载");
	}
	if (!decoded.startsWith("%PDF-"))
		throw new Error("报价 PDF 数据不完整，请重新下载");
	return new Blob(
		[Uint8Array.from(decoded, (character) => character.charCodeAt(0))],
		{ type: "application/pdf" },
	);
}

export async function downloadQuotationFile(
	id: string,
	format: "source" | "template" | "xlsx" | "pdf",
	filename: string,
	templateId?: string,
) {
	const params = new URLSearchParams({ format });
	if (templateId) params.set("templateId", templateId);
	const encodedPdf = Boolean(templateId) && format === "pdf";
	if (encodedPdf) params.set("transport", "base64");
	const path = format === "source" ? "source-document" : `export?${params}`;
	const res = await fetch(`/api/quotations/${encodeURIComponent(id)}/${path}`);
	if (!res.ok) {
		const data = await res.json().catch(() => null);
		throw new Error(data?.message ?? "报价文件下载失败");
	}
	const blob = encodedPdf ? await templatePdfBlob(res) : await res.blob();
	if (!blob.size) throw new Error("下载的报价文件为空，请重新下载");
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	link.hidden = true;
	document.body.append(link);
	link.click();
	setTimeout(() => {
		link.remove();
		URL.revokeObjectURL(url);
	}, 60_000);
}
