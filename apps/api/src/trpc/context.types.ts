import type { Session, SessionUser } from "@crm/auth";
import type { Request } from "express";
import type { RequestAuthorization } from "../access/access.service";

export type BaseTrpcContext = {
	req?: Request;
	session: Session | null;
	authentication?: {
		readSession: () => Promise<Session | null>;
		authorization?: RequestAuthorization;
	};
};

export type AuthedTrpcContext = BaseTrpcContext & {
	user: SessionUser;
};
