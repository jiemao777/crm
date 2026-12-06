import { ActivityType, type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import {
	customerActivityMailTrailBoundary,
	customerActivityNonFollowerMail,
} from "@crm/db/customer-activity-mail";
import {
	assertStoredCustomerDuplicateAllowed,
	CustomerDuplicateRejectedError,
	CustomerDuplicateScopeError,
	readCustomerDuplicateScope,
} from "@crm/db/customer-duplicate-check";
import type { CustomerDuplicateField } from "@crm/db/customer-duplicate-policy";
import {
	readableMailActivities,
	readableMailMessages,
} from "@crm/db/mail-access";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	ConflictException,
	ForbiddenException,
	Inject,
	NotFoundException,
} from "@nestjs/common";
import {
	Ctx,
	Input,
	Mutation,
	Query,
	Router,
	UseMiddlewares,
} from "nestjs-trpc";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { currentAccess, withAccess } from "../access/access-context";
import { InjectDatabase } from "../database/database.constants";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import { companyContactDates } from "./company-contact-dates";
import {
	customerDocumentListInput,
	customerDocumentMoveInput,
	customerDocumentSelectionInput,
} from "./customer-documents.contracts";
import { CustomerDocumentsService } from "./customer-documents.service";
import { customerGroupMoveInput } from "./customer-groups.contracts";
import { CustomerGroupsService } from "./customer-groups.service";
import {
	appendCustomerHistory,
	customerCompanyHistoryChanges,
	customerContactHistoryChanges,
} from "./customer-history";
import {
	importedHistoryWhere,
	importedPoolDateUnknown,
} from "./customer-imported-history";
import {
	customerPoolChangesInput,
	customerPoolContactsInput,
	customerPoolDetailInput,
	customerPoolFollowInput,
	customerPoolFollowupsInput,
	customerPoolHistoryInput,
	customerPoolListInput,
	customerPoolMailInput,
	customerPoolProfileUpdateInput,
	customerPoolTimelineInput,
} from "./customer-pool.contracts";
import {
	requireCustomerPoolProfileWrite,
	requireCustomerPoolRead,
} from "./customer-pool-access";
import {
	customerPoolRecentContactWhere,
	customerPoolRecentInquiryWhere,
} from "./customer-pool-recent-contact";
import {
	customerTimelineBoundary,
	customerTimelinePage,
} from "./customer-timeline";

@Router({ alias: "customerPool" })
@UseMiddlewares(AuthMiddleware)
export class CustomerPoolRouter {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(CustomerDocumentsService)
		private readonly documents: CustomerDocumentsService = new CustomerDocumentsService(
			db,
		),
		@Inject(CustomerGroupsService)
		private readonly groups: CustomerGroupsService = new CustomerGroupsService(
			db,
			new AccessService(db),
		),
	) {}

	@Query()
	groupOptions(@Ctx() ctx: AuthedTrpcContext) {
		return this.groups.poolOptions(ctx.user.id);
	}

	@Mutation({ input: customerPoolProfileUpdateInput })
	updateProfile(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.infer<typeof customerPoolProfileUpdateInput>,
	) {
		const input = customerPoolProfileUpdateInput.parse(raw);
		return this.db
			.$transaction(
				async (tx) => {
					await requireCustomerPoolProfileWrite(tx as Db, ctx.user.id);
					await readCustomerDuplicateScope(tx);
					const before = await tx.company.findFirst({
						where: { id: input.companyId, poolState: "PUBLIC" },
					});
					if (!before)
						throw new NotFoundException("公海客户不存在或已移出公海");
					if (
						before.poolVersion !== input.version ||
						before.updatedAt.toISOString() !==
							new Date(input.expectedUpdatedAt).toISOString()
					)
						throw new ConflictException("客户资料已变化，请刷新后重试");
					const data = Object.fromEntries(
						Object.entries(input.data).map(([key, value]) => [
							key,
							typeof value === "string" ? value.trim() || null : value,
						]),
					);
					const saved = await tx.company.updateMany({
						where: {
							id: before.id,
							poolState: "PUBLIC",
							poolVersion: input.version,
							updatedAt: before.updatedAt,
						},
						data,
					});
					if (saved.count !== 1)
						throw new ConflictException("客户资料已变化，请刷新后重试");
					const keys = Object.keys(input.data) as (keyof typeof input.data)[];
					const duplicateFields: CustomerDuplicateField[] = [];
					for (const field of [
						"name",
						"shortName",
						"address",
						"fax",
						"phone",
						"email",
						"website",
					] as const)
						if (input.data[field] !== undefined) duplicateFields.push(field);
					if (input.data.linkedinUrl !== undefined)
						duplicateFields.push("socialPlatform");
					if (duplicateFields.length)
						await assertStoredCustomerDuplicateAllowed(
							tx,
							before.id,
							input.duplicateConfirmation,
							duplicateFields,
						);
					const changes = keys.flatMap((field) => {
						const after = input.data[field]?.trim() || null;
						return before[field] === after
							? []
							: [{ field, before: before[field], after }];
					});
					if (changes.length)
						await appendCustomerHistory(tx, {
							companyId: before.id,
							actorId: ctx.user.id,
							kind: "COMPANY_EDIT",
							changes,
						});
					await tx.accessAudit.create({
						data: {
							actorId: ctx.user.id,
							action: "customer_pool.profile_edit",
							targetId: before.id,
							before: Object.fromEntries(keys.map((key) => [key, before[key]])),
							after: data,
						},
					});
					return { companyId: before.id };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			)
			.catch((error: unknown) => {
				if (error instanceof CustomerDuplicateRejectedError)
					throw new ConflictException({
						message: error.message,
						duplicate: error.decision,
					});
				if (error instanceof CustomerDuplicateScopeError)
					throw new ConflictException(error.message);
				if (isTransactionWriteConflict(error))
					throw new ConflictException("客户资料已变化，请刷新后重试");
				throw error;
			});
	}

	@Query({ input: customerPoolDetailInput })
	composeRecipient(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.infer<typeof customerPoolDetailInput>,
	) {
		const input = customerPoolDetailInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const permission = await this.authorize(tx, ctx.user.id);
				const company = await tx.company.findFirst({
					where: { id: input.companyId, poolState: "PUBLIC" },
					select: { id: true, primaryContactId: true },
				});
				if (!company) throw new NotFoundException("公海客户不存在或已移出公海");
				const settings = await tx.customerPoolSettings.findUnique({
					where: { id: WORKSPACE_ID },
					select: { showContactsInPool: true },
				});
				if (
					!settings?.showContactsInPool ||
					(permission.enabled &&
						!grantScopes(permission.grants, "contact", "read").includes("all"))
				)
					return null;
				const where: Prisma.ContactWhereInput = {
					companyId: company.id,
					company: { is: { id: company.id, poolState: "PUBLIC" } },
					AND: [{ email: { not: null } }, { email: { not: "" } }],
				};
				const load = async () => {
					const select = {
						email: true,
						firstName: true,
						lastName: true,
						nickname: true,
					} as const;
					const primary = company.primaryContactId
						? await tx.contact.findFirst({
								where: { ...where, id: company.primaryContactId },
								select,
							})
						: null;
					return (
						primary ??
						tx.contact.findFirst({
							where,
							select,
							orderBy: [
								{ firstName: "asc" },
								{ lastName: "asc" },
								{ id: "asc" },
							],
						})
					);
				};
				const inherited = currentAccess();
				return inherited
					? withAccess(
							{ ...inherited, scopes: { ...inherited.scopes, Contact: where } },
							load,
						)
					: load();
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	@Mutation({ input: customerGroupMoveInput })
	moveGroups(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerGroupMoveInput>,
	) {
		return this.groups.move(ctx.user.id, input, true);
	}

	@Query({ input: customerDocumentListInput })
	documentList(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerDocumentListInput>,
	) {
		return this.documents.list(ctx.user.id, input, true);
	}

	@Mutation({ input: customerDocumentMoveInput })
	documentMove(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerDocumentMoveInput>,
	) {
		return this.documents.move(ctx.user.id, input, true);
	}

	@Query({ input: customerDocumentSelectionInput })
	documentSelection(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerDocumentSelectionInput>,
	) {
		return this.documents.selection(ctx.user.id, input, true);
	}

	private async authorize(tx: Prisma.TransactionClient, userId: string) {
		return requireCustomerPoolRead(tx as Db, userId);
	}

	@Query()
	filterOptions(@Ctx() ctx: AuthedTrpcContext) {
		return this.db.$transaction(
			async (tx) => {
				await this.authorize(tx, ctx.user.id);
				const [stages, countries] = await Promise.all([
					tx.customerStage.findMany({
						select: { id: true, name: true, color: true },
						orderBy: [{ position: "asc" }, { id: "asc" }],
					}),
					tx.company.groupBy({
						by: ["countryCode", "country"],
						where: { poolState: "PUBLIC", countryCode: { not: null } },
						orderBy: [{ countryCode: "asc" }, { country: "asc" }],
					}),
				]);
				const countryOptions = new Map<
					string,
					{ code: string; name: string }
				>();
				for (const row of countries)
					if (
						row.countryCode &&
						/^[A-Z]{2}$/.test(row.countryCode) &&
						!countryOptions.has(row.countryCode)
					)
						countryOptions.set(row.countryCode, {
							code: row.countryCode,
							name: row.country || row.countryCode,
						});
				return { stages, countries: [...countryOptions.values()] };
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	@Mutation({ input: customerPoolFollowInput })
	setFollow(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.infer<typeof customerPoolFollowInput>,
	) {
		const input = customerPoolFollowInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await this.authorize(tx, ctx.user.id);
				const company = await tx.company.findFirst({
					where: { id: input.companyId, poolState: "PUBLIC" },
					select: { id: true },
				});
				if (!company) throw new NotFoundException("公海客户不存在或已移出公海");
				if (input.followed)
					await tx.customerFollow.createMany({
						data: [{ companyId: company.id, userId: ctx.user.id }],
						skipDuplicates: true,
					});
				else
					await tx.customerFollow.deleteMany({
						where: { companyId: company.id, userId: ctx.user.id },
					});
				return { companyId: company.id, followed: input.followed };
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	@Query({ input: customerPoolTimelineInput })
	timeline(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.infer<typeof customerPoolTimelineInput>,
	) {
		const input = customerPoolTimelineInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const permission = await this.authorize(tx, ctx.user.id);
				const company = await tx.company.findFirst({
					where: { id: input.companyId, poolState: "PUBLIC" },
					select: { id: true },
				});
				if (!company) throw new NotFoundException("公海客户不存在或已移出公海");
				const canRead =
					!permission.enabled ||
					grantScopes(permission.grants, "contact", "read").includes("all");
				const settings = canRead
					? await tx.customerPoolSettings.findUnique({
							where: { id: WORKSPACE_ID },
							select: { showContactsInPool: true },
						})
					: null;
				const contactWhere: Prisma.ContactWhereInput = {
					companyId: company.id,
					company: { is: { id: company.id, poolState: "PUBLIC" } },
				};
				const load = () =>
					tx.contact.findMany({ where: contactWhere, select: { id: true } });
				const inherited = currentAccess();
				const contacts = settings?.showContactsInPool
					? await (inherited
							? withAccess(
									{
										...inherited,
										scopes: { ...inherited.scopes, Contact: contactWhere },
									},
									load,
								)
							: load())
					: [];
				const now = new Date();
				const base = {
					companyId: company.id,
					company: { is: { id: company.id, poolState: "PUBLIC" as const } },
					createdAt: { lte: now },
				};
				const [changes, pool] = await Promise.all([
					tx.customerHistoryEvent.findMany({
						where: {
							AND: [
								base,
								customerTimelineBoundary("CUSTOMER", input.cursor),
								{
									OR: [
										{ kind: "COMPANY_EDIT", contactId: null },
										...(contacts.length
											? [
													{
														kind: "CONTACT_CREATE" as const,
														contactId: {
															in: contacts.map((contact) => contact.id),
														},
													},
												]
											: []),
									],
								},
							],
						},
						orderBy: [{ createdAt: "desc" }, { id: "desc" }],
						take: input.pageSize + 1,
						select: {
							id: true,
							kind: true,
							actorName: true,
							changes: true,
							createdAt: true,
						},
					}),
					tx.customerPoolEvent.findMany({
						where: {
							AND: [base, customerTimelineBoundary("POOL", input.cursor)],
						},
						orderBy: [{ createdAt: "desc" }, { id: "desc" }],
						take: input.pageSize + 1,
						select: {
							id: true,
							kind: true,
							createdAt: true,
							reasonName: true,
							actorId: true,
							previousOwnerId: true,
							nextOwnerId: true,
						},
					}),
				]);
				const page = customerTimelinePage(
					[
						changes.map((event) => ({ ...event, source: "CUSTOMER" as const })),
						pool.map((event) => ({ ...event, source: "POOL" as const })),
					],
					input.pageSize,
				);
				const userIds = [
					...new Set(
						page.rows.flatMap((event) =>
							event.source === "POOL"
								? [
										event.actorId,
										event.previousOwnerId,
										event.nextOwnerId,
									].filter((id): id is string => id !== null)
								: [],
						),
					),
				];
				const users = userIds.length
					? await tx.user.findMany({
							where: { id: { in: userIds } },
							select: { id: true, name: true },
						})
					: [];
				const names = new Map(users.map((user) => [user.id, user.name]));
				return {
					rows: page.rows.map((event) => {
						if (event.source === "POOL")
							return {
								source: event.source,
								id: event.id,
								kind: event.kind,
								createdAt: event.createdAt.toISOString(),
								reason: event.reasonName,
								actorName: names.get(event.actorId) ?? null,
								previousOwnerName: event.previousOwnerId
									? (names.get(event.previousOwnerId) ?? null)
									: null,
								nextOwnerName: event.nextOwnerId
									? (names.get(event.nextOwnerId) ?? null)
									: null,
							};
						const parsed =
							event.kind === "COMPANY_EDIT"
								? customerCompanyHistoryChanges.safeParse(event.changes)
								: customerContactHistoryChanges.safeParse(event.changes);
						if (!parsed.success)
							throw new ConflictException("暂时无法读取客户操作历史");
						return {
							source: event.source,
							id: event.id,
							kind: event.kind,
							actorName: event.actorName,
							changes: parsed.data,
							createdAt: event.createdAt.toISOString(),
						};
					}),
					nextCursor: page.nextCursor,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	@Query({ input: customerPoolChangesInput })
	changes(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.infer<typeof customerPoolChangesInput>,
	) {
		const input = customerPoolChangesInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await this.authorize(tx, ctx.user.id);
				const company = await tx.company.findFirst({
					where: { id: input.companyId, poolState: "PUBLIC" },
					select: { id: true },
				});
				if (!company) throw new NotFoundException("公海客户不存在或已移出公海");
				const where: Prisma.CustomerHistoryEventWhereInput = {
					companyId: company.id,
					company: { is: { id: company.id, poolState: "PUBLIC" } },
					kind: "COMPANY_EDIT",
					contactId: null,
					createdAt: { lte: new Date() },
				};
				const [events, total] = await Promise.all([
					tx.customerHistoryEvent.findMany({
						where,
						orderBy: [{ createdAt: "desc" }, { id: "desc" }],
						skip: (input.page - 1) * input.pageSize,
						take: input.pageSize,
						select: {
							id: true,
							actorName: true,
							changes: true,
							createdAt: true,
						},
					}),
					tx.customerHistoryEvent.count({ where }),
				]);
				return {
					rows: events.map((event) => {
						const parsed = customerCompanyHistoryChanges.safeParse(
							event.changes,
						);
						if (!parsed.success)
							throw new ConflictException("暂时无法读取客户编辑历史");
						return {
							id: event.id,
							actorName: event.actorName,
							changes: parsed.data,
							createdAt: event.createdAt.toISOString(),
						};
					}),
					total,
					page: input.page,
					pageSize: input.pageSize,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	@Query({ input: customerPoolChangesInput })
	contactHistory(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.infer<typeof customerPoolChangesInput>,
	) {
		const input = customerPoolChangesInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const permission = await this.authorize(tx, ctx.user.id);
				const company = await tx.company.findFirst({
					where: { id: input.companyId, poolState: "PUBLIC" },
					select: { id: true },
				});
				if (!company) throw new NotFoundException("公海客户不存在或已移出公海");
				const canRead =
					!permission.enabled ||
					grantScopes(permission.grants, "contact", "read").includes("all");
				const settings = canRead
					? await tx.customerPoolSettings.findUnique({
							where: { id: WORKSPACE_ID },
							select: { showContactsInPool: true },
						})
					: null;
				if (!canRead || !settings?.showContactsInPool)
					return {
						visible: false,
						rows: [],
						total: 0,
						page: input.page,
						pageSize: input.pageSize,
					};
				const contactWhere: Prisma.ContactWhereInput = {
					companyId: company.id,
					company: { is: { id: company.id, poolState: "PUBLIC" } },
				};
				const load = async () => {
					const contacts = await tx.contact.findMany({
						where: contactWhere,
						select: { id: true },
					});
					if (!contacts.length)
						return {
							visible: true,
							rows: [],
							total: 0,
							page: input.page,
							pageSize: input.pageSize,
						};
					const where: Prisma.CustomerHistoryEventWhereInput = {
						companyId: company.id,
						company: { is: { id: company.id, poolState: "PUBLIC" } },
						kind: "CONTACT_CREATE",
						contactId: { in: contacts.map((contact) => contact.id) },
						createdAt: { lte: new Date() },
					};
					const [events, total] = await Promise.all([
						tx.customerHistoryEvent.findMany({
							where,
							orderBy: [{ createdAt: "desc" }, { id: "desc" }],
							skip: (input.page - 1) * input.pageSize,
							take: input.pageSize,
							select: {
								id: true,
								actorName: true,
								changes: true,
								createdAt: true,
							},
						}),
						tx.customerHistoryEvent.count({ where }),
					]);
					return {
						visible: true,
						rows: events.map((event) => {
							const parsed = customerContactHistoryChanges.safeParse(
								event.changes,
							);
							if (!parsed.success)
								throw new ConflictException("暂时无法读取联系人创建历史");
							return {
								id: event.id,
								actorName: event.actorName,
								changes: parsed.data,
								createdAt: event.createdAt.toISOString(),
							};
						}),
						total,
						page: input.page,
						pageSize: input.pageSize,
					};
				};
				const inherited = currentAccess();
				return inherited
					? withAccess(
							{
								...inherited,
								scopes: { ...inherited.scopes, Contact: contactWhere },
							},
							load,
						)
					: load();
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	@Query({ input: customerPoolHistoryInput })
	history(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.infer<typeof customerPoolHistoryInput>,
	) {
		const input = customerPoolHistoryInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await this.authorize(tx, ctx.user.id);
				const company = await tx.company.findFirst({
					where: { id: input.companyId, poolState: "PUBLIC" },
					select: { id: true },
				});
				if (!company) throw new NotFoundException("公海客户不存在或已移出公海");
				const where: Prisma.CustomerPoolEventWhereInput = {
					companyId: company.id,
					company: { is: { id: company.id, poolState: "PUBLIC" } },
					createdAt: { lte: new Date() },
					...(input.kind === "all" ? {} : { kind: input.kind }),
				};
				const [events, total] = await Promise.all([
					tx.customerPoolEvent.findMany({
						where,
						orderBy: [{ createdAt: "desc" }, { id: "desc" }],
						skip: (input.page - 1) * input.pageSize,
						take: input.pageSize,
						select: {
							id: true,
							kind: true,
							createdAt: true,
							reasonName: true,
							actorId: true,
							previousOwnerId: true,
							nextOwnerId: true,
						},
					}),
					tx.customerPoolEvent.count({ where }),
				]);
				const userIds = [
					...new Set(
						events.flatMap((event) =>
							[event.actorId, event.previousOwnerId, event.nextOwnerId].filter(
								(id): id is string => id !== null,
							),
						),
					),
				];
				const users = userIds.length
					? await tx.user.findMany({
							where: { id: { in: userIds } },
							select: { id: true, name: true },
						})
					: [];
				const names = new Map(users.map((user) => [user.id, user.name]));
				return {
					rows: events.map((event) => ({
						id: event.id,
						kind: event.kind,
						createdAt: event.createdAt.toISOString(),
						reason: event.reasonName,
						actorName: names.get(event.actorId) ?? null,
						previousOwnerName: event.previousOwnerId
							? (names.get(event.previousOwnerId) ?? null)
							: null,
						nextOwnerName: event.nextOwnerId
							? (names.get(event.nextOwnerId) ?? null)
							: null,
					})),
					total,
					page: input.page,
					pageSize: input.pageSize,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	@Query({ input: customerPoolContactsInput })
	importedMailHistory(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.infer<typeof customerPoolContactsInput>,
	) {
		const input = customerPoolContactsInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const permission = await this.authorize(tx, ctx.user.id);
				if (
					permission.enabled &&
					!grantScopes(permission.grants, "mail", "read").includes("all")
				)
					throw new ForbiddenException("没有读取导入的历史邮件动态的权限");
				const company = await tx.company.findFirst({
					where: { id: input.companyId, poolState: "PUBLIC" },
					select: { id: true },
				});
				if (!company) throw new NotFoundException("公海客户不存在或已移出公海");
				const where = importedHistoryWhere(company.id, false, true);
				const load = async () => {
					const [rows, total] = await Promise.all([
						tx.activity.findMany({
							where,
							orderBy: [{ createdAt: "desc" }, { id: "desc" }],
							skip: (input.page - 1) * input.pageSize,
							take: input.pageSize,
							select: {
								id: true,
								subject: true,
								body: true,
								createdAt: true,
								occurredAt: true,
								createdBy: { select: { name: true } },
							},
						}),
						tx.activity.count({ where }),
					]);
					return {
						rows: rows.map((row) => ({
							...row,
							createdAt: row.createdAt.toISOString(),
							occurredAt: row.occurredAt?.toISOString() ?? null,
						})),
						total,
						page: input.page,
						pageSize: input.pageSize,
					};
				};
				const access = currentAccess();
				return access
					? withAccess(
							{ ...access, scopes: { ...access.scopes, Activity: where } },
							load,
						)
					: load();
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	@Query({ input: customerPoolMailInput })
	mail(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.infer<typeof customerPoolMailInput>,
	) {
		const input = customerPoolMailInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const permission = await this.authorize(tx, ctx.user.id);
				if (
					permission.enabled &&
					!grantScopes(permission.grants, "mail", "read").length
				)
					throw new ForbiddenException("没有读取公海邮件动态的权限");
				const company = await tx.company.findFirst({
					where: { id: input.companyId, poolState: "PUBLIC" },
					select: { id: true },
				});
				if (!company) throw new NotFoundException("公海客户不存在或已移出公海");
				if (!(await customerActivityNonFollowerMail(tx)))
					return {
						rows: [],
						total: 0,
						page: input.page,
						pageSize: input.pageSize,
						enabled: false,
					};
				const where: Prisma.EmailMessageWhereInput = {
					AND: [
						readableMailMessages(ctx.user.id),
						customerActivityMailTrailBoundary(),
					],
					deletedAt: null,
					sentAt: { lte: new Date() },
					...(input.direction === "all" ? {} : { direction: input.direction }),
					thread: {
						is: {
							companyId: company.id,
							company: { is: { id: company.id, poolState: "PUBLIC" } },
							AND: [
								{
									OR: [
										{ contactId: null },
										{
											contact: {
												is: {
													OR: [
														{ companyId: null },
														{
															company: {
																is: { id: company.id, poolState: "PUBLIC" },
															},
														},
													],
												},
											},
										},
									],
								},
								{
									OR: [
										{ dealId: null },
										{
											deal: {
												is: {
													company: {
														is: { id: company.id, poolState: "PUBLIC" },
													},
												},
											},
										},
									],
								},
							],
						},
					},
				};
				const [rows, total] = await Promise.all([
					tx.emailMessage.findMany({
						where,
						orderBy: [{ sentAt: "desc" }, { id: "desc" }],
						skip: (input.page - 1) * input.pageSize,
						take: input.pageSize,
						select: {
							id: true,
							direction: true,
							subject: true,
							snippet: true,
							fromName: true,
							fromEmail: true,
							sentAt: true,
						},
					}),
					tx.emailMessage.count({ where }),
				]);
				return {
					rows: rows.map((row) => ({
						...row,
						sentAt: row.sentAt.toISOString(),
					})),
					total,
					page: input.page,
					pageSize: input.pageSize,
					enabled: true,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	@Query({ input: customerPoolFollowupsInput })
	followups(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.infer<typeof customerPoolFollowupsInput>,
	) {
		const input = customerPoolFollowupsInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const permission = await this.authorize(tx, ctx.user.id);
				if (
					permission.enabled &&
					!grantScopes(permission.grants, "followup", "read").includes("all")
				)
					throw new ForbiddenException("没有读取公海跟进记录的权限");
				const company = await tx.company.findFirst({
					where: { id: input.companyId, poolState: "PUBLIC" },
					select: { id: true },
				});
				if (!company) throw new NotFoundException("公海客户不存在或已移出公海");
				const now = new Date();
				const where: Prisma.ActivityWhereInput = {
					companyId: company.id,
					company: { is: { id: company.id, poolState: "PUBLIC" } },
					type:
						input.kind === "all"
							? {
									in: [
										ActivityType.NOTE,
										ActivityType.CALL,
										ActivityType.MEETING,
									],
								}
							: input.kind,
					emailThreadId: null,
					createdAt: { lte: now },
					AND: [
						{
							OR: [
								{ contactId: null },
								{
									contact: {
										is: {
											OR: [
												{ companyId: null },
												{
													company: {
														is: { id: company.id, poolState: "PUBLIC" },
													},
												},
											],
										},
									},
								},
							],
						},
						{
							OR: [
								{ dealId: null },
								{
									deal: {
										is: {
											company: { is: { id: company.id, poolState: "PUBLIC" } },
										},
									},
								},
							],
						},
					],
				};
				const load = async () => {
					const [rows, total] = await Promise.all([
						tx.activity.findMany({
							where,
							orderBy: [{ createdAt: "desc" }, { id: "desc" }],
							skip: (input.page - 1) * input.pageSize,
							take: input.pageSize,
							select: {
								id: true,
								type: true,
								subject: true,
								body: true,
								createdAt: true,
								occurredAt: true,
								createdBy: { select: { id: true, name: true } },
							},
						}),
						tx.activity.count({ where }),
					]);
					return {
						rows: rows.map((row) => ({
							...row,
							createdAt: row.createdAt.toISOString(),
							occurredAt: row.occurredAt?.toISOString() ?? null,
						})),
						total,
						page: input.page,
						pageSize: input.pageSize,
					};
				};
				const inherited = currentAccess();
				return inherited
					? withAccess(
							{
								...inherited,
								scopes: { ...inherited.scopes, Activity: { ...where } },
							},
							load,
						)
					: load();
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	@Query({ input: customerPoolContactsInput })
	contacts(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.infer<typeof customerPoolContactsInput>,
	) {
		const input = customerPoolContactsInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const permission = await this.authorize(tx, ctx.user.id);
				const company = await tx.company.findFirst({
					where: { id: input.companyId, poolState: "PUBLIC" },
					select: { id: true, primaryContactId: true },
				});
				if (!company) throw new NotFoundException("公海客户不存在或已移出公海");
				const canRead =
					!permission.enabled ||
					grantScopes(permission.grants, "contact", "read").includes("all");
				const settings = canRead
					? await tx.customerPoolSettings.findUnique({
							where: { id: WORKSPACE_ID },
							select: { showContactsInPool: true },
						})
					: null;
				if (!canRead || !settings?.showContactsInPool)
					return {
						visible: false,
						rows: [],
						total: 0,
						page: input.page,
						pageSize: input.pageSize,
					};
				const where: Prisma.ContactWhereInput = {
					companyId: company.id,
					company: { is: { id: company.id, poolState: "PUBLIC" } },
				};
				const load = async () => {
					const [rows, total] = await Promise.all([
						tx.contact.findMany({
							where,
							orderBy: [
								{ firstName: "asc" },
								{ lastName: "asc" },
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
								phone: true,
								title: true,
							},
						}),
						tx.contact.count({ where }),
					]);
					return {
						visible: true,
						rows: rows.map((contact) => ({
							...contact,
							primary: contact.id === company.primaryContactId,
						})),
						total,
						page: input.page,
						pageSize: input.pageSize,
					};
				};
				const inherited = currentAccess();
				return inherited
					? withAccess(
							{
								...inherited,
								scopes: { ...inherited.scopes, Contact: { ...where } },
							},
							load,
						)
					: load();
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	@Query({ input: customerPoolDetailInput })
	byId(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.infer<typeof customerPoolDetailInput>,
	) {
		const input = customerPoolDetailInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const permission = await this.authorize(tx, ctx.user.id);
				const company = await tx.company.findFirst({
					where: { id: input.companyId, poolState: "PUBLIC" },
					select: {
						id: true,
						name: true,
						shortName: true,
						customerNumber: true,
						timezone: true,
						address: true,
						fax: true,
						phone: true,
						email: true,
						linkedinUrl: true,
						language: true,
						domain: true,
						website: true,
						description: true,
						industry: true,
						city: true,
						country: true,
						countryCode: true,
						customerStarRating: true,
						purchaseIntent: true,
						annualPurchaseBand: true,
						productInterest: true,
						leadSource: true,
						additionalLeadSources: true,
						source: true,
						createdAt: true,
						updatedAt: true,
						poolVersion: true,
						poolEnteredAt: true,
						poolEntryMethod: true,
						poolPreviousOwnerId: true,
						customFields: true,
						customerStage: { select: { id: true, name: true, color: true } },
						businessType: { select: { id: true, name: true } },
						customerGroups: {
							orderBy: { groupId: "asc" },
							select: {
								group: { select: { id: true, name: true, parentId: true } },
							},
						},
						customerTags: {
							where: {
								tag: {
									is: {
										OR: [
											{ scope: "COMPANY", ownerId: null },
											{ scope: "PRIVATE", ownerId: ctx.user.id },
										],
									},
								},
							},
							orderBy: { tagId: "asc" },
							select: {
								tag: {
									select: { id: true, name: true, color: true, scope: true },
								},
							},
						},
						customerFollows: {
							where: { userId: ctx.user.id },
							select: { userId: true },
							take: 1,
						},
					},
				});
				if (!company) throw new NotFoundException("公海客户不存在或已移出公海");
				const now = new Date();
				const canReadActivity =
					!permission.enabled ||
					grantScopes(permission.grants, "followup", "read").includes("all");
				const canReadMail =
					!permission.enabled ||
					grantScopes(permission.grants, "mail", "read").length > 0;
				const activityBoundary: Prisma.ActivityWhereInput = {
					companyId: company.id,
					company: { is: { id: company.id, poolState: "PUBLIC" } },
					AND: [
						{
							OR: [
								{ contactId: null },
								{
									contact: {
										is: {
											OR: [
												{ companyId: null },
												{
													company: {
														is: { id: company.id, poolState: "PUBLIC" },
													},
												},
											],
										},
									},
								},
							],
						},
						{
							OR: [
								{ dealId: null },
								{
									deal: {
										is: {
											company: { is: { id: company.id, poolState: "PUBLIC" } },
										},
									},
								},
							],
						},
					],
				};
				const mailBoundary: Prisma.EmailMessageWhereInput = {
					AND: [customerActivityMailTrailBoundary()],
					thread: {
						is: {
							companyId: company.id,
							company: { is: { id: company.id, poolState: "PUBLIC" } },
							AND: [
								{
									OR: [
										{ contactId: null },
										{
											contact: {
												is: {
													OR: [
														{ companyId: null },
														{
															company: {
																is: { id: company.id, poolState: "PUBLIC" },
															},
														},
													],
												},
											},
										},
									],
								},
								{
									OR: [
										{ dealId: null },
										{
											deal: {
												is: {
													company: {
														is: { id: company.id, poolState: "PUBLIC" },
													},
												},
											},
										},
									],
								},
							],
						},
					},
				};
				const loadCommunication = async () => {
					const [dates, followup] = await Promise.all([
						canReadActivity || canReadMail
							? companyContactDates(
									tx as Db,
									[company.id],
									ctx.user.id,
									now,
									activityBoundary,
									canReadMail,
									canReadActivity,
									mailBoundary,
								)
							: new Map<string, string>(),
						canReadActivity
							? tx.activity.findFirst({
									where: {
										AND: [activityBoundary],
										emailThreadId: null,
										type: {
											in: [
												ActivityType.NOTE,
												ActivityType.CALL,
												ActivityType.MEETING,
											],
										},
										createdAt: { lte: now },
									},
									orderBy: [{ createdAt: "desc" }, { id: "desc" }],
									select: { createdAt: true },
								})
							: null,
					]);
					return {
						lastContactAt: dates.get(company.id) ?? null,
						lastFollowupAt: followup?.createdAt.toISOString() ?? null,
					};
				};
				const inherited = currentAccess();
				const communication = await (inherited
					? withAccess(
							{
								...inherited,
								scopes: {
									...inherited.scopes,
									Activity: { ...activityBoundary },
								},
							},
							loadCommunication,
						)
					: loadCommunication());
				const eventWhere = {
					companyId: company.id,
					company: { is: { poolState: "PUBLIC" as const } },
				};
				const [recordedReleaseCount, lastClaim, lastRelease, previousOwner] =
					await Promise.all([
						tx.customerPoolEvent.count({
							where: {
								...eventWhere,
								kind: { in: ["RELEASE", "AUTO_RELEASE"] },
							},
						}),
						tx.customerPoolEvent.findFirst({
							where: { ...eventWhere, kind: "CLAIM" },
							orderBy: [{ createdAt: "desc" }, { id: "desc" }],
							select: { createdAt: true },
						}),
						tx.customerPoolEvent.findFirst({
							where: {
								...eventWhere,
								kind: { in: ["RELEASE", "AUTO_RELEASE"] },
								poolVersion: company.poolVersion,
							},
							select: { reasonName: true },
						}),
						company.poolPreviousOwnerId
							? tx.user.findUnique({
									where: { id: company.poolPreviousOwnerId },
									select: { id: true, name: true },
								})
							: null,
					]);
				const {
					customerGroups,
					customerTags,
					customerFollows,
					poolPreviousOwnerId,
					customFields,
					...profile
				} = company;
				return {
					...profile,
					canEdit:
						(!permission.enabled ||
							grantScopes(
								permission.grants,
								"customer_pool",
								"update",
							).includes("all")) &&
						(
							await tx.customerPoolSettings.findUnique({
								where: { id: WORKSPACE_ID },
								select: { showContactsInPool: true },
							})
						)?.showContactsInPool === true,
					...communication,
					groups: customerGroups.map((row) => row.group),
					tags: customerTags.map((row) => row.tag),
					followed: customerFollows.length > 0,
					previousOwner,
					createdAt: company.createdAt.toISOString(),
					updatedAt: company.updatedAt.toISOString(),
					poolEnteredAt: company.poolEnteredAt?.toISOString() ?? null,
					poolDateUnknown: importedPoolDateUnknown(customFields),
					recordedReleaseCount,
					lastClaimAt: lastClaim?.createdAt.toISOString() ?? null,
					releaseReason: lastRelease?.reasonName ?? null,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	private listWhere(
		input: z.output<typeof customerPoolListInput>,
		userId: string,
		permission: Awaited<ReturnType<AccessService["effective"]>>,
		now: Date,
	) {
		const canReadActivity =
			!permission.enabled ||
			grantScopes(permission.grants, "followup", "read").includes("all");
		const canReadMail =
			!permission.enabled ||
			grantScopes(permission.grants, "mail", "read").length > 0;
		if (input.contactWindow === "last7days" && !canReadActivity && !canReadMail)
			throw new ForbiddenException("没有读取联系记录的权限");
		if (input.contactWindow === "inquiries7days" && !canReadMail)
			throw new ForbiddenException("没有读取询盘邮件的权限");
		const where: Prisma.CompanyWhereInput = {
			...(input.contactWindow === "last7days"
				? {
						AND: [
							customerPoolRecentContactWhere(
								userId,
								canReadActivity,
								canReadMail,
								now,
							),
						],
					}
				: {}),
			...(input.contactWindow === "inquiries7days"
				? { AND: [customerPoolRecentInquiryWhere(userId, now)] }
				: {}),
			poolState: "PUBLIC",
			...(input.entryMethod !== undefined
				? { poolEntryMethod: input.entryMethod }
				: {}),
			...(input.scope === "followed"
				? { customerFollows: { some: { userId: userId } } }
				: {}),
			...(input.countryCode ? { countryCode: input.countryCode } : {}),
			...(input.stageId !== undefined
				? { customerStageId: input.stageId }
				: {}),
			...(input.q
				? { name: { contains: input.q, mode: "insensitive" as const } }
				: {}),
		};
		return where;
	}

	@Query({ input: customerPoolListInput })
	selectionIds(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.input<typeof customerPoolListInput>,
	) {
		const input = customerPoolListInput.parse(raw);
		return this.db.$transaction(async (tx) => {
			const permission = await this.authorize(tx, ctx.user.id);
			const where = this.listWhere(input, ctx.user.id, permission, new Date());
			const rows = await tx.company.findMany({
				where,
				select: { id: true },
				orderBy: { id: "asc" },
			});
			return { ids: rows.map((row) => row.id) };
		});
	}

	@Query({ input: customerPoolListInput })
	async list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.input<typeof customerPoolListInput>,
	) {
		const input = customerPoolListInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const permission = await this.authorize(tx, ctx.user.id);
				const now = new Date();
				const where = this.listWhere(input, ctx.user.id, permission, now);
				const canReadActivity =
					!permission.enabled ||
					grantScopes(permission.grants, "followup", "read").includes("all");
				const canReadMail =
					!permission.enabled ||
					grantScopes(permission.grants, "mail", "read").length > 0;
				const sortField = {
					releasedAt: "poolEnteredAt",
					name: "name",
					country: "country",
					source: "leadSource",
				} as const;
				const orderBy: Prisma.CompanyOrderByWithRelationInput[] = [
					{
						[sortField[input.sort ?? "releasedAt"]]: input.direction ?? "desc",
					},
					{ id: "asc" },
				];
				const [rows, total] = await Promise.all([
					tx.company.findMany({
						where,
						skip: (input.page - 1) * input.pageSize,
						take: input.pageSize,
						orderBy,
						select: {
							id: true,
							name: true,
							country: true,
							countryCode: true,
							leadSource: true,
							additionalLeadSources: true,
							poolVersion: true,
							poolEnteredAt: true,
							poolEntryMethod: true,
							poolPreviousOwnerId: true,
							primaryContactId: true,
							customerFollows: {
								where: { userId: ctx.user.id },
								select: { userId: true },
								take: 1,
							},
							customerTags: {
								where: {
									tag: {
										is: {
											OR: [
												{ scope: "COMPANY", ownerId: null },
												{ scope: "PRIVATE", ownerId: ctx.user.id },
											],
										},
									},
								},
								orderBy: { tagId: "asc" },
								select: {
									tag: {
										select: { id: true, name: true, color: true, scope: true },
									},
								},
							},
						},
					}),
					tx.company.count({ where }),
				]);
				const canReadContacts =
					!permission.enabled ||
					grantScopes(permission.grants, "contact", "read").includes("all");
				const contactSetting = canReadContacts
					? await tx.customerPoolSettings.findUnique({
							where: { id: WORKSPACE_ID },
							select: { showContactsInPool: true },
						})
					: null;
				const contactIds = rows.flatMap((row) =>
					row.primaryContactId ? [row.primaryContactId] : [],
				);
				const contactWhere: Prisma.ContactWhereInput = {
					id: { in: contactIds },
					company: {
						is: { poolState: "PUBLIC", id: { in: rows.map((row) => row.id) } },
					},
				};
				const loadContacts = () =>
					tx.contact.findMany({
						where: contactWhere,
						select: {
							id: true,
							firstName: true,
							lastName: true,
							nickname: true,
							companyId: true,
						},
					});
				const inherited = currentAccess();
				const activityWhere: Prisma.ActivityWhereInput = {
					companyId: { in: rows.map((row) => row.id) },
					company: { is: { poolState: "PUBLIC" } },
					AND: [
						{
							OR: [
								{ contactId: null },
								{
									contact: {
										is: {
											OR: [
												{ companyId: null },
												{ company: { is: { poolState: "PUBLIC" } } },
											],
										},
									},
								},
							],
						},
						{
							OR: [
								{ dealId: null },
								{ deal: { is: { company: { is: { poolState: "PUBLIC" } } } } },
							],
						},
					],
				};
				const loadContactDates = () =>
					companyContactDates(
						tx as Db,
						rows.map((row) => row.id),
						ctx.user.id,
						now,
						activityWhere,
						canReadMail,
						canReadActivity,
					);
				const contactDates =
					(canReadActivity || canReadMail) && rows.length
						? await (inherited
								? withAccess(
										{
											...inherited,
											scopes: {
												...inherited.scopes,
												Activity: { ...activityWhere },
											},
										},
										loadContactDates,
									)
								: loadContactDates())
						: new Map<string, string>();
				const loadFollowups = () =>
					tx.company.findMany({
						where: {
							id: { in: rows.map((row) => row.id) },
							poolState: "PUBLIC",
						},
						select: {
							id: true,
							activities: {
								where: {
									AND: [activityWhere, readableMailActivities(ctx.user.id)],
									emailThreadId: null,
									type: {
										in: [
											ActivityType.NOTE,
											ActivityType.CALL,
											...(canReadMail ? [ActivityType.EMAIL] : []),
											ActivityType.MEETING,
										],
									},
									createdAt: { lte: now },
								},
								orderBy: [{ createdAt: "desc" }, { id: "desc" }],
								take: 1,
								select: {
									id: true,
									subject: true,
									body: true,
									createdAt: true,
								},
							},
						},
					});
				const followups =
					canReadActivity && rows.length
						? await (inherited
								? withAccess(
										{
											...inherited,
											scopes: {
												...inherited.scopes,
												Activity: { ...activityWhere },
											},
										},
										loadFollowups,
									)
								: loadFollowups())
						: [];
				const followupByCompany = new Map(
					followups.map((company) => {
						const activity = company.activities[0];
						return [
							company.id,
							activity
								? {
										id: activity.id,
										text: (
											activity.subject?.trim() ||
											activity.body?.trim() ||
											""
										).slice(0, 500),
										createdAt: activity.createdAt.toISOString(),
									}
								: null,
						];
					}),
				);
				const contacts =
					contactSetting?.showContactsInPool && contactIds.length
						? await (inherited
								? withAccess(
										{
											...inherited,
											scopes: {
												...inherited.scopes,
												Contact: { ...contactWhere },
											},
										},
										loadContacts,
									)
								: loadContacts())
						: [];
				const contactById = new Map(
					contacts.map((contact) => [contact.id, contact]),
				);
				const dynamics =
					canReadMail && (await customerActivityNonFollowerMail(tx))
						? await Promise.all(
								rows.map(async (company) => {
									const message = await tx.emailMessage.findFirst({
										where: {
											AND: [
												readableMailMessages(ctx.user.id),
												customerActivityMailTrailBoundary(),
											],
											thread: {
												companyId: company.id,
												company: { is: { poolState: "PUBLIC" } },
											},
											deletedAt: null,
											sentAt: { lte: now },
										},
										orderBy: [{ sentAt: "desc" }, { id: "desc" }],
										select: { id: true, subject: true, sentAt: true },
									});
									return [
										company.id,
										message
											? {
													id: message.id,
													subject: message.subject?.slice(0, 500) ?? "",
													sentAt: message.sentAt.toISOString(),
												}
											: null,
									] as const;
								}),
							)
						: [];
				const dynamicByCompany = new Map(dynamics);
				const previousOwnerIds = [
					...new Set(
						rows.flatMap((row) =>
							row.poolPreviousOwnerId ? [row.poolPreviousOwnerId] : [],
						),
					),
				];
				const previousOwners = previousOwnerIds.length
					? await tx.user.findMany({
							where: { id: { in: previousOwnerIds } },
							select: { id: true, name: true },
						})
					: [];
				const previousOwnerNames = new Map(
					previousOwners.map((owner) => [owner.id, owner.name]),
				);
				return {
					rows: rows.map(
						({ customerTags, customerFollows, primaryContactId, ...row }) => {
							const contact = primaryContactId
								? contactById.get(primaryContactId)
								: undefined;
							return {
								...row,
								followed: customerFollows.length > 0,
								tags: customerTags.map((assignment) => assignment.tag),
								primaryContact:
									contact && contact.companyId === row.id
										? {
												id: contact.id,
												firstName: contact.firstName,
												lastName: contact.lastName,
												nickname: contact.nickname,
											}
										: null,
								poolEnteredAt: row.poolEnteredAt?.toISOString() ?? null,
								lastContactAt: contactDates.get(row.id) ?? null,
								latestFollowup: followupByCompany.get(row.id) ?? null,
								latestDynamic: dynamicByCompany.get(row.id) ?? null,
								previousOwner: row.poolPreviousOwnerId
									? {
											id: row.poolPreviousOwnerId,
											name:
												previousOwnerNames.get(row.poolPreviousOwnerId) ?? null,
										}
									: null,
							};
						},
					),
					total,
					page: input.page,
					pageSize: input.pageSize,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}
}
