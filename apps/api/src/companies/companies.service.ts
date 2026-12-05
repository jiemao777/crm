import {
	ActivityType,
	type Db,
	type DealStage,
	type EnrichmentStatus,
	type Prisma,
	Prisma as PrismaNamespace,
	RecordSource,
} from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import {
	assertCustomerCapacityAvailable,
	CustomerCapacityExceededError,
} from "@crm/db/customer-capacity";
import {
	CUSTOMER_CONTINENTS,
	customerCountryContinent,
} from "@crm/db/customer-country-regions";
import {
	assertStoredCustomerDuplicateAllowed,
	assertStoredCustomerPoolOwnership,
	CustomerDuplicateRejectedError,
	CustomerDuplicateScopeError,
	readCustomerDuplicateScope,
	recordManualCustomerPoolSelection,
	resolveNewCustomerPoolGroup,
} from "@crm/db/customer-duplicate-check";
import type { CustomerDuplicateField } from "@crm/db/customer-duplicate-policy";
import { fieldAllowed } from "@crm/db/customer-field-access";
import { readableFieldSearch } from "@crm/db/customer-field-database";
import { resolveCustomerImportCountry } from "@crm/db/customer-import-countries";
import {
	customerMonitorFacts,
	readableCustomerMonitor,
} from "@crm/db/customer-monitor";
import { validateMonitorProposals } from "@crm/db/customer-monitor-proposals";
import {
	CustomerNumberExhaustedError,
	previewCustomerNumber,
	reserveCustomerNumber,
} from "@crm/db/customer-number";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { readableMailThreads } from "@crm/db/mail-access";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	Logger,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { currentAccess } from "../access/access-context";
import { AgentQueueService } from "../agent/agent-queue.service";
import { AgentTriggerService } from "../agent/agent-trigger.service";
import { AiExtractService } from "../agent/ai-extract.service";
import { requireContactIntakeAllowed } from "../contacts/contact-intake-policy";
import {
	assertCompanyAccess,
	assertContactAccess,
	privateCompanyWhere,
	requireWorkspaceRole,
	resolveOwnerId,
} from "../crm/access";
import {
	ActivityStampService,
	type StampTargets,
} from "../crm/activity-stamp.service";
import { blankToNull, toCents } from "../crm/values";
import { InjectDatabase } from "../database/database.constants";
import { OPEN_INQUIRY_STAGES } from "../deals/deal-stage";
import {
	countsByKey,
	FACET_UNASSIGNED,
	type ListResult,
	paginate,
	resolveOrderBy,
} from "../trpc/list-input";
import type {
	CompanyCreateInput,
	CompanyListInput,
	CompanyUpdateInput,
} from "./companies.contracts";
import {
	companyListInput,
	companyMergeBatchInput,
	companyMergeBatchPreviewInput,
	companyUpdateArgs,
} from "./companies.contracts";
import { companyContactDates } from "./company-contact-dates";
import { companyListScope, followedCompanyOrder } from "./company-list-scope";
import { migrateCompanyDocuments } from "./company-merge-documents";
import {
	COMPANY_MERGE_FIELDS,
	type CompanyMergeChoices,
} from "./company-merge-fields";
import {
	carryMergeFollowers,
	planMergeFollowers,
} from "./company-merge-followers";
import { companyRecentContactWhere } from "./company-recent-contact";
import { contactWindowWhere } from "./contact-window";
import { requireCustomerAssignmentAccess } from "./customer-assignment-access";
import { customerResolvedListFilterWhere } from "./customer-continent-filter";
import { customerCriteriaWhere } from "./customer-criteria-query";
import {
	assertRequiredCustomFieldValues,
	CustomerFieldValueError,
	mergeCustomFieldValues,
	validateCustomFieldValues,
} from "./customer-field-values";
import {
	type CustomerFollower,
	customerFollowers,
	customerFollowingMembersSelect,
} from "./customer-followers";
import {
	appendCustomerHistory,
	type customerHistoryChange,
} from "./customer-history";
import {
	type CustomerLatestActivity,
	customerLatestActivities,
} from "./customer-latest-activity";
import {
	customerMainProductCatalog,
	customerMainProductIndex,
	requireCustomerMainProductSelection,
} from "./customer-main-products.catalog";
import { customerSegmentFilters } from "./customer-segments.contracts";
import {
	resolveAdditionalLeadSources,
	resolveCustomerSourceValue,
} from "./customer-source-value";
import { customerSpecialView } from "./customer-special-view";
import { customerTagReadScope } from "./customer-tags.logic";
import { normalizeDomain, rootDomain } from "./domain";
import { FaviconService } from "./favicon.service";
import {
	linkCreatedMailCustomer,
	requireMailCustomerSource,
} from "./mail-customer-create";

const OWNER_SELECT = {
	id: true,
	name: true,
	email: true,
	image: true,
} as const;

export type CompanyRow = {
	poolDueAt?: string | null;
	country?: string | null;
	timezone?: string | null;
	website?: string | null;
	id: string;
	name: string;
	domain: string | null;
	iconUrl: string | null;
	iconDarkUrl: string | null;
	iconTone: string | null;
	logoUrl: string | null;
	brandColor: string | null;
	industry: string | null;
	customerType: "LEAD" | "BUYER" | "DISTRIBUTOR" | "AGENT" | "CUSTOMER";
	customerLevel: string | null;
	customerStarRating: number | null;
	businessType: { id: string; name: string } | null;
	customerStage: { id: string; name: string; color: string } | null;
	leadSource: string | null;
	additionalLeadSources: string[];
	followed: boolean;
	groups: { id: string; name: string }[];
	tags: {
		id: string;
		name: string;
		color: string;
		scope: "COMPANY" | "PRIVATE";
	}[];
	primaryContact: {
		id: string;
		firstName: string;
		lastName: string | null;
		email: string | null;
	} | null;
	productInterest: string | null;
	mainProductCategoryIds: string[];
	purchaseIntent: "UNKNOWN" | "LOW" | "MEDIUM" | "HIGH" | null;
	annualPurchaseBand:
		| import("@crm/db/customer-fields").CustomerAnnualPurchaseBand
		| null;
	enrichmentStatus: EnrichmentStatus;
	queued: boolean;
	source: RecordSource;
	owner: {
		id: string;
		name: string;
		email: string;
		image: string | null;
	} | null;
	followers: CustomerFollower[];
	contactCount: number;
	openDealCount: number;
	lastActivityAt: string | null;
	latestActivity: CustomerLatestActivity | null;
	lastContactAt: string | null;
	openStages: DealStage[];
	createdAt: string;
};

const SORTABLE: Record<
	string,
	(dir: Prisma.SortOrder) => Prisma.CompanyOrderByWithRelationInput
> = {
	name: (dir) => ({ name: dir }),
	domain: (dir) => ({ domain: dir }),
	industry: (dir) => ({ industry: dir }),
	createdAt: (dir) => ({ createdAt: dir }),
	contacts: (dir) => ({ contacts: { _count: dir } }),
	deals: (dir) => ({ deals: { _count: dir } }),
	owner: (dir) => ({ owner: { name: dir } }),
	lastActivity: (dir) => ({ lastActivityAt: { sort: dir, nulls: "last" } }),
};

@Injectable()
export class CompaniesService {
	private readonly logger = new Logger(CompaniesService.name);

	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly agent: AgentTriggerService,
		private readonly queue: AgentQueueService,
		private readonly favicon: FaviconService,
		private readonly stamp: ActivityStampService,
		private readonly ai: AiExtractService,
	) {}

	async aiExtract(text: string, userId: string) {
		return this.ai.extract(text, userId);
	}

	async customerNumberPreview(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		await new AccessService(this.db).assert(userId, "company", "create");
		const policy = currentAccess()?.fieldAccess;
		if (
			!fieldAllowed(policy, "company", "customerNumber", "read") ||
			!fieldAllowed(policy, "company", "customerNumber", "create")
		)
			throw new ForbiddenException("没有查看客户编号预览的权限");
		try {
			return await previewCustomerNumber(this.db);
		} catch (error) {
			if (error instanceof CustomerNumberExhaustedError)
				throw new BadRequestException(error.message);
			throw error;
		}
	}

	async selectionIds(input: CompanyListInput, userId: string) {
		await requireWorkspaceRole(this.db, userId);
		const access = new AccessService(this.db);
		await access.assert(userId, "company", "read");
		const scope = await access.scope(userId, "company", "read");
		const now = new Date();
		const filters: Prisma.CompanyWhereInput[] = [
			(await customerSpecialView(this.db, input, userId)).where,
			scope,
			await this.buildWhere(input, userId),
			companyListScope(input.scope, userId),
		];
		const window7 = contactWindowWhere(input.contactWindow, userId, now);
		if (window7) {
			filters.push(window7);
		}
		if (input.segment !== "all") {
			const segment = await this.db.customerSegment.findFirst({
				where: { id: input.segment, userId },
				select: { filters: true },
			});
			if (!segment) throw new NotFoundException("客群不存在或不可读取");
			const saved = companyListInput.parse(
				customerSegmentFilters.parse(segment.filters),
			);
			filters.push(
				await this.buildWhere(saved, userId),
				companyListScope(saved.scope, userId),
			);
			const savedWindow = contactWindowWhere(saved.contactWindow, userId, now);
			if (savedWindow) {
				filters.push(savedWindow);
			}
		}
		const rows = await this.db.company.findMany({
			where: { AND: filters },
			select: { id: true },
			orderBy: { id: "asc" },
		});
		return { ids: rows.map((row) => row.id) };
	}

	async list(
		input: CompanyListInput,
		userId?: string,
	): Promise<ListResult<CompanyRow>> {
		const now = new Date();
		const special = await customerSpecialView(this.db, input, userId);
		let segmentWhere: Prisma.CompanyWhereInput | undefined;
		if (input.segment !== "all") {
			if (!userId) throw new ForbiddenException("需要当前用户身份");
			await new AccessService(this.db).assert(userId, "company", "read");
			const segment = await this.db.customerSegment.findFirst({
				where: { id: input.segment, userId },
				select: { filters: true },
			});
			if (!segment) throw new NotFoundException("客群不存在或不可读取");
			const saved = companyListInput.parse(
				customerSegmentFilters.parse(segment.filters),
			);
			segmentWhere = {
				AND: [
					await this.buildWhere(saved, userId),
					companyListScope(saved.scope, userId),
					...([contactWindowWhere(saved.contactWindow, userId, now)].filter(
						Boolean,
					) as Prisma.CompanyWhereInput[]),
				],
			};
		}
		const where = {
			AND: [
				special.where,
				...(segmentWhere ? [segmentWhere] : []),
				await this.buildWhere(input, userId),
				companyListScope(input.scope, userId),
				...([contactWindowWhere(input.contactWindow, userId, now)].filter(
					Boolean,
				) as Prisma.CompanyWhereInput[]),
			],
		};
		const { skip, take } = paginate(input);
		const followedPage =
			input.scope === "followed" && userId && !SORTABLE[input.sort]
				? (await followedCompanyOrder(this.db, where, userId)).slice(
						skip,
						skip + take,
					)
				: undefined;

		const pageRows = this.db.company.findMany({
			where: followedPage ? { id: { in: followedPage } } : where,
			...(followedPage ? {} : { skip, take }),
			orderBy: resolveOrderBy(input, SORTABLE, {
				createdAt: "desc",
			}),
			select: {
				id: true,
				name: true,
				domain: true,
				country: true,
				timezone: true,
				website: true,
				iconUrl: true,
				iconDarkUrl: true,
				iconTone: true,
				logoUrl: true,
				brandColor: true,
				industry: true,
				customerType: true,
				customerLevel: true,
				customerStarRating: true,
				businessType: { select: { id: true, name: true } },
				customerStage: { select: { id: true, name: true, color: true } },
				leadSource: true,
				additionalLeadSources: true,
				customerFollows: {
					where: { userId: userId ?? currentAccess()?.userId ?? "" },
					select: { userId: true },
				},
				customerTags: {
					where: {
						tag: {
							is: customerTagReadScope(userId ?? currentAccess()?.userId),
						},
					},
					select: {
						tag: {
							select: { id: true, name: true, color: true, scope: true },
						},
					},
				},
				customerGroups: {
					select: { group: { select: { id: true, name: true } } },
				},
				productInterest: true,
				mainProductCategoryIds: true,
				purchaseIntent: true,
				annualPurchaseBand: true,
				enrichmentStatus: true,
				source: true,
				owner: { select: OWNER_SELECT },
				poolState: true,
				recycleEntry: { select: { companyId: true } },
				followingMembers: customerFollowingMembersSelect,
				primaryContact: {
					select: {
						id: true,
						firstName: true,
						lastName: true,
						nickname: true,
						email: true,
					},
				},
				_count: {
					select: {
						contacts: true,
						deals: { where: { stage: { in: [...OPEN_INQUIRY_STAGES] } } },
					},
				},
				lastActivityAt: true,
				createdAt: true,
			},
		});
		const totalPromise = this.db.company.count({ where });
		const facetsPromise = this.facetCounts(input, userId, now, {
			AND: [special.where, ...(segmentWhere ? [segmentWhere] : [])],
		});
		const enrichedRows = pageRows.then(async (pageRows) => {
			const rows = followedPage
				? followedPage.flatMap((id) => pageRows.filter((row) => row.id === id))
				: pageRows;

			const companyIds = rows.map((row) => row.id);
			const [queued, contactDates, stageGroups, latestActivities] =
				await Promise.all([
					this.queue.queuedCompanies(companyIds),
					companyContactDates(this.db, companyIds, userId, now),
					companyIds.length
						? this.db.deal.groupBy({
								by: ["companyId", "stage"],
								where: {
									companyId: { in: companyIds },
									stage: { in: [...OPEN_INQUIRY_STAGES] },
								},
							})
						: [],
					customerLatestActivities(
						this.db,
						companyIds,
						userId ?? currentAccess()?.userId,
					),
				]);
			const stagesByCompany = new Map<string, Set<DealStage>>();
			for (const entry of stageGroups) {
				const stages =
					stagesByCompany.get(entry.companyId) ?? new Set<DealStage>();
				stages.add(entry.stage);
				stagesByCompany.set(entry.companyId, stages);
			}

			return rows.map((row) => ({
				poolDueAt: special.dueDates.get(row.id) ?? null,
				country: row.country,
				timezone: row.timezone,
				website: row.website,
				id: row.id,
				name: row.name,
				domain: row.domain,
				iconUrl: row.iconUrl,
				iconDarkUrl: row.iconDarkUrl,
				iconTone: row.iconTone,
				logoUrl: row.logoUrl,
				brandColor: row.brandColor,
				industry: row.industry,
				customerType: row.customerType,
				customerLevel: row.customerLevel,
				customerStarRating: row.customerStarRating,
				businessType: row.businessType,
				customerStage: row.customerStage,
				leadSource: row.leadSource,
				additionalLeadSources: row.additionalLeadSources,
				followed: row.customerFollows.length > 0,
				groups: row.customerGroups.map((membership) => membership.group),
				tags: row.customerTags.map((assignment) => assignment.tag),
				productInterest: row.productInterest,
				mainProductCategoryIds: row.mainProductCategoryIds,
				purchaseIntent: row.purchaseIntent,
				annualPurchaseBand: row.annualPurchaseBand,
				enrichmentStatus: row.enrichmentStatus,
				queued: queued.has(row.id),
				source: row.source,
				owner: row.owner,
				followers: customerFollowers({
					poolState: row.poolState,
					recycled: row.recycleEntry !== null,
					owner: row.owner,
					followingMembers: row.followingMembers,
				}),
				primaryContact: row.primaryContact,
				contactCount: row._count.contacts,
				openDealCount: row._count.deals,
				lastActivityAt: row.lastActivityAt?.toISOString() ?? null,
				latestActivity: latestActivities.get(row.id) ?? null,
				lastContactAt: contactDates.get(row.id) ?? null,
				openStages: OPEN_INQUIRY_STAGES.filter((stage) =>
					stagesByCompany.get(row.id)?.has(stage),
				),
				createdAt: row.createdAt.toISOString(),
			}));
		});
		const [rows, total, facetCounts] = await Promise.all([
			enrichedRows,
			totalPromise,
			facetsPromise,
		]);
		return { rows, total, facetCounts };
	}

	async byId(id: string, userId?: string) {
		const company = await this.db.company.findUnique({
			where: privateCompanyWhere(id),
			select: {
				id: true,
				poolVersion: true,
				poolState: true,
				poolGroup: { select: { id: true, name: true } },
				name: true,
				domain: true,
				website: true,
				shortName: true,
				customerNumber: true,
				address: true,
				description: true,
				logoUrl: true,
				logoDarkUrl: true,
				iconUrl: true,
				iconDarkUrl: true,
				iconTone: true,
				brandColor: true,
				industry: true,
				customerType: true,
				customerLevel: true,
				customerStarRating: true,
				businessType: { select: { id: true, name: true } },
				customerStage: { select: { id: true, name: true, color: true } },
				leadSource: true,
				additionalLeadSources: true,
				productInterest: true,
				mainProductCategoryIds: true,
				purchaseIntent: true,
				annualPurchaseBand: true,
				targetMarkets: true,
				language: true,
				timezone: true,
				subIndustry: true,
				city: true,
				stateCode: true,
				country: true,
				countryCode: true,
				phone: true,
				fax: true,
				email: true,
				linkedinUrl: true,
				twitterUrl: true,
				githubUrl: true,
				pricingUrl: true,
				careersUrl: true,
				enrichmentStatus: true,
				enrichedAt: true,
				enrichmentError: true,
				source: true,
				createdAt: true,
				owner: { select: OWNER_SELECT },
				recycleEntry: { select: { companyId: true } },
				followingMembers: customerFollowingMembersSelect,
				primaryContact: {
					select: {
						id: true,
						firstName: true,
						lastName: true,
						nickname: true,
						email: true,
						phone: true,
						title: true,
					},
				},
				customerGroups: {
					select: { group: { select: { id: true, name: true } } },
				},
				customerFollows: {
					where: { userId: userId ?? currentAccess()?.userId ?? "" },
					select: { userId: true },
				},
				customerTags: {
					where: {
						tag: {
							is: customerTagReadScope(userId ?? currentAccess()?.userId),
						},
					},
					select: {
						tag: { select: { id: true, name: true, color: true, scope: true } },
					},
				},
				contacts: {
					orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
					select: {
						id: true,
						firstName: true,
						lastName: true,
						nickname: true,
						email: true,
						title: true,
						imageUrl: true,
						owner: { select: OWNER_SELECT },
					},
				},
				deals: {
					orderBy: [{ stage: "asc" }, { expectedOrderDate: "asc" }],
					select: {
						id: true,
						name: true,
						stage: true,
						amount: true,
						currency: true,
						expectedOrderDate: true,
						owner: { select: OWNER_SELECT },
					},
				},
			},
		});

		if (!company) {
			throw new NotFoundException(`No company with id ${id}.`);
		}

		const {
			deals,
			primaryContact,
			customerGroups,
			customerFollows,
			customerTags,
			enrichedAt,
			createdAt,
			recycleEntry,
			followingMembers,
			...rest
		} = company;

		return {
			...rest,
			followers: customerFollowers({
				poolState: rest.poolState,
				recycled: recycleEntry !== null,
				owner: rest.owner,
				followingMembers,
			}),
			mainProducts: customerMainProductIndex.resolveSelection(
				rest.mainProductCategoryIds,
			),
			followed: customerFollows.length > 0,
			queued: await this.queue.isQueued({ companyId: id }),
			createdAt: createdAt.toISOString(),
			enrichedAt: enrichedAt?.toISOString() ?? null,
			primaryContactId: primaryContact?.id ?? null,
			groups: customerGroups.map((membership) => membership.group),
			tags: customerTags.map((assignment) => assignment.tag),
			primaryContact,
			deals: deals.map((deal) => ({
				...deal,
				amount: undefined,
				amountCents: toCents(deal.amount),
				expectedOrderDate: deal.expectedOrderDate?.toISOString() ?? null,
			})),
		};
	}

	async options(q: string) {
		return this.db.company.findMany({
			where: { AND: [{ poolState: "PRIVATE" }, this.searchFilter(q)] },
			select: { id: true, name: true, domain: true, iconUrl: true },
			orderBy: { name: "asc" },
			take: 100,
		});
	}

	async lookup(ids: string[], userId: string) {
		const access = new AccessService(this.db);
		await access.assert(userId, "company", "read");
		return this.db.company.findMany({
			where: {
				AND: [
					{ id: { in: ids }, poolState: "PRIVATE" },
					await access.scope(userId, "company", "read"),
				],
			},
			select: {
				id: true,
				name: true,
				primaryContactId: true,
				primaryContact: {
					select: { id: true, firstName: true, lastName: true, email: true },
				},
			},
			orderBy: { name: "asc" },
		});
	}

	async mainProductCatalog(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		await new AccessService(this.db).assert(userId, "company", "read");
		return customerMainProductCatalog;
	}

	async creationPoolGroups(userId: string, requestedOwnerId?: string | null) {
		return this.db.$transaction(async (tx) => {
			await requireWorkspaceRole(tx as Db, userId);
			await new AccessService(tx as Db).assert(userId, "company", "create");
			const ownerId = await resolveOwnerId(
				tx as Db,
				userId,
				requestedOwnerId,
				"company",
			);
			const settings = await readCustomerDuplicateScope(tx);
			if (!settings.enabled)
				return { enabled: false, groups: [], defaultGroupId: null };
			const groups = await tx.customerPoolGroup.findMany({
				where:
					ownerId === null &&
					grantScopes(
						(await new AccessService(tx as Db).effective(userId)).grants,
						"company",
						"create_public_group_customer",
					).includes("all")
						? {}
						: { members: { some: { userId: ownerId ?? userId } } },
				select: { id: true, name: true },
				orderBy: [{ name: "asc" }, { id: "asc" }],
			});
			const configuration =
				await tx.customerPoolOrganizationSettings.findUnique({
					where: { id: WORKSPACE_ID },
					select: { defaultGroupId: true },
				});
			return {
				enabled: true,
				groups,
				defaultGroupId:
					ownerId === null
						? groups.some((group) => group.id === configuration?.defaultGroupId)
							? (configuration?.defaultGroupId ?? null)
							: null
						: groups.length === 1
							? (groups[0]?.id ?? null)
							: null,
			};
		});
	}

	async create(input: CompanyCreateInput, actingUserId?: string) {
		if (
			input.customerNumber?.trim() &&
			currentAccess()?.fieldAccess?.workspaceHidden?.includes("customerNumber")
		)
			throw new ForbiddenException("客户编号已隐藏，不能指定编号");
		const contactInputs = input.contacts?.length
			? input.contacts
			: input.contact
				? [input.contact]
				: [];
		if (contactInputs.length && actingUserId)
			await new AccessService(this.db).assert(
				actingUserId,
				"contact",
				"create",
			);
		const domain = normalizeDomain(input.domain);
		const ownerId = actingUserId
			? await resolveOwnerId(this.db, actingUserId, input.ownerId, "company")
			: (input.ownerId ?? null);
		const email = contactInputs[0]?.email?.trim().toLowerCase() || null;
		if (input.mailContext && !email)
			throw new BadRequestException("邮件建档需要主联系人邮箱");
		if (
			input.mailContext?.source &&
			email !== input.mailContext.source.email.trim().toLowerCase()
		)
			throw new BadRequestException("主联系人邮箱须与选中的邮件地址一致");
		let created: {
			company: { id: string; name: string; domain: string | null };
			contactId: string | null;
			contactCreated: boolean;
		};

		try {
			created = await this.db.$transaction(
				async (tx) => {
					const mailSource = input.mailContext
						? await requireMailCustomerSource(
								tx,
								input.mailContext.threadId,
								actingUserId,
								input.mailContext.source,
							)
						: null;
					if (actingUserId) {
						await requireWorkspaceRole(tx as Db, actingUserId);
						await new AccessService(tx as Db).assert(
							actingUserId,
							"company",
							"create",
						);
						if (contactInputs.length)
							await new AccessService(tx as Db).assert(
								actingUserId,
								"contact",
								"create",
							);
						await resolveOwnerId(
							tx as Db,
							actingUserId,
							input.ownerId,
							"company",
						);
					}
					const poolGroupId = await resolveNewCustomerPoolGroup(tx, {
						ownerId,
						poolGroupId: input.poolGroupId,
					});
					if (actingUserId && ownerId === null && poolGroupId) {
						const role = await requireWorkspaceRole(tx as Db, actingUserId);
						const permission = await new AccessService(tx as Db).effective(
							actingUserId,
						);
						if (
							role !== "owner" &&
							role !== "admin" &&
							permission.enabled &&
							!grantScopes(
								permission.grants,
								"company",
								"create_public_group_customer",
							).includes("all") &&
							!(await tx.customerPoolGroupMember.findUnique({
								where: {
									groupId_userId: {
										groupId: poolGroupId,
										userId: actingUserId,
									},
								},
								select: { userId: true },
							}))
						)
							throw new ForbiddenException("没有在此公共公海组建档的权限");
					}
					await assertCustomerCapacityAvailable(tx, ownerId);
					for (const contact of contactInputs)
						await requireContactIntakeAllowed(
							tx,
							contact.email?.trim().toLowerCase() || null,
						);
					const sourceTarget =
						!input.customerType || input.customerType === "LEAD"
							? "LEAD"
							: "CUSTOMER";
					const leadSource = await resolveCustomerSourceValue(
						tx,
						input.leadSource,
						sourceTarget,
					);
					const countryCode = resolveCustomerImportCountry(input.country)?.iso2;
					const additionalLeadSources = await resolveAdditionalLeadSources(
						tx,
						input.additionalLeadSources ?? [],
						sourceTarget,
						leadSource,
					);
					const tagIds = [...new Set(input.tagIds)];
					const tags = tagIds.length
						? await tx.customerTag.findMany({
								where: {
									id: { in: tagIds },
									...customerTagReadScope(actingUserId),
								},
								select: { id: true, name: true, scope: true },
							})
						: [];
					if (tagIds.length && (!actingUserId || tags.length !== tagIds.length))
						throw new NotFoundException("所选标签不存在或没有访问权限");
					let customFieldValues: Record<string, string | number | null> | null =
						null;
					if (input.customFields !== undefined) {
						const definitions = await tx.customerFieldDefinition.findMany({
							where: { editable: true, visible: true },
							select: { id: true, name: true, type: true, required: true },
						});
						try {
							customFieldValues = validateCustomFieldValues(
								definitions,
								input.customFields,
							);
							assertRequiredCustomFieldValues(definitions, customFieldValues);
						} catch (error) {
							if (error instanceof CustomerFieldValueError)
								throw new BadRequestException(error.message);
							throw error;
						}
					}
					const company = await tx.company.create({
						data: {
							name: input.name.trim(),
							poolState: ownerId === null ? "PUBLIC" : "PRIVATE",
							poolEnteredAt: ownerId === null ? new Date() : null,
							shortName: blankToNull(input.shortName ?? ""),
							customerNumber: await reserveCustomerNumber(
								tx,
								input.customerNumber,
							),
							address: blankToNull(input.address ?? ""),
							fax: blankToNull(input.fax ?? ""),
							phone: blankToNull(input.phone ?? ""),
							domain,
							website: domain ? `https://${domain}` : null,
							ownerId,
							poolGroupId,
							customerType: input.customerType ?? "LEAD",
							customerLevel: input.customerLevel ?? null,
							customerStarRating: input.customerStarRating ?? null,
							businessTypeId: input.businessTypeId ?? null,
							customerStageId: input.customerStageId ?? null,
							leadSource,
							...(additionalLeadSources.length
								? { additionalLeadSources }
								: {}),
							productInterest: input.productInterest ?? null,
							mainProductCategoryIds: requireCustomerMainProductSelection(
								input.mainProductCategoryIds ?? [],
							),
							purchaseIntent: input.purchaseIntent ?? null,
							annualPurchaseBand: input.annualPurchaseBand ?? null,
							industry: input.industry ?? null,
							country: blankToNull(input.country ?? ""),
							...(countryCode ? { countryCode } : {}),
							city: blankToNull(input.city ?? ""),
							...(customFieldValues ? { customFields: customFieldValues } : {}),
						},
						select: { id: true, name: true, domain: true },
					});
					if (actingUserId && tags.length) {
						await tx.customerTagAssignment.createMany({
							data: tags.map(({ id: tagId }) => ({
								companyId: company.id,
								tagId,
								createdById: actingUserId,
							})),
						});
						const sharedTags = tags
							.filter(({ scope }) => scope === "COMPANY")
							.map(({ name }) => name);
						if (sharedTags.length)
							await appendCustomerHistory(tx, {
								companyId: company.id,
								actorId: actingUserId,
								kind: "COMPANY_EDIT",
								changes: [
									{ field: "companyTags", before: [], after: sharedTags },
								],
							});
					}
					if (customFieldValues && actingUserId)
						await tx.accessAudit.create({
							data: {
								actorId: actingUserId,
								action: "customer_field.values",
								targetId: company.id,
								before: PrismaNamespace.DbNull,
								after: customFieldValues,
							},
						});
					if (ownerId)
						await tx.customerFollower.create({
							data: {
								companyId: company.id,
								userId: ownerId,
								grantedById: actingUserId ?? null,
							},
						});
					if (actingUserId && input.mainProductCategoryIds?.length)
						await appendCustomerHistory(tx, {
							companyId: company.id,
							actorId: actingUserId,
							kind: "COMPANY_EDIT",
							changes: [
								{
									field: "mainProductCategoryIds",
									before: [],
									after: input.mainProductCategoryIds,
									beforeProductPaths: [],
									afterProductPaths: customerMainProductIndex
										.resolveSelection(input.mainProductCategoryIds)
										.map((item) => item.path.join(" / ")),
								},
							],
						});

					if (!contactInputs.length) {
						await assertStoredCustomerDuplicateAllowed(
							tx,
							company.id,
							input.duplicateConfirmation,
							undefined,
							true,
						);
						if (actingUserId && input.poolGroupId)
							await recordManualCustomerPoolSelection(
								tx,
								actingUserId,
								company.id,
								input.poolGroupId,
							);
						return { company, contactId: null, contactCreated: false };
					}

					let primaryContactId: string | null = null;
					for (const [index, contactInput] of contactInputs.entries()) {
						const contactEmail =
							contactInput.email?.trim().toLowerCase() || null;
						const contact = await tx.contact.create({
							data: {
								firstName: contactInput.firstName.trim(),
								lastName: contactInput.lastName?.trim() || null,
								nickname: contactInput.nickname?.trim() || null,
								email: contactEmail,
								phone: contactInput.phone?.trim() || null,
								linkedinUrl: contactInput.linkedinUrl?.trim() || null,
								title: contactInput.title?.trim() || null,
								seniority: contactInput.seniority || null,
								birthday: contactInput.birthday
									? new Date(contactInput.birthday)
									: null,
								gender: contactInput.gender || null,
								notes: contactInput.notes || null,
								imageUrl: contactInput.imageUrl ?? null,
								facebookUrl: contactInput.facebookUrl?.trim() || null,
								twitterUrl: contactInput.twitterUrl?.trim() || null,
								companyId: company.id,
								ownerId,
								source: RecordSource.MANUAL,
							},
							select: { id: true },
						});
						if (index === 0) {
							primaryContactId = contact.id;
							await tx.company.update({
								where: { id: company.id },
								data: { primaryContactId: contact.id },
							});
						}
						if (actingUserId)
							await appendCustomerHistory(tx, {
								companyId: company.id,
								actorId: actingUserId,
								kind: "CONTACT_CREATE",
								contactId: contact.id,
								changes: [
									{
										field: "firstName",
										before: null,
										after: contactInput.firstName.trim(),
									},
									{
										field: "lastName",
										before: null,
										after: contactInput.lastName?.trim() || null,
									},
									{ field: "email", before: null, after: contactEmail },
									{
										field: "phone",
										before: null,
										after: contactInput.phone?.trim() || null,
									},
								],
							});
					}

					await assertStoredCustomerDuplicateAllowed(
						tx,
						company.id,
						input.duplicateConfirmation,
						undefined,
						true,
					);
					if (actingUserId && input.poolGroupId)
						await recordManualCustomerPoolSelection(
							tx,
							actingUserId,
							company.id,
							input.poolGroupId,
						);
					if (
						input.mailContext &&
						mailSource &&
						!mailSource.companyId &&
						!mailSource.contactId &&
						actingUserId &&
						primaryContactId &&
						email
					) {
						await linkCreatedMailCustomer(tx, {
							...input.mailContext,
							userId: actingUserId,
							companyId: company.id,
							contactId: primaryContactId,
							email,
						});
					}
					return {
						company,
						contactId: primaryContactId,
						contactCreated: true,
					};
				},
				{
					isolationLevel:
						PrismaNamespace.TransactionIsolationLevel.Serializable,
					timeout: input.mailContext ? 30000 : undefined,
				},
			);
		} catch (error) {
			throw this.translate(error, "new");
		}
		const { company } = created;

		if (created.contactId) {
			if (created.contactCreated) {
				await this.agent.contactCreated(
					created.contactId,
					"Added together with a new customer",
				);
			}
			if (email && !input.mailContext) {
				await this.relinkThreadsFor(
					company.id,
					created.contactId,
					email,
					ownerId,
				);
			}
		} else if (domain && !input.mailContext) {
			const relinked = await this.db.emailThread.updateMany({
				where: {
					companyId: null,
					contactId: null,
					messages: { some: { fromEmail: { endsWith: `@${domain}` } } },
				},
				data: { companyId: company.id },
			});
			if (relinked.count > 0) {
				await this.db.activity.updateMany({
					where: {
						companyId: null,
						emailThread: {
							messages: { some: { fromEmail: { endsWith: `@${domain}` } } },
						},
					},
					data: { companyId: company.id },
				});
				this.logger.log({
					message: "Unmatched threads linked by domain",
					companyId: company.id,
					domain,
					count: relinked.count,
				});
			}
		}

		this.logger.log({
			message: "Company created",
			companyId: company.id,
			domain: company.domain,
		});

		await this.agent.companyCreated(company.id);

		void this.favicon.backfill(company.id, company.domain);

		return company;
	}

	private async relinkThreadsFor(
		companyId: string,
		contactId: string,
		email: string,
		ownerId?: string | null,
	): Promise<void> {
		const threads = await this.db.emailThread.findMany({
			where: {
				companyId: null,
				contactId: null,
				messages: {
					some: { fromEmail: { equals: email, mode: "insensitive" } },
				},
			},
			select: {
				id: true,
				subject: true,
				lastMessageAt: true,
				messages: {
					orderBy: { sentAt: "desc" },
					take: 1,
					select: { body: true },
				},
			},
		});
		if (threads.length === 0) return;

		await this.db.emailThread.updateMany({
			where: { id: { in: threads.map((thread) => thread.id) } },
			data: { companyId, contactId },
		});
		for (const thread of threads) {
			await this.db.activity.upsert({
				where: { emailThreadId: thread.id },
				create: {
					type: ActivityType.EMAIL,
					subject: thread.subject ?? "(no subject)",
					body: (thread.messages[0]?.body ?? "").slice(0, 200) || null,
					occurredAt: thread.lastMessageAt,
					companyId,
					contactId,
					createdById: ownerId ?? (await this.firstUserId()),
					emailThreadId: thread.id,
					meta: { synced: true, source: "zoho-imap" },
				},
				update: { companyId, contactId },
			});
		}

		this.logger.log({
			message: "Unmatched threads linked to a new customer",
			companyId,
			contactId,
			email,
			count: threads.length,
		});
	}

	private async firstUserId(): Promise<string> {
		const user = await this.db.user.findFirst({
			select: { id: true },
			orderBy: { createdAt: "asc" },
		});
		return user?.id ?? "system";
	}

	async poolGroupOptions(id: string, userId: string) {
		return this.db.$transaction(
			async (tx) => {
				await requireCustomerAssignmentAccess(tx as Db, userId, id);
				const settings = await readCustomerDuplicateScope(tx);
				if (!settings.enabled)
					return {
						enabled: false,
						groups: [] as { id: string; name: string }[],
					};
				const company = await tx.company.findUniqueOrThrow({
					where: { id, poolState: "PRIVATE" },
					select: {
						ownerId: true,
						followingMembers: { select: { userId: true } },
					},
				});
				const people = [
					...new Set([
						...company.followingMembers.map((follower) => follower.userId),
						...(company.ownerId ? [company.ownerId] : []),
					]),
				];
				if (
					!people.length ||
					(await tx.user.count({
						where: {
							id: { in: people },
							disabledAt: null,
							members: { some: { organizationId: WORKSPACE_ID } },
						},
					})) !== people.length
				)
					return {
						enabled: true,
						groups: [] as { id: string; name: string }[],
					};
				const groups = await tx.customerPoolGroup.findMany({
					where: {
						AND: people.map((userId) => ({ members: { some: { userId } } })),
					},
					select: { id: true, name: true },
					orderBy: [{ name: "asc" }, { id: "asc" }],
				});
				return { enabled: true, groups };
			},
			{
				isolationLevel: PrismaNamespace.TransactionIsolationLevel.Serializable,
			},
		);
	}

	async update(
		id: string,
		input: CompanyUpdateInput,
		actingUserId?: string,
		monitor?: { id: string; fields: string[]; values?: Record<string, string> },
	) {
		let domainChanged = false;
		try {
			const result = await this.db.$transaction(
				async (tx) => {
					if (monitor && actingUserId) {
						const result = await readableCustomerMonitor(
							tx as Db,
							actingUserId,
						);
						const signal = result.signals.find(
							(row) =>
								row.id === monitor.id &&
								row.companyId === id &&
								row.category === "PROFILE_CHANGED",
						);
						const facts = await customerMonitorFacts(
							tx as Db,
							actingUserId,
							id,
							new Date(),
						);
						if (!signal || !facts || !result.run)
							throw new ConflictException(
								"监控结果或客户资料已变化，请刷新后重新检查",
							);
						const proposals = validateMonitorProposals(
							signal.proposals,
							facts.facts,
							result.run.checkedAt,
						);
						if (
							!monitor.fields.length ||
							new Set(monitor.fields).size !== monitor.fields.length ||
							monitor.fields.some(
								(field) => !proposals.some((row) => row.field === field),
							)
						)
							throw new ConflictException("请选择有效的更新字段");
						if (
							Object.keys(monitor.values ?? {}).some(
								(field) => !monitor.fields.includes(field),
							)
						)
							throw new ConflictException("编辑值必须属于所选更新字段");
						input = companyUpdateArgs.shape.data.parse(
							Object.fromEntries(
								proposals
									.filter((row) => monitor.fields.includes(row.field))
									.map((row) => [
										row.field,
										monitor.values?.[row.field] ?? row.proposedValue,
									]),
							),
						);
						await tx.customerMonitorSignal.update({
							where: { id: signal.id },
							data: { ignoredAt: new Date() },
						});
						await tx.accessAudit.create({
							data: {
								actorId: actingUserId,
								action: "customer_monitor.apply_fields",
								targetId: id,
								before: { signalId: signal.id, inputHash: signal.inputHash },
								after: {
									proposals: proposals.filter((row) =>
										monitor.fields.includes(row.field),
									),
									appliedValues: input,
									evidence: signal.evidence,
								},
							},
						});
					}
					await readCustomerDuplicateScope(tx);
					if (!(await customerTaskIsActive(tx, { companyId: id }, true)))
						throw new ConflictException("客户已进入回收箱，请先恢复后再编辑");
					if (actingUserId)
						await requireCustomerAssignmentAccess(tx as Db, actingUserId, id);
					if (actingUserId)
						await new AccessService(tx as Db).assert(
							actingUserId,
							"company",
							"update",
						);
					const snapshotSelect = {
						id: true,
						poolGroupId: true,
						poolGroup: { select: { name: true } },
						name: true,
						shortName: true,
						customerNumber: true,
						address: true,
						fax: true,
						phone: true,
						domain: true,
						country: true,
						city: true,
						website: true,
						industry: true,
						description: true,
						customerType: true,
						leadSource: true,
						additionalLeadSources: true,
						mainProductCategoryIds: true,
						customerStarRating: true,
						purchaseIntent: true,
						annualPurchaseBand: true,
						customFields: true,
						customerStage: { select: { id: true, name: true } },
						businessType: { select: { id: true, name: true } },
						owner: { select: { id: true, name: true } },
					} as const;
					const before = await tx.company.findUnique({
						where: { id, poolState: "PRIVATE" },
						select: snapshotSelect,
					});
					if (!before) throw new NotFoundException("客户不存在或已移入公海");
					const data: Prisma.CompanyUpdateInput = {};
					if (input.poolGroupId !== undefined) {
						const settings = await readCustomerDuplicateScope(tx);
						if (!settings.enabled)
							throw new ConflictException("请先启用公海分组");
						const selectedOwnerId =
							input.ownerId === undefined
								? (before.owner?.id ?? null)
								: input.ownerId;
						const groupId = selectedOwnerId
							? await resolveNewCustomerPoolGroup(tx, {
									ownerId:
										input.ownerId === undefined
											? (before.owner?.id ?? null)
											: input.ownerId,
									poolGroupId: input.poolGroupId,
								})
							: (
									await tx.customerPoolGroup.findUnique({
										where: { id: input.poolGroupId },
										select: { id: true },
									})
								)?.id;
						if (!groupId)
							throw new CustomerDuplicateScopeError("目标公海组已不存在");
						data.poolGroup = { connect: { id: groupId ?? input.poolGroupId } };
						if (groupId !== before.poolGroupId)
							data.poolVersion = { increment: 1 };
					}

					if (input.name !== undefined) data.name = input.name.trim();
					if (input.shortName !== undefined)
						data.shortName = blankToNull(input.shortName ?? "");
					if (input.customerNumber !== undefined)
						data.customerNumber = await reserveCustomerNumber(
							tx,
							input.customerNumber,
							false,
						);
					if (input.address !== undefined)
						data.address = blankToNull(input.address ?? "");
					if (input.fax !== undefined) data.fax = blankToNull(input.fax ?? "");
					if (input.website !== undefined)
						data.website = blankToNull(input.website);
					if (input.description !== undefined) {
						data.description = blankToNull(input.description);
					}
					if (input.industry !== undefined)
						data.industry = blankToNull(input.industry);
					if (input.customerType !== undefined)
						data.customerType = input.customerType;
					if (input.customerLevel !== undefined)
						data.customerLevel = blankToNull(input.customerLevel ?? "");
					if (input.customerStarRating !== undefined)
						data.customerStarRating = input.customerStarRating;
					if (input.businessTypeId !== undefined)
						data.businessType = input.businessTypeId
							? { connect: { id: input.businessTypeId } }
							: { disconnect: true };
					if (input.customerStageId !== undefined)
						data.customerStage = input.customerStageId
							? { connect: { id: input.customerStageId } }
							: { disconnect: true };
					if (
						input.leadSource !== undefined ||
						input.additionalLeadSources !== undefined
					) {
						const target =
							(input.customerType ?? before.customerType) === "LEAD"
								? "LEAD"
								: "CUSTOMER";
						const previous = [
							...(before.leadSource ? [before.leadSource] : []),
							...before.additionalLeadSources,
						];
						const primary =
							input.leadSource === undefined
								? before.leadSource
								: await resolveCustomerSourceValue(
										tx,
										input.leadSource,
										target,
										previous.find((value) => value === input.leadSource),
									);
						if (input.leadSource !== undefined) data.leadSource = primary;
						if (
							input.additionalLeadSources !== undefined ||
							before.additionalLeadSources.length
						) {
							data.additionalLeadSources = await resolveAdditionalLeadSources(
								tx,
								input.additionalLeadSources ??
									(primary ? before.additionalLeadSources : []),
								target,
								primary,
								previous,
							);
						}
					}
					if (input.productInterest !== undefined)
						data.productInterest = blankToNull(input.productInterest ?? "");
					if (input.mainProductCategoryIds !== undefined)
						data.mainProductCategoryIds = {
							set: requireCustomerMainProductSelection(
								input.mainProductCategoryIds,
							),
						};
					if (input.purchaseIntent !== undefined)
						data.purchaseIntent = input.purchaseIntent;
					if (input.annualPurchaseBand !== undefined)
						data.annualPurchaseBand = input.annualPurchaseBand;
					if (input.targetMarkets !== undefined)
						data.targetMarkets = blankToNull(input.targetMarkets ?? "");
					if (input.language !== undefined)
						data.language = blankToNull(input.language ?? "");
					if (input.timezone !== undefined)
						data.timezone = blankToNull(input.timezone ?? "");
					if (input.city !== undefined) data.city = blankToNull(input.city);
					if (input.stateCode !== undefined) {
						data.stateCode = blankToNull(input.stateCode);
					}
					if (input.country !== undefined) {
						data.country = blankToNull(input.country);
						data.countryCode =
							resolveCustomerImportCountry(input.country)?.iso2 ?? null;
					}
					if (input.phone !== undefined) data.phone = blankToNull(input.phone);
					if (input.email !== undefined) data.email = blankToNull(input.email);
					if (input.linkedinUrl !== undefined) {
						data.linkedinUrl = blankToNull(input.linkedinUrl);
					}
					if (input.ownerId !== undefined) {
						const ownerId = actingUserId
							? await resolveOwnerId(
									tx as Db,
									actingUserId,
									input.ownerId,
									"company",
									id,
								)
							: input.ownerId;
						if (ownerId && ownerId !== before.owner?.id)
							await assertCustomerCapacityAvailable(
								tx,
								ownerId,
								(await tx.customerFollower.count({
									where: { companyId: id, userId: ownerId },
								}))
									? 0
									: 1,
							);
						if (ownerId !== (before.owner?.id ?? null))
							data.followingVersion = { increment: 1 };
						data.owner = ownerId
							? { connect: { id: ownerId } }
							: { disconnect: true };
					}

					if (input.domain !== undefined) {
						const domain = normalizeDomain(input.domain);
						if (input.domain.trim() && !domain) {
							throw new BadRequestException(
								`"${input.domain}" is not a domain — try something like "stripe.com".`,
							);
						}
						data.domain = domain;
						if (before.domain !== domain) {
							data.enrichmentStatus = "PENDING";
							data.enrichmentError = null;
							data.iconUrl = null;
							data.iconDarkUrl = null;
							data.iconTone = null;
						}
					}

					if (input.customFields !== undefined) {
						const definitions = await tx.customerFieldDefinition.findMany({
							where: { editable: true },
							select: { id: true, name: true, type: true, required: true },
						});
						try {
							const merged = mergeCustomFieldValues(
								before.customFields,
								validateCustomFieldValues(definitions, input.customFields),
							);
							assertRequiredCustomFieldValues(definitions, merged);
							data.customFields = merged;
						} catch (error) {
							if (error instanceof CustomerFieldValueError)
								throw new BadRequestException(error.message);
							throw error;
						}
					}

					const updated = await tx.company.update({
						where: { id, poolState: "PRIVATE" },
						data,
						select: snapshotSelect,
					});
					if (
						input.ownerId !== undefined &&
						before.owner?.id !== updated.owner?.id
					) {
						if (before.owner?.id)
							await tx.customerFollower.deleteMany({
								where: { companyId: id, userId: before.owner.id },
							});
						if (updated.owner?.id)
							await tx.customerFollower.upsert({
								where: {
									companyId_userId: { companyId: id, userId: updated.owner.id },
								},
								create: {
									companyId: id,
									userId: updated.owner.id,
									grantedById: actingUserId ?? null,
								},
								update: {},
							});
					}
					const changes: z.infer<typeof customerHistoryChange>[] = [];
					if (before.poolGroupId !== updated.poolGroupId)
						changes.push({
							field: "poolGroup",
							before: before.poolGroup?.name ?? null,
							after: updated.poolGroup?.name ?? null,
						});
					if (input.poolGroupId !== undefined) {
						const followers = await tx.customerFollower.findMany({
							where: { companyId: id },
							select: { userId: true },
						});
						const people = [
							...new Set([
								...followers.map((follower) => follower.userId),
								...(updated.owner?.id ? [updated.owner.id] : []),
							]),
						];
						const validMembers = await tx.customerPoolGroupMember.count({
							where: {
								groupId: input.poolGroupId,
								userId: { in: people },
								user: {
									disabledAt: null,
									members: { some: { organizationId: WORKSPACE_ID } },
								},
							},
						});
						if (!people.length || validMembers !== people.length)
							throw new CustomerDuplicateScopeError(
								"客户负责人和全部跟进人必须属于目标公海组",
							);
						await assertStoredCustomerPoolOwnership(tx, id);
						if (before.poolGroupId !== updated.poolGroupId) {
							await assertStoredCustomerDuplicateAllowed(
								tx,
								id,
								input.duplicateConfirmation,
							);
							await tx.accessAudit.create({
								data: {
									actorId: actingUserId ?? "system",
									action: "customer_pool_group.customer_edit",
									targetId: id,
									before: { poolGroupId: before.poolGroupId },
									after: { poolGroupId: updated.poolGroupId },
								},
							});
						}
						if (actingUserId)
							await recordManualCustomerPoolSelection(
								tx,
								actingUserId,
								id,
								updated.poolGroupId,
							);
					}
					if (
						JSON.stringify(before.mainProductCategoryIds) !==
						JSON.stringify(updated.mainProductCategoryIds)
					)
						changes.push({
							field: "mainProductCategoryIds",
							before: before.mainProductCategoryIds,
							after: updated.mainProductCategoryIds,
							beforeProductPaths: customerMainProductIndex
								.resolveSelection(before.mainProductCategoryIds)
								.map((item) => item.path.join(" / ")),
							afterProductPaths: customerMainProductIndex
								.resolveSelection(updated.mainProductCategoryIds)
								.map((item) => item.path.join(" / ")),
						});
					for (const field of [
						"name",
						"country",
						"city",
						"website",
						"industry",
						"description",
						"shortName",
						"customerNumber",
						"address",
						"fax",
						"phone",
					] as const) {
						if (before[field] !== updated[field])
							changes.push({
								field,
								before: before[field],
								after: updated[field],
							});
					}
					if (before.customerStage?.id !== updated.customerStage?.id)
						changes.push({
							field: "stage",
							before: before.customerStage?.name ?? null,
							after: updated.customerStage?.name ?? null,
						});
					if (before.businessType?.id !== updated.businessType?.id)
						changes.push({
							field: "businessType",
							before: before.businessType?.name ?? null,
							after: updated.businessType?.name ?? null,
						});
					if (before.customerType !== updated.customerType)
						changes.push({
							field: "customerType",
							before: before.customerType,
							after: updated.customerType,
						});
					if (before.customerStarRating !== updated.customerStarRating)
						changes.push({
							field: "starRating",
							before:
								before.customerStarRating === null
									? null
									: String(before.customerStarRating),
							after:
								updated.customerStarRating === null
									? null
									: String(updated.customerStarRating),
						});
					if (
						before.leadSource !== updated.leadSource ||
						JSON.stringify(before.additionalLeadSources) !==
							JSON.stringify(updated.additionalLeadSources)
					)
						changes.push({
							field: "leadSource",
							before:
								[before.leadSource, ...before.additionalLeadSources]
									.filter(Boolean)
									.join("、") || null,
							after:
								[updated.leadSource, ...updated.additionalLeadSources]
									.filter(Boolean)
									.join("、") || null,
						});
					if (before.owner?.id !== updated.owner?.id)
						changes.push({
							field: "owner",
							before: before.owner?.name ?? null,
							after: updated.owner?.name ?? null,
						});
					for (const field of [
						"purchaseIntent",
						"annualPurchaseBand",
					] as const) {
						if (before[field] !== updated[field])
							changes.push({
								field,
								before: before[field],
								after: updated[field],
							});
					}
					if (
						input.customFields !== undefined &&
						JSON.stringify(before.customFields ?? null) !==
							JSON.stringify(updated.customFields ?? null)
					)
						await tx.accessAudit.create({
							data: {
								actorId: actingUserId ?? "system",
								action: "customer_field.values",
								targetId: id,
								before: before.customFields ?? PrismaNamespace.DbNull,
								after: updated.customFields ?? PrismaNamespace.DbNull,
							},
						});
					if (actingUserId && changes.length)
						await appendCustomerHistory(tx, {
							companyId: id,
							actorId: actingUserId,
							kind: "COMPANY_EDIT",
							changes,
						});
					domainChanged = data.enrichmentStatus === "PENDING";
					const duplicateFields: CustomerDuplicateField[] = [];
					for (const field of [
						"name",
						"shortName",
						"customerNumber",
						"address",
						"fax",
						"phone",
						"email",
					] as const)
						if (input[field] !== undefined) duplicateFields.push(field);
					if (input.domain !== undefined || input.website !== undefined)
						duplicateFields.push("website");
					if (input.linkedinUrl !== undefined)
						duplicateFields.push("socialPlatform");
					if (duplicateFields.length || input.customerType !== undefined)
						await assertStoredCustomerDuplicateAllowed(
							tx,
							id,
							input.duplicateConfirmation,
							input.customerType === undefined ? duplicateFields : undefined,
						);
					return { id: updated.id, name: updated.name, domain: updated.domain };
				},
				{
					isolationLevel:
						PrismaNamespace.TransactionIsolationLevel.Serializable,
				},
			);

			if (domainChanged) {
				await this.agent.companyCreated(
					id,
					"Domain changed — anything we knew was about a different company",
				);
				void this.favicon.backfill(id, result.domain);
			}

			return result;
		} catch (error) {
			throw this.translate(error, id);
		}
	}

	async delete(
		id: string,
		actingUserId?: string,
	): Promise<{ id: string; name: string }> {
		if (actingUserId) await assertCompanyAccess(this.db, actingUserId, id);
		let deleted: { targets: StampTargets; name: string };

		try {
			deleted = await this.db.$transaction(async (tx) => {
				const targets = await this.stamp.targetsOf(
					{ OR: [{ companyId: id }, { deal: { companyId: id } }] },
					tx,
				);

				await tx.agentTask.deleteMany({ where: { companyId: id } });

				const company = await tx.company.delete({
					where: { id },
					select: { name: true },
				});

				return { targets, name: company.name };
			});
		} catch (error) {
			throw this.translate(error, id);
		}

		await this.stamp.recomputeAfterDelete(deleted.targets, { companyId: id });

		this.logger.log({
			message: "Company deleted",
			companyId: id,
			name: deleted.name,
		});

		return { id, name: deleted.name };
	}

	async duplicates(userId?: string) {
		const rows = await this.db.company.findMany({
			where: { domain: { not: null } },
			select: {
				id: true,
				name: true,
				domain: true,
				_count: {
					select: {
						contacts: true,
						deals: true,
						emailThreads: { where: readableMailThreads(userId) },
					},
				},
			},
		});

		const groups = new Map<string, typeof rows>();
		for (const row of rows) {
			const root = rootDomain(row.domain);
			if (!root) continue;
			const members = groups.get(root) ?? [];
			members.push(row);
			groups.set(root, members);
		}

		return [...groups.entries()]
			.filter(([, members]) => members.length > 1)
			.map(([root, members]) => ({
				root,
				members: members
					.map((member) => ({
						id: member.id,
						name: member.name,
						domain: member.domain,
						contacts: member._count.contacts,
						deals: member._count.deals,
						threads: member._count.emailThreads,
						records:
							member._count.contacts +
							member._count.deals +
							member._count.emailThreads,
					}))
					.sort((a, b) => b.records - a.records),
			}))
			.sort((a, b) => b.members.length - a.members.length);
	}

	private async assertMergeAccess(
		database: Db,
		userId: string,
		keepId: string,
		mergeId: string,
	) {
		const access = new AccessService(database);
		await access.assert(userId, "company", "merge");
		const scope = await access.scope(userId, "company", "merge", true);
		if (
			(await database.company.count({
				where: { id: { in: [keepId, mergeId] }, AND: [scope] },
			})) !== 2
		)
			throw new ForbiddenException("没有合并所选客户的权限");
	}

	async mergePreview(keepId: string, mergeId: string, userId: string) {
		if (keepId === mergeId) throw new BadRequestException("请选择两个不同客户");
		const access = new AccessService(this.db);
		await access.assert(userId, "company", "read");
		const readScope = await access.scope(userId, "company", "read");
		await this.assertMergeAccess(this.db, userId, keepId, mergeId);
		const records = await this.db.company.findMany({
			where: {
				id: { in: [keepId, mergeId] },
				poolState: "PRIVATE",
				recycleEntry: { is: null },
				AND: [readScope],
			},
			include: {
				businessType: { select: { name: true } },
				customerStage: { select: { name: true } },
			},
		});
		const keep = records.find((record) => record.id === keepId);
		const source = records.find((record) => record.id === mergeId);
		if (!keep || !source) throw new NotFoundException("客户不存在或不可合并");
		const displayed = (
			record: (typeof records)[number],
			field: (typeof COMPANY_MERGE_FIELDS)[number],
		) => {
			if (field === "createdAt") return record.createdAt.toISOString();
			if (field === "mainProductCategoryIds")
				return (
					customerMainProductIndex
						.resolveSelection(record.mainProductCategoryIds)
						.map((entry) => entry.path.join(" / "))
						.join("; ") || null
				);
			if (field === "businessTypeId") return record.businessType?.name ?? null;
			if (field === "customerStageId")
				return record.customerStage?.name ?? null;
			return record[field];
		};
		return {
			keep: { id: keep.id, name: keep.name },
			merge: { id: source.id, name: source.name },
			expected: {
				keepUpdatedAt: keep.updatedAt,
				mergeUpdatedAt: source.updatedAt,
			},
			fields: COMPANY_MERGE_FIELDS.filter((field) =>
				field === "createdAt"
					? keep.createdAt.getTime() !== source.createdAt.getTime()
					: field === "mainProductCategoryIds"
						? JSON.stringify(keep[field]) !== JSON.stringify(source[field])
						: keep[field] !== source[field],
			).map((field) => ({
				field,
				keep: displayed(keep, field),
				merge: displayed(source, field),
				defaultSource:
					keep[field] === null ||
					(field === "mainProductCategoryIds" &&
						keep.mainProductCategoryIds.length === 0)
						? ("MERGE" as const)
						: ("KEEP" as const),
			})),
		};
	}

	private async mergeInTransaction(
		tx: Prisma.TransactionClient,
		keepId: string,
		mergeId: string,
		actingUserId: string,
		choices: CompanyMergeChoices,
	) {
		await readCustomerDuplicateScope(tx);
		for (const companyId of [keepId, mergeId].sort()) {
			if (!(await customerTaskIsActive(tx, { companyId }, true)))
				throw new ConflictException("客户已进入回收箱，请先恢复后再合并");
		}
		await assertCompanyAccess(tx as Db, actingUserId, keepId);
		await assertCompanyAccess(tx as Db, actingUserId, mergeId);
		await this.assertMergeAccess(tx as Db, actingUserId, keepId, mergeId);
		await tx.$queryRaw`
			SELECT id FROM company WHERE id IN (${keepId}, ${mergeId}) ORDER BY id FOR UPDATE
		`;

		const include = {
			enrichment: { select: { companyId: true } },
			followingMembers: { select: { userId: true } },
		} as const;
		const [keep, merge] = await Promise.all([
			tx.company.findUnique({ where: { id: keepId }, include }),
			tx.company.findUnique({ where: { id: mergeId }, include }),
		]);
		if (!keep) throw new NotFoundException(`No company with id ${keepId}.`);
		if (!merge) {
			throw new NotFoundException(`No company with id ${mergeId}.`);
		}
		if (
			choices.expected &&
			(keep.updatedAt.getTime() !== choices.expected.keepUpdatedAt.getTime() ||
				merge.updatedAt.getTime() !== choices.expected.mergeUpdatedAt.getTime())
		)
			throw new ConflictException("客户资料已变化，请重新核对合并字段");

		const shipmentLink = await tx.shipmentOrder.findFirst({
			where: { companyId: mergeId },
			select: { shipmentId: true },
		});
		if (shipmentLink) {
			if (keep.poolState !== "PRIVATE")
				throw new ConflictException("有出运关联的订单只能合并到私有客户");
			await tx.$executeRaw`SET CONSTRAINTS "shipmentOrder_orderId_companyId_fkey" DEFERRED`;
		}
		await tx.contact.updateMany({
			where: { companyId: mergeId },
			data: { companyId: keepId },
		});
		await tx.deal.updateMany({
			where: { companyId: mergeId },
			data: { companyId: keepId },
		});
		await tx.quotation.updateMany({
			where: { companyId: mergeId },
			data: { companyId: keepId, rowVersion: { increment: 1 } },
		});
		await tx.sample.updateMany({
			where: { companyId: mergeId },
			data: { companyId: keepId, rowVersion: { increment: 1 } },
		});
		await tx.salesOrder.updateMany({
			where: { companyId: mergeId, dealId: null },
			data: { companyId: keepId },
		});
		await tx.activity.updateMany({
			where: { companyId: mergeId },
			data: { companyId: keepId },
		});
		await tx.customerHistoryEvent.updateMany({
			where: { companyId: mergeId },
			data: { companyId: keepId },
		});
		await tx.emailThread.updateMany({
			where: { companyId: mergeId },
			data: { companyId: keepId },
		});
		await tx.calendarEvent.updateMany({
			where: { companyId: mergeId },
			data: { companyId: keepId },
		});
		await tx.agentConversation.updateMany({
			where: { companyId: mergeId },
			data: { companyId: keepId },
		});
		await tx.agentTask.updateMany({
			where: { companyId: mergeId },
			data: { companyId: keepId },
		});
		await tx.customerFollowTask.updateMany({
			where: { companyId: mergeId },
			data: { companyId: keepId, version: { increment: 1 } },
		});
		await tx.customerMailReplyTask.updateMany({
			where: { companyId: mergeId },
			data: { companyId: keepId, version: { increment: 1 } },
		});
		await tx.customerPoolEvent.updateMany({
			where: { companyId: mergeId },
			data: { companyId: keepId },
		});
		await tx.receipt.updateMany({
			where: { companyId: mergeId },
			data: { companyId: keepId, version: { increment: 1 } },
		});
		await tx.shipment.updateMany({
			where: { companyId: mergeId },
			data: { companyId: keepId, version: { increment: 1 } },
		});
		if (shipmentLink)
			await tx.$executeRaw`SET CONSTRAINTS "shipmentOrder_orderId_companyId_fkey" IMMEDIATE`;
		await tx.$executeRaw`
			DELETE FROM "customerTagAssignment" AS source
			USING "customerTagAssignment" AS target
			WHERE source."companyId" = ${mergeId} AND target."companyId" = ${keepId}
			AND source."tagId" = target."tagId"
		`;
		await tx.$executeRaw`
			UPDATE "customerTagAssignment" SET "companyId" = ${keepId}
			WHERE "companyId" = ${mergeId}
		`;
		await tx.customerFilingAdvice.updateMany({
			where: { companyId: mergeId },
			data: { companyId: keepId },
		});
		await tx.$executeRaw`
			DELETE FROM "customerMailTrailEntry" AS source
			USING "customerMailTrailEntry" AS target
			WHERE source."companyId" = ${mergeId} AND target."companyId" = ${keepId}
			AND source."userId" = target."userId" AND source."messageId" = target."messageId"
		`;
		await tx.customerMailTrailEntry.updateMany({
			where: { companyId: mergeId },
			data: { companyId: keepId },
		});
		await migrateCompanyDocuments(tx, keepId, mergeId);

		if (!keep.enrichment && merge.enrichment) {
			await tx.companyEnrichment.update({
				where: { companyId: mergeId },
				data: { companyId: keepId },
			});
		}

		const data: Prisma.CompanyUpdateInput = {};
		for (const field of COMPANY_MERGE_FIELDS) {
			if (
				field === "mainProductCategoryIds" ||
				field === "businessTypeId" ||
				field === "customerStageId"
			) {
				if (
					choices.fields?.some(
						(entry) => entry.field === field && entry.source === "MERGE",
					)
				) {
					if (field === "mainProductCategoryIds")
						data.mainProductCategoryIds = {
							set: requireCustomerMainProductSelection(
								merge.mainProductCategoryIds,
							),
						};
					if (field === "businessTypeId")
						data.businessType = merge.businessTypeId
							? { connect: { id: merge.businessTypeId } }
							: { disconnect: true };
					if (field === "customerStageId")
						data.customerStage = merge.customerStageId
							? { connect: { id: merge.customerStageId } }
							: { disconnect: true };
				}
				continue;
			}
			if (field === "createdAt") {
				if (
					choices.fields?.some(
						(entry) => entry.field === "createdAt" && entry.source === "MERGE",
					)
				)
					data.createdAt = merge.createdAt;
				continue;
			}
			const incoming = merge[field];
			const choice = choices.fields?.find((entry) => entry.field === field);
			if (
				choice?.source === "MERGE" ||
				(!choice && keep[field] === null && incoming !== null)
			) {
				(data as Record<string, string | null>)[field] = incoming;
			}
		}
		if (keep.customerType === "LEAD" && merge.customerType !== "LEAD") {
			data.customerType = merge.customerType;
		}
		const lastActivityAt =
			keep.lastActivityAt && merge.lastActivityAt
				? keep.lastActivityAt > merge.lastActivityAt
					? keep.lastActivityAt
					: merge.lastActivityAt
				: (keep.lastActivityAt ?? merge.lastActivityAt);
		data.lastActivityAt = lastActivityAt;

		await tx.company.update({
			where: { id: mergeId },
			data: { domain: null, primaryContactId: null },
		});
		if (keep.primaryContactId === null && merge.primaryContactId !== null) {
			data.primaryContact = { connect: { id: merge.primaryContactId } };
		}
		await tx.company.update({ where: { id: keepId }, data });
		const [remaining] = await tx.$queryRaw<{ found: boolean }[]>`
			SELECT EXISTS (
				SELECT 1 FROM contact WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM deal WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM "salesOrder" WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM activity WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM "customerHistoryEvent" WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM "emailThread" WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM "calendarEvent" WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM "agentConversation" WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM "agentTask" WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM "customerFollowTask" WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM "customerMailReplyTask" WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM "customerDocument" WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM "customerDocumentFolder" WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM "customerSchedule" WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM "customerPoolEvent" WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM receipt WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM shipment WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM "shipmentOrder" WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM "customerTagAssignment" WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM "customerFilingAdvice" WHERE "companyId" = ${mergeId}
				UNION ALL SELECT 1 FROM "customerMailTrailEntry" WHERE "companyId" = ${mergeId}
			) AS found
		`;
		if (!remaining || remaining.found)
			throw new ConflictException(
				"关联资料尚未完整迁移，合并已取消，请重新核对权限",
			);
		await tx.company.delete({ where: { id: mergeId } });
		const following = await carryMergeFollowers(tx, {
			keep,
			merges: [merge],
			finalCustomerType:
				keep.customerType === "LEAD" && merge.customerType !== "LEAD"
					? merge.customerType
					: keep.customerType,
			actorId: actingUserId,
			addFollowersToPoolGroup: choices.addFollowersToPoolGroup ?? true,
		});
		await tx.accessAudit.create({
			data: {
				actorId: actingUserId,
				action: "customer.merge",
				targetId: keepId,
				before: {
					keepId,
					mergeId,
					keepName: keep.name,
					mergeName: merge.name,
				},
				after: {
					keepId,
					mergedId: mergeId,
					fields: choices.fields ?? [],
					following,
				},
			},
		});
		await appendCustomerHistory(tx, {
			companyId: keepId,
			actorId: actingUserId,
			kind: "COMPANY_EDIT",
			changes: [
				{ field: "mergedCustomer", before: merge.name, after: keep.name },
			],
		});

		return { keepName: keep.name, mergedName: merge.name };
	}

	async mergeBatchPreview(
		rawInput: z.infer<typeof companyMergeBatchPreviewInput>,
		userId: string,
	) {
		const input = companyMergeBatchPreviewInput.parse(rawInput);
		const pairs = await Promise.all(
			input.mergeIds.map((mergeId) =>
				this.mergePreview(input.keepId, mergeId, userId),
			),
		);
		const first = pairs[0];
		if (!first) throw new BadRequestException("请选择合并客户");
		if (
			pairs.some(
				(pair) =>
					pair.expected.keepUpdatedAt.getTime() !==
					first.expected.keepUpdatedAt.getTime(),
			)
		)
			throw new ConflictException("主客户资料已变化，请重新读取");
		const fields = COMPANY_MERGE_FIELDS.flatMap((field) => {
			const reference = pairs
				.flatMap((pair) => pair.fields)
				.find((entry) => entry.field === field);
			if (!reference) return [];
			const values = [
				{ companyId: first.keep.id, value: reference.keep },
				...pairs.map((pair) => ({
					companyId: pair.merge.id,
					value:
						pair.fields.find((entry) => entry.field === field)?.merge ??
						(pair.fields.some((entry) => entry.field === field)
							? null
							: reference.keep),
				})),
			];
			const defaultSourceId =
				reference.keep === null
					? (values.find((entry) => entry.value !== null)?.companyId ??
						first.keep.id)
					: first.keep.id;
			return [{ field, values, defaultSourceId }];
		});
		const following = await this.db.$transaction(async (tx) => {
			const records = await tx.company.findMany({
				where: { id: { in: [input.keepId, ...input.mergeIds] } },
				select: {
					id: true,
					ownerId: true,
					customerType: true,
					poolGroupId: true,
					followingMembers: { select: { userId: true } },
				},
			});
			const keep = records.find((record) => record.id === input.keepId);
			const merges = input.mergeIds.flatMap((id) =>
				records.filter((record) => record.id === id),
			);
			if (!keep || merges.length !== input.mergeIds.length)
				throw new ConflictException("所选客户已变化，请重新读取");
			const plan = await planMergeFollowers(
				tx,
				keep,
				merges,
				keep.customerType === "LEAD"
					? (merges.find((record) => record.customerType !== "LEAD")
							?.customerType ?? "LEAD")
					: keep.customerType,
			);
			const users = await tx.user.findMany({
				where: { id: { in: plan.followers.map((entry) => entry.userId) } },
				select: { id: true, name: true },
			});
			return {
				groupCheck: plan.groupCheck,
				followers: plan.followers.map((entry) => ({
					...entry,
					name:
						users.find((user) => user.id === entry.userId)?.name ??
						entry.userId,
				})),
			};
		});
		return {
			keep: first.keep,
			following,
			companies: [first.keep, ...pairs.map((pair) => pair.merge)],
			expected: [
				{ companyId: first.keep.id, updatedAt: first.expected.keepUpdatedAt },
				...pairs.map((pair) => ({
					companyId: pair.merge.id,
					updatedAt: pair.expected.mergeUpdatedAt,
				})),
			],
			fields,
		};
	}

	async mergeBatch(
		rawInput: z.infer<typeof companyMergeBatchInput>,
		actingUserId: string,
	) {
		const input = companyMergeBatchInput.parse(rawInput);
		const ids = [input.keepId, ...input.mergeIds];
		return this.db
			.$transaction(
				async (tx) => {
					await readCustomerDuplicateScope(tx);
					for (const companyId of [...ids].sort()) {
						if (!(await customerTaskIsActive(tx, { companyId }, true)))
							throw new ConflictException("客户已进入回收箱，请先恢复后再合并");
						await assertCompanyAccess(tx as Db, actingUserId, companyId);
					}
					for (const mergeId of input.mergeIds)
						await this.assertMergeAccess(
							tx as Db,
							actingUserId,
							input.keepId,
							mergeId,
						);
					const records = await tx.company.findMany({
						where: { id: { in: ids }, poolState: "PRIVATE" },
					});
					if (records.length !== ids.length)
						throw new ConflictException("所选客户已变化");
					for (const expected of input.expected) {
						if (
							records
								.find((record) => record.id === expected.companyId)
								?.updatedAt.getTime() !== expected.updatedAt.getTime()
						)
							throw new ConflictException("客户资料已变化，请重新核对后合并");
					}
					const keep = records.find((record) => record.id === input.keepId);
					if (!keep) throw new NotFoundException("主客户不存在");
					const selectedSources = COMPANY_MERGE_FIELDS.map((field) => {
						const selected = input.fields.find(
							(entry) => entry.field === field,
						);
						if (selected) return selected;
						const empty =
							keep[field] === null ||
							(field === "mainProductCategoryIds" &&
								keep.mainProductCategoryIds.length === 0);
						const candidate = empty
							? input.mergeIds
									.map((id) => records.find((record) => record.id === id))
									.find(
										(record) =>
											record &&
											record[field] !== null &&
											(field !== "mainProductCategoryIds" ||
												record.mainProductCategoryIds.length > 0),
									)
							: null;
						return { field, sourceId: candidate?.id ?? keep.id };
					});
					const merged = [];
					for (const mergeId of input.mergeIds) {
						const result = await this.mergeInTransaction(
							tx,
							input.keepId,
							mergeId,
							actingUserId,
							{
								fields: selectedSources.map((entry) => ({
									field: entry.field,
									source: entry.sourceId === mergeId ? "MERGE" : "KEEP",
								})),
								addFollowersToPoolGroup: input.addFollowersToPoolGroup,
							},
						);
						merged.push({ id: mergeId, name: result.mergedName });
					}
					return { id: keep.id, name: keep.name, merged };
				},
				{
					isolationLevel:
						PrismaNamespace.TransactionIsolationLevel.Serializable,
					timeout: 30_000,
				},
			)
			.catch((error: unknown) => {
				if (isTransactionWriteConflict(error))
					throw new ConflictException("客户资料或权限已变化，请重新核对后合并");
				throw error;
			});
	}

	async merge(
		keepId: string,
		mergeId: string,
		actingUserId: string,
		choices: CompanyMergeChoices = {},
	) {
		if (keepId === mergeId) {
			throw new BadRequestException("Choose two different companies to merge.");
		}
		await assertCompanyAccess(this.db, actingUserId, keepId);
		await assertCompanyAccess(this.db, actingUserId, mergeId);
		await this.assertMergeAccess(this.db, actingUserId, keepId, mergeId);

		const result = await this.db
			.$transaction(
				(tx) =>
					this.mergeInTransaction(tx, keepId, mergeId, actingUserId, choices),
				{
					isolationLevel:
						PrismaNamespace.TransactionIsolationLevel.Serializable,
				},
			)
			.catch((error: unknown) => {
				if (isTransactionWriteConflict(error))
					throw new ConflictException("客户资料或权限已变化，请重新核对后合并");
				throw error;
			});

		this.logger.log({
			message: "Company merged",
			keepId,
			mergeId,
			mergedName: result.mergedName,
		});

		return { id: keepId, name: result.keepName, merged: result.mergedName };
	}

	async enrich(
		id: string,
		actingUserId?: string,
	): Promise<{ id: string; queued: boolean }> {
		if (actingUserId) await assertCompanyAccess(this.db, actingUserId, id);
		const company = await this.db.company.findUnique({
			where: { id },
			select: { id: true },
		});

		if (!company) {
			throw new NotFoundException(`No company with id ${id}.`);
		}

		await this.db.$transaction(async (tx) => {
			if (!(await customerTaskIsActive(tx, { companyId: id }, true)))
				throw new ConflictException("客户已进入回收箱，请先恢复后再补全信息");
			if (actingUserId) await assertCompanyAccess(tx as Db, actingUserId, id);
			await tx.company.update({
				where: { id },
				data: { enrichmentStatus: "PENDING", enrichmentError: null },
			});
		});
		await this.agent.companyRequested(id, "A rep asked for a fresh look");

		return { id, queued: true };
	}

	async research(id: string, actingUserId: string) {
		await assertCompanyAccess(this.db, actingUserId, id);
		const company = await this.db.$transaction(async (tx) => {
			if (!(await customerTaskIsActive(tx, { companyId: id }, true)))
				throw new ConflictException("客户已进入回收箱，请先恢复后再研究");
			await assertCompanyAccess(tx as Db, actingUserId, id);
			return tx.company.findUnique({
				where: { id },
				select: { id: true, domain: true },
			});
		});

		if (!company) {
			throw new NotFoundException(`No company with id ${id}.`);
		}

		if (!company.domain) {
			throw new BadRequestException(
				"There is nothing to read without a domain — add one first.",
			);
		}

		await this.agent.companyRequested(
			id,
			`Briefing requested by a rep (${actingUserId})`,
		);

		return { ok: true as const, queued: true as const };
	}

	async setPrimaryContact(
		companyId: string,
		contactId: string | null,
		actingUserId?: string,
	) {
		if (actingUserId) {
			await assertCompanyAccess(this.db, actingUserId, companyId);
			if (contactId) {
				await assertContactAccess(this.db, actingUserId, contactId);
			}
		}
		if (contactId) {
			const contact = await this.db.contact.findUnique({
				where: { id: contactId },
				select: { companyId: true },
			});
			if (!contact) {
				throw new NotFoundException(`No contact with id ${contactId}.`);
			}
			if (contact.companyId !== companyId) {
				throw new BadRequestException(
					"That contact does not work at this company.",
				);
			}
		}

		try {
			return await this.db.$transaction(async (tx) => {
				if (!(await customerTaskIsActive(tx, { companyId }, true)))
					throw new ConflictException(
						"客户已进入回收箱，请先恢复后再设置主联系人",
					);
				if (actingUserId)
					await assertCompanyAccess(tx as Db, actingUserId, companyId);
				if (contactId) {
					if (actingUserId)
						await assertContactAccess(tx as Db, actingUserId, contactId);
					const contact = await tx.contact.findUnique({
						where: { id: contactId },
						select: { companyId: true },
					});
					if (!contact)
						throw new NotFoundException(`No contact with id ${contactId}.`);
					if (contact.companyId !== companyId)
						throw new BadRequestException(
							"That contact does not work at this company.",
						);
				}
				return tx.company.update({
					where: { id: companyId },
					data: { primaryContactId: contactId },
					select: { id: true, primaryContactId: true },
				});
			});
		} catch (error) {
			throw this.translate(error, companyId);
		}
	}

	private searchFilter(q: string): Prisma.CompanyWhereInput {
		const term = q.trim();
		if (!term) return {};

		return {
			OR: readableFieldSearch<Prisma.CompanyWhereInput>(
				"Company",
				[
					{ name: { contains: term, mode: "insensitive" } },
					{ domain: { contains: term, mode: "insensitive" } },
				],
				currentAccess()?.fieldAccess,
				currentAccess()?.fieldObject,
			),
		};
	}

	private buildWhere(
		input: CompanyListInput,
		userId?: string,
	): Promise<Prisma.CompanyWhereInput> {
		return customerResolvedListFilterWhere(
			this.db,
			input,
			userId ?? currentAccess()?.userId,
		);
	}

	private async facetCounts(
		input: CompanyListInput,
		userId?: string,
		now = new Date(),
		segmentWhere?: Prisma.CompanyWhereInput,
	) {
		const where = {
			AND: [
				...(segmentWhere ? [segmentWhere] : []),
				this.searchFilter(input.q),
				...(input.criteria
					? [
							customerCriteriaWhere(input.criteria, {
								userId: userId ?? currentAccess()?.userId,
								tagWhere: () => ({
									is: customerTagReadScope(userId ?? currentAccess()?.userId),
								}),
							}),
						]
					: []),
				companyListScope(input.scope, userId),
				...([contactWindowWhere(input.contactWindow, userId, now)].filter(
					Boolean,
				) as Prisma.CompanyWhereInput[]),
			],
		};
		const visibleTag = {
			is: customerTagReadScope(userId ?? currentAccess()?.userId),
		};
		const [tags, untagged] = await Promise.all([
			this.db.customerTagAssignment.groupBy({
				by: ["tagId"],
				where: { company: { is: where }, tag: visibleTag },
				_count: { _all: true },
			}),
			this.db.company.count({
				where: {
					AND: [where, { customerTags: { none: { tag: visibleTag } } }],
				},
			}),
		]);
		const [groups, ungrouped] = await Promise.all([
			this.db.customerGroupMembership.groupBy({
				by: ["groupId"],
				where: { company: { is: where } },
				_count: { _all: true },
			}),
			this.db.company.count({
				where: { AND: [where, { customerGroups: { none: {} } }] },
			}),
		]);

		const [
			owners,
			industries,
			customerTypes,
			businessTypes,
			customerStages,
			customerRatings,
			enrichment,
			sources,
			leadSources,
			additionalSources,
			countries,
			countryRegions,
			recentContacts,
		] = await Promise.all([
			this.db.company.groupBy({
				by: ["ownerId"],
				where,
				_count: { _all: true },
			}),
			this.db.company.groupBy({
				by: ["industry"],
				where,
				_count: { _all: true },
			}),
			this.db.company.groupBy({
				by: ["customerType"],
				where,
				_count: { _all: true },
			}),
			this.db.company.groupBy({
				by: ["businessTypeId"],
				where,
				_count: { _all: true },
			}),
			this.db.company.groupBy({
				by: ["customerStageId"],
				where,
				_count: { _all: true },
			}),
			this.db.company.groupBy({
				by: ["customerStarRating"],
				where,
				_count: { _all: true },
			}),
			this.db.company.groupBy({
				by: ["enrichmentStatus"],
				where,
				_count: { _all: true },
			}),
			this.db.company.groupBy({
				by: ["source"],
				where,
				_count: { _all: true },
			}),
			this.db.company.groupBy({
				by: ["leadSource"],
				where,
				_count: { _all: true },
			}),
			this.db.company.groupBy({
				by: ["additionalLeadSources"],
				where: { AND: [where, { additionalLeadSources: { isEmpty: false } }] },
				_count: { _all: true },
			}),
			this.db.company.groupBy({
				by: ["country"],
				where,
				_count: { _all: true },
			}),
			this.db.company.groupBy({
				by: ["country", "countryCode"],
				where,
				_count: { _all: true },
			}),
			this.recentContactCount(where, userId, now),
		]);
		const continents = Object.fromEntries(
			CUSTOMER_CONTINENTS.map((continent) => [continent, 0]),
		);
		const leadSourceCounts = new Map(
			Object.entries(countsByKey(leadSources, "leadSource")),
		);
		for (const row of additionalSources)
			for (const source of row.additionalLeadSources)
				leadSourceCounts.set(
					source,
					(leadSourceCounts.get(source) ?? 0) + row._count._all,
				);
		for (const row of countryRegions) {
			const continent = customerCountryContinent(row.countryCode, row.country);
			if (continent)
				continents[continent] = (continents[continent] ?? 0) + row._count._all;
		}

		return {
			owner: countsByKey(owners, "ownerId", FACET_UNASSIGNED),
			industry: countsByKey(industries, "industry"),
			country: countsByKey(countries, "country"),
			continent: continents,
			contactWindow: { last7days: recentContacts },
			customerType: countsByKey(customerTypes, "customerType"),
			businessType: countsByKey(
				businessTypes,
				"businessTypeId",
				FACET_UNASSIGNED,
			),
			customerStage: countsByKey(
				customerStages,
				"customerStageId",
				FACET_UNASSIGNED,
			),
			rating: Object.fromEntries(
				customerRatings.map((row) => [
					row.customerStarRating == null
						? FACET_UNASSIGNED
						: String(row.customerStarRating),
					row._count._all,
				]),
			),
			enrichment: countsByKey(enrichment, "enrichmentStatus"),
			source: countsByKey(sources, "source"),
			leadSource: Object.fromEntries(leadSourceCounts),
			tag: { ...countsByKey(tags, "tagId"), [FACET_UNASSIGNED]: untagged },
			group: {
				...countsByKey(groups, "groupId"),
				[FACET_UNASSIGNED]: ungrouped,
			},
		};
	}

	private async recentContactCount(
		where: Prisma.CompanyWhereInput,
		userId: string | undefined,
		now: Date,
	) {
		const candidates = await this.db.company.findMany({
			where,
			select: { id: true },
			take: 1001,
		});
		if (!candidates.length) return 0;
		return this.db.company.count({
			where: {
				AND: [
					where,
					...(candidates.length <= 1000
						? [{ id: { in: candidates.map((row) => row.id) } }]
						: []),
					companyRecentContactWhere(userId, now),
				],
			},
		});
	}

	private translate(error: unknown, id: string): unknown {
		if (error instanceof CustomerDuplicateScopeError)
			return new ConflictException(error.message);
		if (error instanceof CustomerDuplicateRejectedError)
			return new ConflictException({
				message: error.message,
				duplicate: error.decision,
			});
		if (error instanceof CustomerNumberExhaustedError)
			return new BadRequestException(error.message);
		if (error instanceof CustomerCapacityExceededError)
			return new ConflictException(error.message);
		if (isTransactionWriteConflict(error))
			return new ConflictException("客户已变化，请重新加载后重试");
		if (error instanceof PrismaNamespace.PrismaClientKnownRequestError) {
			if (error.code === "P2025") {
				return new NotFoundException(`No company with id ${id}.`);
			}
			if (error.code === "P2002") {
				return new ConflictException(
					"Another company already uses that domain.",
				);
			}
		}
		return error;
	}
}
