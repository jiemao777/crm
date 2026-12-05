import type { EnrichmentStatus, Prisma, RecordSource } from "@crm/db";
import { customerCountryFilterValues } from "@crm/db/customer-country-regions";
import { readableFieldSearch } from "@crm/db/customer-field-database";
import { BadRequestException } from "@nestjs/common";
import { currentAccess } from "../access/access-context";
import { FACET_ALL, FACET_UNASSIGNED, ownerFilter } from "../trpc/list-input";
import type { CompanyListInput } from "./companies.contracts";
import { customerCriteriaWhere } from "./customer-criteria-query";
import { customerTagReadScope } from "./customer-tags.logic";

const MODE = "insensitive" as const;

export function customerListFilterWhere(
	input: CompanyListInput,
	userId?: string,
): Prisma.CompanyWhereInput {
	const where: Prisma.CompanyWhereInput = {
		...(input.q.trim()
			? {
					OR: readableFieldSearch<Prisma.CompanyWhereInput>(
						"Company",
						[
							{
								name: { contains: input.q.trim(), mode: MODE },
							},
							{
								domain: {
									contains: input.q.trim(),
									mode: MODE,
								},
							},
						],
						currentAccess()?.fieldAccess,
						currentAccess()?.fieldObject,
					),
				}
			: {}),
		...ownerFilter(input.owner),
	};

	if (input.industry !== FACET_ALL) {
		where.industry = input.industry;
	}
	if (input.country !== FACET_ALL) {
		const countries = customerCountryFilterValues(input.country);
		where.AND = [
			{
				OR: [
					{ country: { in: countries, mode: MODE } },
					{ countryCode: { in: countries, mode: MODE } },
				],
			},
		];
	}

	if (input.customerType !== FACET_ALL) {
		where.customerType = input.customerType as
			| "LEAD"
			| "BUYER"
			| "DISTRIBUTOR"
			| "AGENT"
			| "CUSTOMER";
	}
	if (input.businessType !== FACET_ALL)
		where.businessTypeId =
			input.businessType === FACET_UNASSIGNED ? null : input.businessType;
	if (input.customerStage !== FACET_ALL)
		where.customerStageId =
			input.customerStage === FACET_UNASSIGNED ? null : input.customerStage;
	if (input.rating !== FACET_ALL) {
		where.customerStarRating =
			input.rating === FACET_UNASSIGNED ? null : Number(input.rating);
	}

	if (input.enrichment !== FACET_ALL) {
		where.enrichmentStatus = input.enrichment as EnrichmentStatus;
	}

	if (input.source !== FACET_ALL) {
		where.source = input.source as RecordSource;
	}
	if (input.group !== FACET_ALL) {
		where.customerGroups =
			input.group === FACET_UNASSIGNED
				? { none: {} }
				: { some: { groupId: input.group } };
	}

	if (input.tag !== FACET_ALL) {
		const tag = {
			is: customerTagReadScope(userId),
		};
		where.customerTags =
			input.tag === FACET_UNASSIGNED
				? { none: { tag } }
				: { some: { tagId: input.tag, tag } };
	}

	const extra: Prisma.CompanyWhereInput[] = [];
	if (input.leadSource !== FACET_ALL)
		extra.push({
			OR: [
				{ leadSource: input.leadSource },
				{ additionalLeadSources: { has: input.leadSource } },
			],
		});
	const name = input.name?.trim() ?? "";
	if (name) {
		const tokens = name.split(/\s+/).filter(Boolean);
		extra.push(
			tokens.length > 1
				? {
						AND: tokens.map((token) => ({
							name: { contains: token, mode: MODE },
						})),
					}
				: { name: { contains: name, mode: MODE } },
		);
	}
	const email = input.email?.trim() ?? "";
	if (email)
		extra.push({
			OR: [
				{ email: { contains: email, mode: MODE } },
				{ contacts: { some: { email: { contains: email, mode: MODE } } } },
			],
		});
	if (input.following !== FACET_ALL) {
		if (!userId) throw new BadRequestException("关注状态筛选需要当前用户身份");
		extra.push({
			customerFollows:
				input.following === "true"
					? { some: { userId } }
					: { none: { userId } },
		});
	}

	const base = input.criteria
		? {
				AND: [
					where,
					customerCriteriaWhere(input.criteria, {
						userId,
						tagWhere: () => ({ is: customerTagReadScope(userId) }),
					}),
				],
			}
		: where;
	return extra.length ? { AND: [base, ...extra] } : base;
}
