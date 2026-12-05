import type { Prisma } from "@crm/db";

export function customerTagReadScope(
	userId?: string,
): Prisma.CustomerTagWhereInput {
	return {
		OR: [
			{ scope: "COMPANY", ownerId: null },
			...(userId ? [{ scope: "PRIVATE" as const, ownerId: userId }] : []),
		],
	};
}

export function customerTagOwner(scope: "COMPANY" | "PRIVATE", userId: string) {
	return scope === "PRIVATE" ? userId : null;
}
