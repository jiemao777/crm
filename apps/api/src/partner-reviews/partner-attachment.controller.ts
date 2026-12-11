import { randomUUID } from "node:crypto";
import { auth } from "@crm/auth";
import type { Db, Prisma } from "@crm/db";
import { partnerDocumentOptions } from "@crm/db/partner-field-options";
import { grantScopes } from "@crm/db/access-policy";
import {
	BadRequestException,
	Controller,
	ForbiddenException,
	Get,
	NotFoundException,
	Param,
	Post,
	Query,
	Req,
	Res,
	UnauthorizedException,
} from "@nestjs/common";
import { fromNodeHeaders } from "better-auth/node";
import type { Request, Response } from "express";
import { AccessService } from "../access/access.service";
import { InjectDatabase } from "../database/database.constants";
import {
	customerDocumentStorageRoot,
	readVerifiedCustomerDocument,
	readCustomerDocument,
} from "../companies/customer-document-storage";
import { receiveCustomerDocumentUpload } from "../companies/customer-document-upload";
import { setMailFileHeaders } from "../mail/send-mail-file";
import {
	cleanupExpiredPartnerAttachments,
	partnerFileLimit,
} from "./partner-attachment";
import { partnerFileType } from "./partner-file-type";
import { partnerPolicy } from "./partner-policy";
import { canReviewPartner, type PartnerKind } from "./partner-review";

async function actor(req: Request) {
	const session = await auth.api.getSession({
		headers: fromNodeHeaders(req.headers),
		query: { disableCookieCache: true },
	});
	if (!session) throw new UnauthorizedException();
	return session.user.id;
}
async function requireUpload(
	tx: Prisma.TransactionClient,
	user: string,
	kind: PartnerKind,
) {
	const { grants } = await AccessService.effective(tx, user);
	if (
		!grantScopes(grants, kind, "read").includes("all") ||
		!grantScopes(grants, kind, "create").includes("all")
	)
		throw new ForbiddenException("没有新建档案权限");
}
@Controller("api/partner-attachments")
export class PartnerAttachmentController {
	constructor(@InjectDatabase() private readonly db: Db) {}
	@Post(":kind")
	async upload(
		@Param("kind") kind: string,
		@Query("type") type: string,
		@Req() req: Request,
	) {
		const root = customerDocumentStorageRoot();
		if (!root) throw new NotFoundException();
		if (
			req.headers["x-partner-upload"] !== "1" ||
			(kind !== "supplier" && kind !== "logistics") ||
			!partnerDocumentOptions.some((option) => option.value === type)
		)
			throw new BadRequestException("附件类型无效");
		const user = await actor(req);
		const id = randomUUID();
		await this.db.$transaction(async (tx) => {
			await requireUpload(tx, user, kind);
			await tx.partnerAttachment.create({
				data: {
					id,
					storageKey: id,
					kind,
					ownerId: user,
					name: "",
					documentType: type,
					mimeType: "",
					sha256: "",
					byteSize: 0,
					expiresAt: new Date(Date.now() + 86400000),
				},
			});
		});
		try {
			await cleanupExpiredPartnerAttachments(this.db);
			const file = await receiveCustomerDocumentUpload(
				req,
				req.headers,
				root,
				partnerFileLimit,
				undefined,
				id,
			);
			const mimeType = await partnerFileType(
				file.name,
				await readCustomerDocument(root, id, partnerFileLimit),
			);
			await this.db.$transaction(async (tx) => {
				await requireUpload(tx, user, kind);
				await tx.partnerAttachment.update({
					where: { id },
					data: {
						name: file.name,
						mimeType,
						byteSize: file.byteSize,
						sha256: file.sha256,
					},
				});
			});
			return { id };
		} catch (error) {
			await this.db.partnerAttachment.updateMany({
				where: { id },
				data: { expiresAt: new Date() },
			});
			await cleanupExpiredPartnerAttachments(this.db);
			if (
				error instanceof ForbiddenException ||
				error instanceof BadRequestException
			)
				throw error;
			throw new BadRequestException(
				"附件上传失败，请检查文件及 20 MB 大小限制",
			);
		}
	}
	private async readable(user: string, id: string) {
		const file = await this.db.partnerAttachment.findUnique({
			where: { id },
			include: {
				review: { select: { status: true, applicantId: true } },
				logisticsCompany: { select: { deletedAt: true } },
			},
		});
		if (!file || (file.kind !== "supplier" && file.kind !== "logistics"))
			throw new NotFoundException();
		const { grants } = await AccessService.effective(this.db, user);
		if (
			file.logisticsCompany &&
			!file.logisticsCompany.deletedAt &&
			grantScopes(grants, "logistics", "read").includes("all")
		)
			return file;
		if (file.review?.status === "pending") {
			const policy = await partnerPolicy(this.db);
			if (
				file.review.applicantId === user ||
				(policy &&
					canReviewPartner(grants, file.kind, policy.reviewerId === user))
			)
				return file;
		}
		throw new ForbiddenException("没有下载此附件的权限");
	}
	@Get(":id")
	async download(
		@Param("id") id: string,
		@Req() req: Request,
		@Res() res: Response,
	) {
		const root = customerDocumentStorageRoot();
		if (!root) throw new NotFoundException();
		const user = await actor(req),
			file = await this.readable(user, id);
		const bytes = await readVerifiedCustomerDocument(
			root,
			file.storageKey,
			file,
			partnerFileLimit,
		);
		await this.readable(user, id);
		setMailFileHeaders(
			{ filename: file.name, mimeType: file.mimeType, size: bytes.length },
			res,
			false,
		);
		res.send(bytes);
	}
}
