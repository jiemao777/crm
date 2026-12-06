import { auth } from "@crm/auth";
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
import { fromNodeHeaders } from "better-auth/node";
import type { Request, Response } from "express";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { authorizeProduct } from "./product-access";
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

	private async workspaceUser(request: Request) {
		const session = await auth.api.getSession({
			headers: fromNodeHeaders(request.headers),
			query: { disableCookieCache: true },
		});
		if (!session?.user.id) throw new UnauthorizedException();
		await requireWorkspaceRole(this.db, session.user.id);
		return session.user.id;
	}

	@Post()
	@Header("Cache-Control", "private, no-store")
	async upload(@Req() request: Request) {
		const userId = await this.workspaceUser(request);
		await authorizeProduct(this.db, userId, ["create", "update"]);
		const root = productImageStorageRoot();
		if (!root) throw new ServiceUnavailableException("产品图片存储尚未配置");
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
	@Header("Cache-Control", "private, no-store")
	async read(
		@Param("key") key: string,
		@Query("variant") variant: string | undefined,
		@Req() request: Request,
		@Res() response: Response,
	) {
		const userId = await this.workspaceUser(request);
		await authorizeProduct(this.db, userId, "read");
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
