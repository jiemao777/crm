import { pipeline } from "node:stream/promises";
import { auth } from "@crm/auth";
import {
	BadRequestException,
	Controller,
	Get,
	Param,
	Req,
	Res,
	ServiceUnavailableException,
	UnauthorizedException,
} from "@nestjs/common";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import { fromNodeHeaders } from "better-auth/node";
import type { Request, Response } from "express";
import { setMailFileHeaders } from "../mail/send-mail-file";
import { CustomerExportArtifactService } from "./customer-export-artifact.service";
import { customerExportJobIdInput } from "./customer-export-jobs.contracts";
import { customerExportStorageRoot } from "./customer-export-storage";

@Controller("api/customer-exports")
export class CustomerExportDownloadController {
	constructor(private readonly artifacts: CustomerExportArtifactService) {}

	@Get(":jobId/download")
	async download(
		@Param("jobId") jobId: string,
		@Session() session: UserSession<typeof auth> | null,
		@Req() request: Request,
		@Res() response: Response,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		const activeSession = await auth.api.getSession({
			headers: fromNodeHeaders(request.headers),
			query: { disableCookieCache: true },
		});
		if (
			!activeSession ||
			activeSession.user.id !== session.user.id ||
			activeSession.session.id !== session.session.id
		)
			throw new UnauthorizedException();
		const parsed = customerExportJobIdInput.safeParse({ jobId });
		if (!parsed.success)
			throw new BadRequestException("需要有效的导出任务标识");
		const root = customerExportStorageRoot();
		if (!root) throw new ServiceUnavailableException("客户导出存储尚未配置");
		const cancellation = new AbortController();
		const disconnected = () => {
			if (!response.writableFinished)
				cancellation.abort(new Error("Export download disconnected"));
		};
		response.once("close", disconnected);
		if (response.destroyed) disconnected();
		try {
			return await this.artifacts.download(
				root,
				session.user.id,
				parsed.data.jobId,
				async (stream, size) => {
					cancellation.signal.throwIfAborted();
					setMailFileHeaders(
						{
							filename: "customers.csv",
							mimeType: "text/csv",
							size,
						},
						response,
						false,
					);
					response.setHeader("Content-Type", "text/csv; charset=utf-8");
					response.setHeader("Cache-Control", "private, no-store");
					await pipeline(stream, response, { signal: cancellation.signal });
				},
				cancellation.signal,
			);
		} finally {
			response.removeListener("close", disconnected);
		}
	}
}
