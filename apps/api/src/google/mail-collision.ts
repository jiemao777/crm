import { type Db, Prisma } from "@crm/db";
import {
	readCustomerDuplicatePolicy,
	readCustomerDuplicateScope,
} from "@crm/db/customer-duplicate-check";
import { activeCustomerScope } from "@crm/db/customer-lifecycle-scopes";
import { z } from "zod";
import { AccessService } from "../access/access.service";

export const mailCollisionInput = z.object({
	emails: z.array(z.string().trim().toLowerCase().email()).max(200),
});

export async function mailCollisions(
	db: Db,
	userId: string,
	raw: z.input<typeof mailCollisionInput>,
) {
	const { emails } = mailCollisionInput.parse(raw);
	const access = new AccessService(db);
	await access.assert(userId, "mail", "read");
	const context = await access.requestContext(
		userId,
		"google.mailCollisions",
		false,
	);
	return db.$transaction(async (tx) => {
		const [policy, scope] = await Promise.all([
			readCustomerDuplicatePolicy(tx, "CUSTOMER"),
			readCustomerDuplicateScope(tx),
		]);
		if (policy.rules.email === "IGNORE" || !emails.length)
			return {
				matches: [],
				mode: policy.emailMode,
				scope: scope.activeDuplicateScope,
			};
		const memberships =
			scope.activeDuplicateScope === "POOL_GROUP"
				? await tx.customerPoolGroupMember.findMany({
						where: { userId },
						select: { groupId: true },
					})
				: [];
		const contactScope = context
			? (context.readScopes?.Contact ??
				context.scopes.Contact ?? { id: { in: [] } })
			: {};
		const addresses = [...new Set(emails)].map(
			(email): Prisma.StringNullableFilter =>
				policy.emailMode === "SUFFIX"
					? { endsWith: `@${email.split("@")[1]}`, mode: "insensitive" }
					: { equals: email, mode: "insensitive" },
		);
		const companies = await tx.company.findMany({
			where: {
				AND: [
					context
						? (context.readScopes?.Company ??
							context.scopes.Company ?? { id: { in: [] } })
						: {},
					activeCustomerScope(),
					{ customerType: { not: "LEAD" } },
					...(scope.activeDuplicateScope === "POOL_GROUP"
						? [{ poolGroupId: { in: memberships.map((row) => row.groupId) } }]
						: []),
					{
						OR: addresses.flatMap((email) => [
							{ email },
							{ contacts: { some: { AND: [contactScope, { email }] } } },
						]),
					},
				],
			},
			select: {
				id: true,
				name: true,
				owner: { select: { id: true, name: true, disabledAt: true } },
				followingMembers: {
					select: {
						user: { select: { id: true, name: true, disabledAt: true } },
					},
				},
			},
			orderBy: { id: "asc" },
			take: 100,
		});
		return {
			mode: policy.emailMode,
			scope: scope.activeDuplicateScope,
			matches: companies.flatMap((company) => {
				const followers = [
					...new Map(
						[
							...(company.owner ? [company.owner] : []),
							...company.followingMembers.map((entry) => entry.user),
						]
							.filter((user) => user.id !== userId && !user.disabledAt)
							.map((user) => [user.id, { id: user.id, name: user.name }]),
					).values(),
				];
				return followers.length
					? [{ companyId: company.id, companyName: company.name, followers }]
					: [];
			}),
		};
	});
}
