import { isWorkspaceAdmin, WORKSPACE_ID } from "@crm/auth";
import { type Db, type Prisma } from "@crm/db";
import { contactDisplayName } from "@crm/db/contact-display-name";
import { customerCountryFilterValues } from "@crm/db/customer-country-regions";
import { activeCustomerScope } from "@crm/db/customer-lifecycle-scopes";
import {
	readableMailActivities,
	readableMailMessages,
} from "@crm/db/mail-access";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { customerPoolForecast } from "../companies/customer-pool-forecast";
import { customerTagReadScope } from "../companies/customer-tags.logic";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	type MailContactListInput,
	type MailCustomerFilters,
	type mailAddressBookRemoveInput,
	type mailAddressBookSaveInput,
	mailCustomerFilters,
} from "./mail-contacts.contracts";
import { mailDuplicateCompanyIds } from "./mail-customer-duplicates";

export function addressBookScope(
	scope: "PERSONAL" | "TEAM",
	userId: string,
): Prisma.MailAddressBookEntryWhereInput {
	return {
		scope,
		deletedAt: null,
		...(scope === "PERSONAL" ? { userId } : {}),
	};
}

export function mailCustomerWhere(
	f: MailCustomerFilters,
	userId: string,
	now = new Date(),
): Prisma.CompanyWhereInput {
	const and: Prisma.CompanyWhereInput[] = [
		activeCustomerScope(),
		{ poolState: "PRIVATE" },
	];
	if (f.stages.length) and.push({ customerStageId: { in: f.stages } });
	if (f.groups.length)
		and.push({ customerGroups: { some: { groupId: { in: f.groups } } } });
	if (f.ratings.length) and.push({ customerStarRating: { in: f.ratings } });
	if (f.businessTypes.length)
		and.push({ businessTypeId: { in: f.businessTypes } });
	if (f.countries.length) {
		const countries = f.countries.flatMap(customerCountryFilterValues);
		and.push({
			OR: [
				{ country: { in: countries, mode: "insensitive" } },
				{ countryCode: { in: countries, mode: "insensitive" } },
			],
		});
	}
	const tag = { is: customerTagReadScope(userId) };
	if (f.tags.length)
		and.push(
			f.tagMode === "all"
				? {
						AND: f.tags.map((tagId) => ({
							customerTags: { some: { tagId, tag } },
						})),
					}
				: {
						customerTags: {
							[f.tagMode === "none" ? "none" : "some"]: {
								tagId: { in: f.tags },
								tag,
							},
						},
					},
		);
	if (f.following !== "all")
		and.push({
			customerFollows: {
				[f.following === "yes" ? "some" : "none"]: { userId },
			},
		});
	if (f.owners.length)
		and.push({
			OR: [
				{ ownerId: { in: f.owners } },
				{ followingMembers: { some: { userId: { in: f.owners } } } },
			],
		});
	if (f.leadSource) and.push({ leadSource: f.leadSource });
	if (f.sourceDetails.length)
		and.push({ sourceDetailId: { in: f.sourceDetails } });
	if (f.sources.length) and.push({ source: { in: f.sources } });
	if (f.purchaseIntent !== "all")
		and.push({ purchaseIntent: f.purchaseIntent });
	if (f.annualPurchaseBand !== "all")
		and.push({ annualPurchaseBand: f.annualPurchaseBand });
	if (f.products.length)
		and.push({ mainProductCategoryIds: { hasSome: f.products } });
	const range = (from?: string, to?: string) => ({
		...(from ? { gte: new Date(`${from}T00:00:00.000Z`) } : {}),
		...(to
			? { lt: new Date(new Date(`${to}T00:00:00.000Z`).getTime() + 86400000) }
			: {}),
	});
	if (f.createdFrom || f.createdTo)
		and.push({ createdAt: range(f.createdFrom, f.createdTo) });
	if (f.followFrom || f.followTo)
		and.push({ lastActivityAt: range(f.followFrom, f.followTo) });
	if (f.scheduleFrom || f.scheduleTo)
		and.push({
			customerSchedules: {
				some: {
					canceledAt: null,
					completedAt: null,
					startsAt: range(f.scheduleFrom, f.scheduleTo),
				},
			},
		});
	if (f.sentDays) {
		const message: Prisma.EmailMessageWhereInput = {
			AND: [readableMailMessages(userId)],
			direction: "OUTBOUND",
			sentAt: {
				gte: new Date(now.getTime() - f.sentDays * 86400000),
				lte: now,
			},
		};
		const clause: Prisma.CompanyWhereInput = {
			emailThreads: { some: { messages: { some: message } } },
		};
		and.push(f.sent ? clause : { NOT: clause });
	}
	if (f.contactDays) {
		const since = new Date(now.getTime() - f.contactDays * 86400000);
		const clause: Prisma.CompanyWhereInput = {
			OR: [
				{
					emailThreads: {
						some: {
							messages: {
								some: {
									AND: [readableMailMessages(userId)],
									sentAt: { gte: since, lte: now },
								},
							},
						},
					},
				},
				{
					activities: {
						some: {
							AND: [readableMailActivities(userId)],
							type: { in: ["CALL", "MEETING", "EMAIL"] },
							OR: [
								{ occurredAt: { gte: since, lte: now } },
								{ occurredAt: null, createdAt: { gte: since, lte: now } },
							],
						},
					},
				},
			],
		};
		and.push(f.contacted ? clause : { NOT: clause });
	}
	return { AND: and };
}

@Injectable()
export class MailContactsService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async options(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		const access = new AccessService(this.db);
		await access.assert(userId, "company", "read");
		const scope = await access.scope(userId, "company", "read");
		const [
			stages,
			tags,
			groups,
			businessTypes,
			owners,
			fields,
			pairs,
			sources,
			sourceDetails,
		] = await Promise.all([
			this.db.customerStage.findMany({
				select: { id: true, name: true },
				orderBy: { position: "asc" },
			}),
			this.db.customerTag.findMany({
				where: customerTagReadScope(userId),
				select: { id: true, name: true },
				orderBy: { name: "asc" },
			}),
			this.db.customerGroup.findMany({
				select: { id: true, name: true },
				orderBy: { position: "asc" },
			}),
			this.db.customerBusinessType.findMany({
				select: { id: true, name: true },
				orderBy: { position: "asc" },
			}),
			this.db.user.findMany({
				where: {
					disabledAt: null,
					members: { some: { organizationId: WORKSPACE_ID } },
				},
				select: { id: true, name: true },
			}),
			this.db.customerFieldDefinition.findMany({
				where: { visible: true },
				select: { id: true, name: true, type: true },
				orderBy: { position: "asc" },
			}),
			this.db.company.groupBy({
				by: ["country"],
				where: {
					AND: [
						scope,
						activeCustomerScope(),
						{ poolState: "PRIVATE", country: { not: null } },
					],
				},
			}),
			this.db.company.groupBy({
				by: ["leadSource"],
				where: {
					AND: [
						scope,
						activeCustomerScope(),
						{ poolState: "PRIVATE", leadSource: { not: null } },
					],
				},
			}),
			this.db.customerSourceDetail.findMany({
				select: { id: true, name: true, inactive: true },
				orderBy: [{ name: "asc" }, { id: "asc" }],
			}),
		]);
		return {
			stages,
			tags,
			groups,
			businessTypes,
			owners,
			fields,
			sourceDetails,
			countries: pairs.flatMap((row) => (row.country ? [row.country] : [])),
			sources: sources.flatMap((row) =>
				row.leadSource ? [row.leadSource] : [],
			),
		};
	}

	async list(input: MailContactListInput, userId: string) {
		const role = await requireWorkspaceRole(this.db, userId);
		const canManageTeam = isWorkspaceAdmin(role);
		if (input.source === "personal" || input.source === "team") {
			const base = addressBookScope(
				input.source === "personal" ? "PERSONAL" : "TEAM",
				userId,
			);
			const where: Prisma.MailAddressBookEntryWhereInput = {
				AND: [
					base,
					...(input.group !== "all"
						? [{ groupName: input.group === "ungrouped" ? "" : input.group }]
						: []),
					...(input.q
						? [
								{
									OR: [
										{
											name: { contains: input.q, mode: "insensitive" as const },
										},
										{
											email: {
												contains: input.q,
												mode: "insensitive" as const,
											},
										},
									],
								},
							]
						: []),
				],
			};
			const [rows, total, groups] = await Promise.all([
				this.db.mailAddressBookEntry.findMany({
					where,
					orderBy: [{ name: "asc" }, { id: "asc" }],
					skip: (input.page - 1) * input.pageSize,
					take: input.pageSize,
					select: {
						id: true,
						name: true,
						email: true,
						groupName: true,
						phoneCode: true,
						phone: true,
						notes: true,
						version: true,
						scope: true,
					},
				}),
				this.db.mailAddressBookEntry.count({ where }),
				this.db.mailAddressBookEntry.groupBy({
					by: ["groupName"],
					where: base,
					orderBy: { groupName: "asc" },
				}),
			]);
			return {
				rows: rows.map((row) => ({ ...row, company: null as string | null })),
				total,
				groups: groups.map((row) => row.groupName),
				canManageTeam,
			};
		}
		const access = new AccessService(this.db);
		await access.assert(userId, "company", "read");
		await access.assert(userId, "contact", "read");
		const [companyScope, contactScope] = await Promise.all([
			access.scope(userId, "company", "read"),
			access.scope(userId, "contact", "read"),
		]);
		const f = mailCustomerFilters.parse(input.filters ?? {});
		const companyFilters: Prisma.CompanyWhereInput[] = [
			companyScope,
			mailCustomerWhere(f, userId),
			{ customerType: input.source === "lead" ? "LEAD" : { not: "LEAD" } },
		];
		if (f.poolSoon !== "all") {
			const forecast = await customerPoolForecast(this.db, companyScope);
			const ids = forecast.rows.map((row) => row.companyId);
			companyFilters.push({
				id: f.poolSoon === "yes" ? { in: ids } : { notIn: ids },
			});
		}
		if (f.duplicate !== "all") {
			const ids = await mailDuplicateCompanyIds(
				this.db,
				companyScope,
				contactScope,
				input.source === "lead" ? "LEAD" : "CUSTOMER",
			);
			companyFilters.push({
				id: f.duplicate === "yes" ? { in: ids } : { notIn: ids },
			});
		}
		if (f.followCount !== "all") {
			const candidates = await this.db.company.findMany({
				where: {
					AND: [companyScope, activeCustomerScope(), { poolState: "PRIVATE" }],
				},
				select: {
					id: true,
					ownerId: true,
					followingMembers: { select: { userId: true } },
				},
			});
			companyFilters.push({
				id: {
					in: candidates
						.filter((row) => {
							const count = new Set([
								...(row.ownerId ? [row.ownerId] : []),
								...row.followingMembers.map((member) => member.userId),
							]).size;
							return f.followCount === "one" ? count === 1 : count >= 2;
						})
						.map((row) => row.id),
				},
			});
		}
		if (f.custom.length) {
			const definitions = await this.db.customerFieldDefinition.findMany({
				where: { visible: true, id: { in: f.custom.map((row) => row.id) } },
				select: { id: true, type: true },
			});
			for (const item of f.custom) {
				const definition = definitions.find((row) => row.id === item.id);
				if (!definition)
					throw new BadRequestException("自定义字段不存在或不可见");
				const value =
					definition.type === "NUMBER" ? Number(item.value) : item.value;
				if (typeof value === "number" && !Number.isFinite(value))
					throw new BadRequestException("自定义数字字段格式无效");
				companyFilters.push({
					customFields: { path: [item.id], equals: value },
				});
			}
		}
		const and: Prisma.ContactWhereInput[] = [
			contactScope,
			{ email: { not: null } },
			{ NOT: { email: "" } },
			{ company: { is: { AND: companyFilters } } },
		];
		if (f.primary !== "all")
			and.push({
				primaryOf: f.primary === "yes" ? { isNot: null } : { is: null },
			});
		if (input.q)
			for (const term of input.q.split(/\s+/)) {
				const contains = { contains: term, mode: "insensitive" as const };
				and.push({
					OR: [
						{ firstName: contains },
						{ lastName: contains },
						{ nickname: contains },
						{ email: contains },
						{ linkedinUrl: contains },
						{ twitterUrl: contains },
						{ facebookUrl: contains },
						{
							company: {
								is: {
									OR: [
										{ name: contains },
										{ customerNumber: contains },
										{ domain: contains },
									],
								},
							},
						},
					],
				});
			}
		const where = { AND: and };
		const [rows, total] = await Promise.all([
			this.db.contact.findMany({
				where,
				orderBy: [
					{ lastActivityAt: { sort: "desc", nulls: "last" } },
					{ id: "asc" },
				],
				skip: (input.page - 1) * input.pageSize,
				take: input.pageSize,
				select: {
					id: true,
					firstName: true,
					lastName: true,
					nickname: true,
					email: true,
					company: { select: { name: true } },
				},
			}),
			this.db.contact.count({ where }),
		]);
		return {
			rows: rows.flatMap((row) =>
				row.email
					? [
							{
								id: row.id,
								name: contactDisplayName(row),
								email: row.email,
								company: row.company?.name ?? null,
								groupName: "",
								version: 0,
								scope: "PERSONAL" as const,
							},
						]
					: [],
			),
			total,
			groups: [] as string[],
			canManageTeam,
		};
	}

	async save(input: z.infer<typeof mailAddressBookSaveInput>, userId: string) {
		return this.db.$transaction(async (tx) => {
			const role = await requireWorkspaceRole(tx, userId);
			if (input.scope === "TEAM" && !isWorkspaceAdmin(role))
				throw new ForbiddenException("企业通讯录由管理员维护");
			const base = addressBookScope(input.scope, userId);
			const data = {
				name: input.name,
				phoneCode: input.phoneCode,
				phone: input.phone,
				notes: input.notes,
				email: input.email,
				groupName: input.groupName,
			};
			if (input.id) {
				const result = await tx.mailAddressBookEntry.updateMany({
					where: { AND: [base, { id: input.id, version: input.version }] },
					data: { ...data, version: { increment: 1 } },
				});
				if (result.count !== 1)
					throw new ConflictException("联系人已更新或不可编辑，请刷新后重试");
				return { id: input.id };
			}
			return tx.mailAddressBookEntry.create({
				data: { ...data, scope: input.scope, userId },
				select: { id: true },
			});
		});
	}

	async remove(
		input: z.infer<typeof mailAddressBookRemoveInput>,
		userId: string,
	) {
		return this.db.$transaction(async (tx) => {
			const role = await requireWorkspaceRole(tx, userId);
			const row = await tx.mailAddressBookEntry.findFirst({
				where: {
					id: input.id,
					deletedAt: null,
					OR: [{ scope: "PERSONAL", userId }, { scope: "TEAM" }],
				},
				select: { scope: true },
			});
			if (!row) throw new NotFoundException("联系人不存在");
			if (row.scope === "TEAM" && !isWorkspaceAdmin(role))
				throw new ForbiddenException("企业通讯录由管理员维护");
			const result = await tx.mailAddressBookEntry.updateMany({
				where: { id: input.id, version: input.version, deletedAt: null },
				data: { deletedAt: new Date(), version: { increment: 1 } },
			});
			if (result.count !== 1)
				throw new ConflictException("联系人已更新，请刷新后重试");
			return { id: input.id };
		});
	}
}
