import { db } from "@crm/db";
import { grantScopes, parseGrants } from "@crm/db/access-policy";
import { activeAccessMember } from "@crm/db/access-runtime";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { isAutomated } from "./approval";

type MailSession = {
	auth: {
		current?: {
			authenticator?: string;
			principalId?: string;
			principalType?: string;
			attributes?: Record<string, unknown>;
		} | null;
	};
};

export async function mailTaskReader(
	session: MailSession,
): Promise<string | null> {
	const auth = session.auth.current;
	if (!isAutomated(session) || auth?.attributes?.taskKind !== "mail-intake")
		return null;
	const userId = auth.attributes.userId;
	if (typeof userId !== "string" || !userId) return null;
	if (!(await activeAccessMember(db, userId))) return null;
	const policy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
	});
	if (policy?.enabled) {
		const membership = await db.member.findUnique({
			where: {
				organizationId_userId: { organizationId: WORKSPACE_ID, userId },
			},
		});
		if (membership?.role !== "owner" && membership?.role !== "admin") {
			const assignment = await db.accessMember.findUnique({
				where: { userId },
			});
			const roles = await db.accessRole.findMany({
				where: { id: { in: assignment?.roleIds ?? [] } },
			});
			if (
				!grantScopes(
					roles.flatMap((role) => parseGrants(role.grants)),
					"mail",
					"read",
				).length
			)
				return null;
		}
	}
	const member = await db.member.findUnique({
		where: { organizationId_userId: { organizationId: WORKSPACE_ID, userId } },
		select: { userId: true },
	});
	return member?.userId ?? null;
}

export async function mailReader(session: MailSession): Promise<string | null> {
	const auth = session.auth.current;
	if (auth?.principalType !== "user" || isAutomated(session)) return null;
	const userId = auth.principalId;
	if (!userId) return null;
	if (!(await activeAccessMember(db, userId))) return null;
	const policy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
	});
	if (policy?.enabled) {
		const membership = await db.member.findUnique({
			where: {
				organizationId_userId: { organizationId: WORKSPACE_ID, userId },
			},
		});
		if (membership?.role !== "owner" && membership?.role !== "admin") {
			const assignment = await db.accessMember.findUnique({
				where: { userId },
			});
			const roles = await db.accessRole.findMany({
				where: { id: { in: assignment?.roleIds ?? [] } },
			});
			if (
				!grantScopes(
					roles.flatMap((role) => parseGrants(role.grants)),
					"mail",
					"read",
				).length
			)
				return null;
		}
	}
	const member = await db.member.findUnique({
		where: { organizationId_userId: { organizationId: WORKSPACE_ID, userId } },
		select: { userId: true },
	});
	return member?.userId ?? null;
}
