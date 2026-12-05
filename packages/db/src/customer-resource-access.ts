import type { Prisma } from "./generated/prisma/client";
import { WORKSPACE_ID } from "./workspace";

export function sharedCustomerResource(
	userId: string,
	kind: "ORDERS" | "MAIL" | "CALENDAR",
): Prisma.CompanyWhereInput {
	return {
		poolState: "PRIVATE",
		resourceShares: {
			some: {
				kind,
				recipientId: userId,
				recipient: {
					disabledAt: null,
					members: { some: { organizationId: WORKSPACE_ID } },
				},
			},
		},
	};
}
