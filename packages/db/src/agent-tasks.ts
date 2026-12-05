import type { Db } from "./client";
import type { Prisma } from "./generated/prisma/client";

export async function withTaskKindLock<T>(
	database: Db,
	kind: string,
	write: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
	return database.$transaction(async (tx) => {
		await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`agent-task:${kind}`}))`;
		return write(tx);
	});
}

export const TASK_KINDS = [
	"brand",
	"portrait",
	"mail-intake",
	"meeting-prep",
	"identify",
	"profile",
	"recheck",
	"company-profile",
	"workspace-profile",
	"inquiry-intelligence",
] as const;

export type TaskKind = (typeof TASK_KINDS)[number];

export const DIRECT_KINDS = ["brand", "portrait"] as const;

export type DirectKind = (typeof DIRECT_KINDS)[number];

export function isDirectKind(kind: string): kind is DirectKind {
	return (DIRECT_KINDS as readonly string[]).includes(kind);
}

export const PRIORITY = {
	brand: 900,
	portrait: 800,
	workspace: 500,
	requested: 300,
	inquiry: 275,
	mail: 250,
	meeting: 200,
	identify: 100,
	sweep: 50,
	companyProfile: 40,
	recheck: 0,
} as const;
