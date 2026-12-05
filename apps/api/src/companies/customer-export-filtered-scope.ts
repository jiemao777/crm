import type { Db, Prisma } from "@crm/db";
import { readableFieldSearch } from "@crm/db/customer-field-database";
import { NotFoundException } from "@nestjs/common";
import type { z } from "zod";
import { currentAccess } from "../access/access-context";
import { companyListInput } from "./companies.contracts";
import { companyListScope } from "./company-list-scope";
import { contactWindowWhere } from "./contact-window";
import { customerResolvedListFilterWhere } from "./customer-continent-filter";
import type { customerExportFilters } from "./customer-export-jobs.contracts";
import { customerSegmentFilters } from "./customer-segments.contracts";
import { customerSpecialView } from "./customer-special-view";
import { customerTagReadScope } from "./customer-tags.logic";

export async function customerExportFilteredScope(
	db: Db,
	userId: string,
	raw: z.output<typeof customerExportFilters>,
) {
	const input = companyListInput.parse(
		raw.keywordMode ? { ...raw, q: "" } : raw,
	);
	const now = new Date();
	if (
		raw.tagMatch &&
		(await db.customerTag.count({
			where: {
				AND: [{ id: { in: raw.tagMatch.ids } }, customerTagReadScope(userId)],
			},
		})) !== raw.tagMatch.ids.length
	)
		throw new NotFoundException("所选标签不存在或不可读取");
	const filters: Prisma.CompanyWhereInput[] = [
		(await customerSpecialView(db, input, userId)).where,
		await customerResolvedListFilterWhere(db, input, userId),
		companyListScope(input.scope, userId),
	];
	if (raw.keywordMode && raw.q.trim()) {
		const context = currentAccess();
		const words =
			raw.keywordMode === "words" ? raw.q.trim().split(/\s+/) : [raw.q.trim()];
		const operation = raw.keywordMode === "prefix" ? "startsWith" : "contains";
		for (const word of words) {
			const value = {
				[operation]: word.replace(/[\\%_]/g, "\\$&"),
				mode: "insensitive" as const,
			};
			const contactScope = context?.scopes.Contact ?? {};
			filters.push({
				OR: readableFieldSearch<Prisma.CompanyWhereInput>(
					"Company",
					[
						{ name: value },
						{ customerNumber: value },
						{ domain: value },
						{ email: value },
						...(
							[
								"firstName",
								"lastName",
								"nickname",
								"email",
								"linkedinUrl",
								"twitterUrl",
								"facebookUrl",
								"githubUrl",
							] as const
						).map((key) => ({
							contacts: { some: { AND: [contactScope, { [key]: value }] } },
						})),
					],
					context?.fieldAccess,
					context?.fieldObject,
				),
			});
		}
	}
	if (raw.mainProductIds?.length)
		filters.push({ mainProductCategoryIds: { hasSome: raw.mainProductIds } });
	if (raw.purchaseIntents?.length)
		filters.push({ purchaseIntent: { in: raw.purchaseIntents } });
	if (raw.annualPurchaseBands?.length)
		filters.push({ annualPurchaseBand: { in: raw.annualPurchaseBands } });
	if (raw.createdAt?.from || raw.createdAt?.before)
		filters.push({
			createdAt: {
				...(raw.createdAt.from ? { gte: new Date(raw.createdAt.from) } : {}),
				...(raw.createdAt.before ? { lt: new Date(raw.createdAt.before) } : {}),
			},
		});
	if (raw.updatedAt?.from || raw.updatedAt?.before)
		filters.push({
			updatedAt: {
				...(raw.updatedAt.from ? { gte: new Date(raw.updatedAt.from) } : {}),
				...(raw.updatedAt.before ? { lt: new Date(raw.updatedAt.before) } : {}),
			},
		});
	if (raw.tagMatch) {
		const conditions = raw.tagMatch.ids.map((tagId) => ({
			customerTags: {
				some: { tagId, tag: { is: customerTagReadScope(userId) } },
			},
		}));
		filters.push(
			raw.tagMatch.mode === "any"
				? { OR: conditions }
				: raw.tagMatch.mode === "all"
					? { AND: conditions }
					: { NOT: { AND: conditions } },
		);
	}
	if (raw.ownerIds?.length || raw.includeUnassignedOwner)
		filters.push({
			OR: [
				...(raw.ownerIds?.length ? [{ ownerId: { in: raw.ownerIds } }] : []),
				...(raw.includeUnassignedOwner ? [{ ownerId: null }] : []),
			],
		});
	const recent = contactWindowWhere(input.contactWindow, userId, now);
	if (recent) filters.push(recent);
	if (raw.starRatings?.length || raw.includeUnrated) {
		filters.push({
			OR: [
				...(raw.starRatings?.length
					? [{ customerStarRating: { in: raw.starRatings } }]
					: []),
				...(raw.includeUnrated ? [{ customerStarRating: null }] : []),
			],
		});
	}
	if (input.segment !== "all") {
		const segment = await db.customerSegment.findFirst({
			where: { id: input.segment, userId },
			select: { filters: true },
		});
		if (!segment) throw new NotFoundException("客群不存在或不可读取");
		const saved = companyListInput.parse(
			customerSegmentFilters.parse(segment.filters),
		);
		filters.push(
			await customerResolvedListFilterWhere(db, saved, userId),
			companyListScope(saved.scope, userId),
		);
		const segmentRecent = contactWindowWhere(saved.contactWindow, userId, now);
		if (segmentRecent) filters.push(segmentRecent);
	}
	return { AND: filters };
}
