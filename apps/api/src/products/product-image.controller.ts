import type { auth } from "@crm/auth";
import type { Db } from "@crm/db";
import {
	BadRequestException,
	Controller,
	Get,
	Header,
	NotFoundException,
	Param,
	Post,
	Query,
	Req,
	Res,
	ServiceUnavailableException,
	UnauthorizedException,
} from "@nestjs/common";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import type { Request, Response } from "express";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	type ProductImageVariant,
	productImageByteKey,
	productImageStorageRoot,
	readProductImage,
	writeProductImage,
} from "./product-image-storage";
import { receiveProductImageUpload } from "./product-image-upload";

const maxFullBytes = 12 * 1024 * 1024;
const maxThumbBytes = 512 * 1024;

@Controller("api/product-images")
export class ProductImageController {
	constructor(@InjectDatabase() private readonly db: Db) {}

	@Post()
	@Header("Cache-Control", "private, no-store")
	async upload(
		@Req() request: Request,
		@Session() session: UserSession<typeof auth> | null,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		const root = productImageStorageRoot();
		if (!root) throw new ServiceUnavailableException("产品图片存储尚未配置");
		await requireWorkspaceRole(this.db, session.user.id);
		let received: Awaited<ReturnType<typeof receiveProductImageUpload>>;
		try {
			received = await receiveProductImageUpload(request, request.headers, {
				maxFullBytes,
				maxThumbBytes,
			});
		} catch {
			throw new BadRequestException("图片格式无效或超过 12 MiB");
		}
		const key = productImageByteKey(received.full);
		await writeProductImage(root, key, "full", received.full);
		await writeProductImage(
			root,
			key,
			"thumb",
			received.thumb ?? received.full,
		);
		return { id: key, src: `/api/product-images/${key}` };
	}

	@Get(":key")
	@Header("Cache-Control", "private, max-age=31536000, immutable")
	async read(
		@Param("key") key: string,
		@Query("variant") variant: string | undefined,
		@Session() session: UserSession<typeof auth> | null,
		@Res() response: Response,
	) {
		if (!session?.user?.id) throw new UnauthorizedException();
		const root = productImageStorageRoot();
		if (!root) throw new ServiceUnavailableException("产品图片存储尚未配置");
		const selected: ProductImageVariant =
			variant === "thumb" ? "thumb" : "full";
		let bytes: Buffer;
		try {
			bytes = await readProductImage(root, key, selected);
		} catch {
			throw new NotFoundException("产品图片不存在");
		}
		response.setHeader("Content-Type", "image/jpeg");
		response.setHeader("Content-Length", String(bytes.byteLength));
		response.end(bytes);
	}
}
