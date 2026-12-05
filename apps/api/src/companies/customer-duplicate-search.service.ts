import { type Db, Prisma } from "@crm/db";
import { activeCustomerScope } from "@crm/db/customer-lifecycle-scopes";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { Injectable } from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { InjectDatabase } from "../database/database.constants";
import { customerDuplicateSearchInput } from "./customer-duplicate-search.contracts";
import { projectDuplicateSearchContacts } from "./customer-duplicate-search-projection";
import { normalizeDomain } from "./domain";

@Injectable()
export class CustomerDuplicateSearchService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	search(userId: string, raw: z.input<typeof customerDuplicateSearchInput>) {
		const input = customerDuplicateSearchInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const access = new AccessService(tx as Db);
				const { company: companyScope, contact: contactScope } =
					await access.duplicateSearchScopes(userId);
				const contains = {
					contains: input.query,
					mode: "insensitive" as const,
				};
				const contact = (
					where: Prisma.ContactWhereInput,
				): Prisma.CompanyWhereInput => ({
					contacts: { some: { AND: [contactScope, where] } },
				});
				const suffix = {
					endsWith: `@${input.query.replace(/^@/, "")}`,
					mode: "insensitive" as const,
				};
				const email = input.query.includes("@")
					? { startsWith: input.query, mode: "insensitive" as const }
					: suffix;
				const websiteDomain = normalizeDomain(input.query);
				const fields: Record<
					z.infer<typeof customerDuplicateSearchInput>["field"],
					Prisma.CompanyWhereInput[]
				> = {
					NAME: [{ name: contains }, { shortName: contains }],
					NUMBER: [{ customerNumber: contains }],
					EMAIL: [{ email }, contact({ email })],
					EMAIL_SUFFIX: [{ email: suffix }, contact({ email: suffix })],
					CONTACT_NAME: [
						contact({
							OR: [
								{ nickname: contains },
								{
									AND: input.query.split(/\s+/).map((term) => ({
										nickname: { contains: term, mode: "insensitive" },
									})),
								},
								{
									nickname: null,
									OR: [
										{ firstName: contains },
										{ lastName: contains },
										{
											AND: input.query.split(/\s+/).map((term) => ({
												OR: [
													{
														firstName: { contains: term, mode: "insensitive" },
													},
													{ lastName: { contains: term, mode: "insensitive" } },
												],
											})),
										},
									],
								},
							],
						}),
					],
					PHONE: [{ phone: contains }, contact({ phone: contains })],
					SOCIAL: [
						{ linkedinUrl: contains },
						{ twitterUrl: contains },
						{ githubUrl: contains },
						contact({
							OR: [
								{ linkedinUrl: contains },
								{ twitterUrl: contains },
								{ facebookUrl: contains },
								{ githubUrl: contains },
							],
						}),
					],
					WEBSITE: websiteDomain
						? [
								{ domain: websiteDomain },
								{
									website: {
										contains: websiteDomain,
										mode: "insensitive" as const,
									},
								},
							]
						: [],
					ALL: [],
				};
				const matches =
					input.field === "ALL"
						? Object.entries(fields)
								.filter(([key]) => key !== "ALL")
								.flatMap(([, values]) => values)
						: fields[input.field];
				const where: Prisma.CompanyWhereInput = {
					AND: [
						companyScope,
						activeCustomerScope(),
						...(input.field === "WEBSITE"
							? []
							: [{ customerType: { not: "LEAD" } }]),
						{ OR: matches },
					],
				};
				const total = await tx.company.count({ where });
				const rows = await tx.company.findMany({
					where,
					orderBy: [{ name: "asc" }, { id: "asc" }],
					skip: input.page * input.pageSize,
					take: input.pageSize,
					select: {
						id: true,
						name: true,
						shortName: true,
						customerNumber: true,
						customerStage: { select: { name: true } },
						country: true,
						countryCode: true,
						leadSource: true,
						createdAt: true,
						customerArchivedAt: true,
						ownerId: true,
						poolState: true,
						poolPreviousOwnerId: true,
						primaryContactId: true,
						owner: { select: { name: true } },
						contacts: {
							where: contactScope,
							orderBy: [{ firstName: "asc" }, { id: "asc" }],
							select: {
								id: true,
								firstName: true,
								lastName: true,
								nickname: true,
								email: true,
								phone: true,
								linkedinUrl: true,
								twitterUrl: true,
								facebookUrl: true,
								githubUrl: true,
							},
						},
					},
				});
				const previousIds = [
					...new Set(
						rows.flatMap((row) =>
							row.poolState === "PUBLIC" && row.poolPreviousOwnerId
								? [row.poolPreviousOwnerId]
								: [],
						),
					),
				];
				const previousUsers = previousIds.length
					? await tx.user.findMany({
							where: {
								id: { in: previousIds },
								members: { some: { organizationId: WORKSPACE_ID } },
							},
							select: { id: true, name: true },
						})
					: [];
				const previousNames = new Map(
					previousUsers.map((user) => [user.id, user.name]),
				);
				return {
					rows: rows.map(
						({ primaryContactId, poolPreviousOwnerId, ...row }) => ({
							...row,
							previousOwnerName:
								row.poolState === "PUBLIC" && poolPreviousOwnerId
									? (previousNames.get(poolPreviousOwnerId) ?? null)
									: null,
							contacts: projectDuplicateSearchContacts(
								row.contacts,
								primaryContactId,
								input.field,
								input.query,
							).map((contact) =>
								row.poolState === "PUBLIC"
									? {
											...contact,
											phone: null,
											linkedinUrl: null,
											twitterUrl: null,
											facebookUrl: null,
											githubUrl: null,
										}
									: contact,
							),
						}),
					),
					total,
					page: input.page,
					pageSize: input.pageSize,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}
}
