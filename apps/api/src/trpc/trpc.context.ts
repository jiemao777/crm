import { auth } from "@crm/auth";
import { Injectable } from "@nestjs/common";
import { fromNodeHeaders } from "better-auth/node";
import type { ContextOptions, TRPCContext } from "nestjs-trpc";
import type { BaseTrpcContext } from "./context.types";

export function readTrpcSession(req: BaseTrpcContext["req"]) {
	return req
		? auth.api.getSession({
				headers: fromNodeHeaders(req.headers),
				query: { disableCookieCache: true },
			})
		: Promise.resolve(null);
}

@Injectable()
export class TrpcContext implements TRPCContext {
	async create(opts: ContextOptions): Promise<BaseTrpcContext> {
		const req = "req" in opts ? opts.req : undefined;
		const session = await readTrpcSession(req).catch(() => null);
		let verifiedSession: Promise<BaseTrpcContext["session"]> | undefined;
		return {
			req,
			session,
			authentication: {
				readSession: () => (verifiedSession ??= readTrpcSession(req)),
			},
		};
	}
}
