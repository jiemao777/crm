import type { auth } from "@crm/auth";
import {
	PDF_OFFICE_MAX_BYTES,
	pdfConvertJobIdInput,
} from "@crm/db/pdf-tools-phase3-contracts";
import {
	Controller,
	Get,
	Param,
	Post,
	Req,
	Res,
	UnauthorizedException,
} from "@nestjs/common";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import type { Request, Response } from "express";
import {
	deleteCustomerDocumentStorage,
	readCustomerDocument,
} from "../companies/customer-document-storage";
import { receiveCustomerDocumentUpload } from "../companies/customer-document-upload";
import { setMailFileHeaders } from "../mail/send-mail-file";
import { requirePdfStorage } from "./pdf-tool-storage";
import { PdfToolsPhase3Service } from "./pdf-tools-phase3.service";
import { PdfConvertFailure, pdfPhase3ExternalFailure } from "./phase3-jobs";

function uploadFailure(error: unknown): never {
	const message = error instanceof Error ? error.message : "";
	if (/exceeds/i.test(message)) throw new PdfConvertFailure("OFFICE_TOO_LARGE");
	if (
		/^(Upload |Invalid document filename|Unexpected end of form|Multipart:|Missing Content-Type|Unsupported content type)/.test(
			message,
		)
	)
		throw new PdfConvertFailure("OFFICE_UNSUPPORTED_TYPE");
	throw pdfPhase3ExternalFailure(error, "CONVERT_FAILED");
}

@Controller("api/pdf-tools/convert")
export class PdfToolsPhase3Controller {
	constructor(private readonly service: PdfToolsPhase3Service) {}

	@Post("office")
	async office(
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		if (!session?.user.id) throw new UnauthorizedException();
		const root = requirePdfStorage();
		const stored = await receiveCustomerDocumentUpload(
			request,
			request.headers,
			root,
			PDF_OFFICE_MAX_BYTES + 1,
		).catch((error) => uploadFailure(error));
		try {
			if (stored.byteSize > PDF_OFFICE_MAX_BYTES)
				throw new PdfConvertFailure("OFFICE_TOO_LARGE");
			const bytes = await readCustomerDocument(
				root,
				stored.storageKey,
				PDF_OFFICE_MAX_BYTES,
			).catch((error) => {
				throw pdfPhase3ExternalFailure(error, "CONVERT_FAILED");
			});
			return await this.service.startOfficeToPdf(session.user.id, {
				name: stored.name,
				contentType: stored.contentType,
				bytes,
			});
		} finally {
			await deleteCustomerDocumentStorage(root, stored.storageKey).catch(
				() => {},
			);
		}
	}

	@Get("artifacts/:jobId")
	async artifact(
		@Param("jobId") jobId: string,
		@Session() session: UserSession<typeof auth> | null,
		@Res() response: Response,
	) {
		if (!session?.user.id) throw new UnauthorizedException();
		const parsed = pdfConvertJobIdInput.safeParse({ jobId });
		if (!parsed.success) throw new PdfConvertFailure("CONVERT_JOB_NOT_FOUND");
		const { bytes, name, contentType } = await this.service
			.artifact(session.user.id, parsed.data.jobId)
			.catch((error) => {
				throw pdfPhase3ExternalFailure(error, "ARTIFACT_NOT_FOUND");
			});
		setMailFileHeaders(
			{ filename: name, mimeType: contentType, size: bytes.length },
			response,
			false,
		);
		response.setHeader("Cache-Control", "private, no-store");
		response.send(Buffer.from(bytes));
	}
}
