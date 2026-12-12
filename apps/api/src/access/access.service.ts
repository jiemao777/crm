import { randomUUID } from "node:crypto";
import { isWorkspaceRole, WORKSPACE_ID } from "@crm/auth";
import { isWorkspaceEmail } from "@crm/auth/workspace";
import { type Db, Prisma } from "@crm/db";
import {
	departmentOwnerIds,
	managedDepartmentOwnerIds,
	managedDepartmentScope,
} from "@crm/db/access-departments";
import {
	ACCESS_RESOURCES,
	type AccessAction,
	type AccessGrant,
	type AccessResource,
	DEFAULT_ACCESS_ROLES,
	grantScopes,
	parseGrants,
	RESOURCE_ACTIONS,
} from "@crm/db/access-policy";
import {
	lockAssignmentRoles,
	recordRoleDeletion,
	roleReferences,
	roleSnapshot,
} from "@crm/db/access-role-lifecycle";
import {
	ordinaryActivityPoolBoundary,
	recordActionAllowed,
	scopedCustomerOwners,
} from "@crm/db/access-runtime";
import { readCustomerDuplicateScope } from "@crm/db/customer-duplicate-check";
import { sharedCustomerResource } from "@crm/db/customer-resource-access";
import { mailActivityScope, ownMailMessages } from "@crm/db/mail-access";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { validateDepartmentTree } from "../access-hierarchy/access-hierarchy.logic";
import { customerPoolDealVisibility } from "../companies/customer-pool-deal-visibility";
import { requireWorkspaceAdmin, requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { accountCapabilities } from "../mail-accounts/mail-account-access";
import { assertMailDraftEditable } from "../mail-automation/mail-job-lock";
import { partnerPolicy } from "../partner-reviews/partner-policy";
import type { AccessContext } from "./access-context";
import { CustomerFieldAccessService } from "./customer-field-access.service";
import {
	mailImpactAccounts,
	mailImpactMember,
	mailImpactSerializationConflict,
	mailImpactSummary,
} from "./mail-impact.logic";
import { mailImpactSnapshot } from "./mail-impact-snapshot";
import { changeMailboxPermissions } from "./mailbox-permission-lifecycle";
import {
	poolDealReadScope,
	widenPublicPoolDealReads,
} from "./public-pool-deal-reads";
import { recordPermissionReads } from "./record-permission-reads";

const purchaseOrderQueries = new Set([
	"purchaseOrders.list",
	"purchaseOrders.detail",
	"purchaseOrders.options",
]);

export type RequestAuthorization = ReturnType<
	AccessService["requestAuthorization"]
>;

type EffectiveAccessDatabase = Pick<
	Db,
	"accessPolicy" | "accessMember" | "accessRole"
>;
const purchaseOrderMutations = new Map<string, readonly AccessAction[]>([
	["purchaseOrders.save", ["create", "update"]],
	["purchaseOrders.submit", ["update"]],
	["purchaseOrders.transition", ["update", "approve"]],
]);
type FinanceGrant = readonly [AccessResource, AccessAction];
const requestRead: FinanceGrant[] = [
	["payment_request", "read"],
	["supplier_payment", "read"],
];
const receiptRead: FinanceGrant[] = [["receipt", "read"]];
const reportRead: FinanceGrant[] = [["finance_report", "read"]];
const financeProcedures: Record<
	string,
	{ mutation: boolean; read: FinanceGrant[]; write: FinanceGrant[] }
> = {
	"paymentRequests.list": { mutation: false, read: requestRead, write: [] },
	"paymentRequests.detail": { mutation: false, read: requestRead, write: [] },
	"paymentRequests.options": { mutation: false, read: requestRead, write: [] },
	"paymentRequests.save": {
		mutation: true,
		read: requestRead,
		write: [
			["payment_request", "create"],
			["payment_request", "update"],
		],
	},
	"paymentRequests.submit": {
		mutation: true,
		read: requestRead,
		write: [["payment_request", "update"]],
	},
	"paymentRequests.transition": {
		mutation: true,
		read: requestRead,
		write: [
			["payment_request", "update"],
			["payment_request", "approve"],
		],
	},
	"paymentRequests.pay": {
		mutation: true,
		read: requestRead,
		write: [["supplier_payment", "create"]],
	},
	"paymentRequests.voidPayment": {
		mutation: true,
		read: requestRead,
		write: [["supplier_payment", "void"]],
	},
	"paymentRequests.deleteDocument": {
		mutation: true,
		read: requestRead,
		write: [["payment_request", "update"]],
	},
	"receipts.list": { mutation: false, read: receiptRead, write: [] },
	"receipts.detail": { mutation: false, read: receiptRead, write: [] },
	"receipts.options": { mutation: false, read: receiptRead, write: [] },
	"receipts.sampleFeeDetail": {
		mutation: false,
		read: [["company", "read"]],
		write: [],
	},
	"receipts.sampleCreditOptions": {
		mutation: false,
		read: [["company", "read"]],
		write: [],
	},
	"receipts.configureSampleFee": {
		mutation: true,
		read: [["company", "read"]],
		write: [["company", "update"]],
	},
	"receipts.sampleFeeQueue": { mutation: false, read: receiptRead, write: [] },
	"receipts.linkSampleReceipt": {
		mutation: true,
		read: receiptRead,
		write: [["receipt", "create"]],
	},
	"receipts.fulfillSampleFeeCredit": {
		mutation: true,
		read: receiptRead,
		write: [["receipt", "create"]],
	},
	"receipts.rejectSampleFeeCredit": {
		mutation: true,
		read: receiptRead,
		write: [["receipt", "create"]],
	},
	"receipts.reverseSampleFeeCredit": {
		mutation: true,
		read: receiptRead,
		write: [["receipt", "void"]],
	},
	"receipts.create": {
		mutation: true,
		read: receiptRead,
		write: [["receipt", "create"]],
	},
	"receipts.allocate": {
		mutation: true,
		read: receiptRead,
		write: [["receipt", "create"]],
	},
	"receipts.void": {
		mutation: true,
		read: receiptRead,
		write: [["receipt", "void"]],
	},
	"finance.receivables": { mutation: false, read: reportRead, write: [] },
	"finance.payables": { mutation: false, read: reportRead, write: [] },
	"finance.profit": { mutation: false, read: reportRead, write: [] },
};
const shipmentProcedures = {
	list: { resource: "shipment", actions: [] },
	detail: { resource: "shipment", actions: [] },
	options: { resource: "shipment", actions: [] },
	save: { resource: "shipment", actions: ["create", "update"] },
	transition: { resource: "shipment", actions: ["update"] },
	logisticsList: { resource: "logistics", actions: [] },
	logisticsSaveBank: { resource: "logistics", actions: ["update"] },
	logisticsRemoveBank: { resource: "logistics", actions: ["update"] },
	logisticsBankNumber: { resource: "logistics", actions: [] },
	logisticsDetail: { resource: "logistics", actions: [] },
	logisticsSave: { resource: "logistics", actions: ["create", "update"] },
	logisticsDelete: { resource: "logistics", actions: ["delete"] },
} satisfies Record<
	string,
	{ resource: AccessResource; actions: readonly AccessAction[] }
>;

const supplierProcedures = {
	list: { resource: "supplier", actions: [] },
	export: { resource: "supplier", actions: [] },
	detail: { resource: "supplier", actions: [] },
	save: { resource: "supplier", actions: ["create", "update"] },
	remove: { resource: "supplier", actions: ["delete"] },
	saveContact: { resource: "supplier_contact", actions: ["create", "update"] },
	removeContact: { resource: "supplier_contact", actions: ["delete"] },
	saveBank: {
		resource: "supplier_bank_account",
		actions: ["create", "update"],
	},
	removeBank: { resource: "supplier_bank_account", actions: ["delete"] },
	bankNumber: { resource: "supplier", actions: [] },
	addQuote: { resource: "supplier_quote", actions: ["create"] },
	quoteHistory: { resource: "supplier_quote", actions: [] },
	comparisons: { resource: "supplier_quote", actions: [] },
} satisfies Record<
	string,
	{ resource: AccessResource; actions: readonly AccessAction[] }
>;

@Injectable()
export class AccessService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async recordPermissions(
		userId: string,
		resource: "company" | "contact",
		recordId: string,
	) {
		const database = recordPermissionReads(this.db);
		const permissions = await Promise.all(
			[
				"read",
				"update",
				"delete",
				"assign",
				"share",
				"release",
				"download",
				"delete_document",
				"merge",
				"cancel_following",
				"remove_follower",
			].map(
				async (action) =>
					[
						action,
						await recordActionAllowed(
							database,
							userId,
							resource,
							recordId,
							action as AccessAction,
						),
					] as const,
			),
		);
		return Object.fromEntries(permissions) as Record<
			| "read"
			| "update"
			| "delete"
			| "assign"
			| "share"
			| "release"
			| "download"
			| "delete_document"
			| "merge"
			| "cancel_following"
			| "remove_follower",
			boolean
		>;
	}

	effective(userId: string) {
		return AccessService.effective(this.db, userId);
	}

	requestAuthorization(userId: string) {
		let role: ReturnType<typeof requireWorkspaceRole> | undefined;
		let effective: ReturnType<AccessService["effective"]> | undefined;
		let fields: ReturnType<CustomerFieldAccessService["effective"]> | undefined;
		const readRole = () => (role ??= requireWorkspaceRole(this.db, userId));
		const readEffective = () =>
			(effective ??= readRole().then((systemRole) =>
				AccessService.effectiveForRole(this.db, userId, systemRole),
			));
		return {
			userId,
			role: readRole,
			effective: readEffective,
			companyReadScope: async () =>
				this.scopeForEffective(await readEffective(), "company", "read"),
			queryFields: async () => {
				fields ??= readRole().then((systemRole) =>
					new CustomerFieldAccessService(this.db).effective(
						userId,
						undefined,
						systemRole,
					),
				);
				const policy = await fields;
				return policy && structuredClone(policy);
			},
		};
	}

	static async effective(
		db: Pick<Db, "member" | "user"> & EffectiveAccessDatabase,
		userId: string,
	) {
		return AccessService.effectiveForRole(
			db,
			userId,
			await requireWorkspaceRole(db, userId),
		);
	}

	private static async effectiveForRole(
		db: EffectiveAccessDatabase,
		userId: string,
		systemRole: Awaited<ReturnType<typeof requireWorkspaceRole>>,
	) {
		const readPolicy = () =>
			db.accessPolicy.findUnique({ where: { id: WORKSPACE_ID } });
		const readMember = () => db.accessMember.findUnique({ where: { userId } });
		const [policy, member] =
			"$transaction" in db
				? await Promise.all([readPolicy(), readMember()])
				: [await readPolicy(), await readMember()];
		const assignedRoles = await db.accessRole.findMany({
			where: { id: { in: member?.roleIds ?? [] } },
			select: { id: true, name: true, grants: true },
		});
		const roles = assignedRoles.map(({ id, name, grants }) => ({
			id,
			name,
			grants: parseGrants(grants),
		}));
		const grants = roles.flatMap((role) => role.grants);
		if (process.env.SUPPLIER_DIRECTORY_READ_FOR_MEMBERS === "true")
			grants.push({ resource: "supplier", action: "read", scope: "all" });
		if (systemRole === "owner" || systemRole === "admin") {
			for (const resource of ACCESS_RESOURCES.filter(
				(value) => value !== "mail",
			)) {
				for (const action of RESOURCE_ACTIONS[resource].filter(
					(value) => value !== "manage_recycle_bin" && value !== "approve",
				))
					grants.push({
						resource,
						action,
						scope:
							resource === "sales_order" && action === "export" ? "own" : "all",
					});
			}
			for (const action of RESOURCE_ACTIONS.mail)
				grants.push({ resource: "mail", action, scope: "own" });
		}
		const seen = new Set<string>();
		return {
			userId,
			systemRole,
			enabled: policy?.enabled ?? false,
			policyVersion: policy?.version ?? 0,
			memberVersion: member?.version ?? 0,
			teamIds: member?.teamIds ?? [],
			managedTeamIds: member?.managedTeamIds ?? [],
			roles,
			grants: grants.filter(({ resource, action, scope }) => {
				const key = `${resource}:${action}:${scope}`;
				if (seen.has(key)) return false;
				seen.add(key);
				return true;
			}),
		};
	}

	async assert(userId: string, resource: AccessResource, action: AccessAction) {
		return this.assertActions(userId, resource, [action]);
	}

	async assertActions(
		userId: string,
		resource: AccessResource,
		actions: readonly AccessAction[],
	) {
		const effective = await this.effective(userId);
		if (
			actions.some(
				(action) =>
					(effective.enabled ||
						resource === "website_inquiry" ||
						action === "use_company_seal" ||
						action === "manage_recycle_bin" ||
						action === "duplicate_search" ||
						action === "merge" ||
						action === "cancel_following" ||
						action === "remove_follower") &&
					!grantScopes(effective.grants, resource, action).length,
			)
		)
			throw new ForbiddenException("没有执行此操作的权限");
		return effective;
	}

	async scope(
		userId: string,
		resource: "company" | "contact" | "followup",
		action: AccessAction = "read",
		preview = false,
	): Promise<Record<string, unknown>> {
		return this.scopeForEffective(
			await this.effective(userId),
			resource,
			action,
			preview,
		);
	}

	private async scopeForEffective(
		effective: Awaited<ReturnType<AccessService["effective"]>>,
		resource: "company" | "contact" | "followup",
		action: AccessAction,
		preview = false,
	): Promise<Record<string, unknown>> {
		const { userId } = effective;
		const scopes = grantScopes(effective.grants, resource, action);
		if ((effective.enabled || preview) && !scopes.length)
			return { id: { in: [] } };
		const boundary =
			resource === "company"
				? { poolState: "PRIVATE" as const }
				: resource === "contact"
					? {
							OR: [
								{ companyId: null },
								{ company: { is: { poolState: "PRIVATE" as const } } },
							],
						}
					: { ...ordinaryActivityPoolBoundary() };
		if ((!effective.enabled && !preview) || scopes.includes("all"))
			return boundary;
		const owners = new Set<string>();
		if (scopes.includes("own")) owners.add(userId);
		if (scopes.includes("team") && effective.teamIds.length) {
			const members = await this.db.accessMember.findMany({
				where: { teamIds: { hasSome: effective.teamIds } },
				select: { userId: true },
			});
			for (const member of members) owners.add(member.userId);
			owners.add(userId);
		}
		if (scopes.includes("department") || scopes.includes("department_tree")) {
			for (const owner of await departmentOwnerIds(
				this.db,
				effective.teamIds,
				scopes.includes("department_tree"),
			))
				owners.add(owner);
		}
		const managed = scopes.includes("managed_department_tree")
			? await managedDepartmentScope(this.db, userId, effective.managedTeamIds)
			: { owners: [], excludedPeers: [] };
		const shared = scopes.includes("shared")
			? await this.db.accessRecordShare.findMany({
					where: { resource, userId },
					select: { recordId: true },
				})
			: [];
		const recordScope = {
			OR: [
				...(resource === "company"
					? (scopedCustomerOwners([...owners]).OR ?? [])
					: [
							{
								[resource === "followup" ? "createdById" : "ownerId"]: {
									in: [...owners],
								},
							},
						]),
				...(managed.owners.length
					? resource === "company"
						? [
								{
									AND: [
										scopedCustomerOwners(managed.owners),
										{
											OR: [
												{ ownerId: null },
												{ ownerId: { notIn: managed.excludedPeers } },
											],
										},
									],
								},
							]
						: [
								{
									[resource === "followup" ? "createdById" : "ownerId"]: {
										in: managed.owners,
									},
								},
							]
					: []),
				{ id: { in: shared.map((row) => row.recordId) } },
			],
		};
		return { AND: [boundary, recordScope] };
	}

	async duplicateSearchScopes(userId: string) {
		const effective = await this.assertActions(userId, "company", [
			"duplicate_search",
			"read",
		]);
		const [company, contact] = await Promise.all([
			this.scopeForEffective(effective, "company", "read"),
			this.scopeForEffective(effective, "contact", "read"),
		]);
		const poolReadable = grantScopes(
			effective.grants,
			"customer_pool",
			"read",
		).includes("all");
		const organization = await readCustomerDuplicateScope(this.db);
		const ordinary = {
			company: poolReadable
				? { OR: [company, { poolState: "PUBLIC" as const }] }
				: company,
			contact:
				poolReadable &&
				grantScopes(effective.grants, "contact", "read").includes("all")
					? {
							OR: [
								contact,
								{ company: { is: { poolState: "PUBLIC" as const } } },
							],
						}
					: contact,
		};
		if (organization.activeDuplicateScope === "COMPANY") return ordinary;
		const memberships = await this.db.customerPoolGroupMember.findMany({
			where: { userId },
			select: { groupId: true },
		});
		const groupScope = {
			poolGroupId: { in: memberships.map((member) => member.groupId) },
		};
		return {
			company: { AND: [groupScope, ordinary.company] },
			contact: { AND: [{ company: { is: groupScope } }, ordinary.contact] },
		};
	}

	async requestContext(
		userId: string,
		path: string,
		mutation: boolean,
		authorization?: RequestAuthorization,
	): Promise<AccessContext | null> {
		if (authorization && authorization.userId !== userId)
			throw new ForbiddenException("请求用户与授权用户不一致");
		if (path === "settings.aiStatus" && !mutation) return null;
		const effective = await (authorization?.effective() ??
			this.effective(userId));
		const context = await this.baseRequestContext(
			userId,
			path,
			mutation,
			effective,
		);
		const fieldAccess =
			authorization && !mutation
				? await authorization.queryFields()
				: await new CustomerFieldAccessService(this.db).effective(
						userId,
						undefined,
						authorization ? effective.systemRole : undefined,
					);
		if (!fieldAccess) return context;
		const alias = path.split(".")[0];
		return {
			...(context ?? { userId, grants: [], scopes: {} }),
			fieldAccess,
			fieldObject:
				alias === "customerPool"
					? "customer_pool"
					: alias === "companies"
						? "company"
						: undefined,
		};
	}
	private async baseRequestContext(
		userId: string,
		path: string,
		mutation: boolean,
		effective: Awaited<ReturnType<AccessService["effective"]>>,
	): Promise<AccessContext | null> {
		const [requestAlias, requestProcedure] = path.split(".");
		if (requestAlias === "pdfTools")
			return { userId, grants: effective.grants, scopes: {} };
		if (requestAlias === "websiteInquiry") {
			const procedures = mutation
				? ["change", "saveSettings", "markReminderRead"]
				: [
						"list",
						"detail",
						"members",
						"settings",
						"getMine",
						"unreadSummary",
						"reminderDetail",
						"owners",
					];
			if (!procedures.includes(requestProcedure ?? ""))
				throw new ForbiddenException("没有执行此询盘操作的权限");
			const action = ["saveSettings", "settings"].includes(
				requestProcedure ?? "",
			)
				? "manage"
				: requestProcedure === "members"
					? "assign"
					: "read";
			if (
				![
					"change",
					"getMine",
					"unreadSummary",
					"reminderDetail",
					"markReminderRead",
				].includes(requestProcedure ?? "") &&
				!grantScopes(effective.grants, "website_inquiry", action).includes(
					"all",
				)
			)
				throw new ForbiddenException("没有执行此询盘操作的权限");
			return { userId, grants: effective.grants, scopes: {} };
		}
		if (requestAlias === "partnerReviews") {
			if (
				mutation
					? path !== "partnerReviews.decide"
					: !["partnerReviews.list", "partnerReviews.formOptions"].includes(
							path,
						)
			)
				throw new ForbiddenException("没有执行此档案审核操作的权限");
			return { userId, grants: effective.grants, scopes: {} };
		}
		if (requestAlias === "shipments") {
			const rule = Object.hasOwn(shipmentProcedures, requestProcedure ?? "")
				? shipmentProcedures[
						requestProcedure as keyof typeof shipmentProcedures
					]
				: undefined;
			if (
				!rule ||
				!grantScopes(effective.grants, rule.resource, "read").length ||
				mutation !== rule.actions.length > 0 ||
				(mutation &&
					!(rule.actions as readonly AccessAction[]).some(
						(action) =>
							grantScopes(effective.grants, rule.resource, action).length,
					))
			)
				throw new ForbiddenException("没有执行此出运或物流操作的权限");
			return {
				userId,
				grants: effective.grants,
				resource: rule.resource,
				scopes: {},
			};
		}
		if (requestAlias === "feedback") {
			const queries = new Set(["unreadSummary", "list", "detail"]);
			const mutations = new Set([
				"create",
				"update",
				"markRead",
				"markAllRead",
			]);
			const allowed = mutation
				? mutations.has(requestProcedure ?? "")
				: queries.has(requestProcedure ?? "");
			if (!allowed) throw new ForbiddenException("没有执行此反馈操作的权限");
			return {
				userId,
				grants: effective.grants,
				scopes: {},
			};
		}
		if (requestAlias === "suppliers") {
			const rule = Object.hasOwn(supplierProcedures, requestProcedure ?? "")
				? supplierProcedures[
						requestProcedure as keyof typeof supplierProcedures
					]
				: undefined;
			if (
				!rule ||
				!grantScopes(effective.grants, "supplier", "read").length ||
				mutation !== rule.actions.length > 0 ||
				(mutation &&
					!(
						rule.resource === "supplier_bank_account" &&
						grantScopes(effective.grants, "supplier", "update").length
					) &&
					!(rule.actions as readonly AccessAction[]).some(
						(action) =>
							grantScopes(effective.grants, rule.resource, action).length,
					))
			)
				throw new ForbiddenException("没有执行此供应商操作的权限");
			return {
				userId,
				grants: effective.grants,
				resource: rule.resource,
				scopes: {},
			};
		}
		const purchaseOrderActions = mutation
			? purchaseOrderMutations.get(path)
			: undefined;
		if (purchaseOrderActions || (!mutation && purchaseOrderQueries.has(path))) {
			if (
				!grantScopes(effective.grants, "purchase_order", "read").length ||
				(purchaseOrderActions &&
					!purchaseOrderActions.some(
						(action) =>
							grantScopes(effective.grants, "purchase_order", action).length,
					))
			)
				throw new ForbiddenException("没有执行此采购操作的权限");
			return {
				userId,
				grants: effective.grants,
				resource: "purchase_order",
				scopes: {},
			};
		}
		const financeRule = financeProcedures[path];
		if (financeRule) {
			const has = (resource: AccessResource, action: AccessAction) =>
				grantScopes(effective.grants, resource, action).length > 0;
			if (
				mutation !== financeRule.mutation ||
				!financeRule.read.some(([resource, action]) => has(resource, action)) ||
				(financeRule.write.length &&
					!financeRule.write.some(([resource, action]) =>
						has(resource, action),
					))
			)
				throw new ForbiddenException("没有执行此财务操作的权限");
			return {
				userId,
				grants: effective.grants,
				resource: financeRule.read[0]?.[0],
				scopes: {},
			};
		}
		if (
			mutation &&
			[
				"salesOrderSettings.saveStatus",
				"salesOrderSettings.deleteStatus",
				"salesOrderSettings.setTransition",
				"deals.savePaymentPlan",
			].includes(path) &&
			effective.enabled &&
			grantScopes(effective.grants, "settings", "manage_orders").includes("all")
		)
			return { userId, grants: effective.grants, scopes: {} };
		if (path === "companies.duplicateSearch") {
			if (mutation) throw new ForbiddenException("查重仅支持读取");
			const scope = await this.duplicateSearchScopes(userId);
			return {
				userId,
				grants: effective.grants,
				resource: "company" as const,
				action: "duplicate_search" as const,
				scopes: { Company: scope.company, Contact: scope.contact },
				writeScopes: {
					Company: { id: { in: [] } },
					Contact: { id: { in: [] } },
				},
			};
		}
		if (
			["companies.listPreference", "companies.saveListPreference"].includes(
				path,
			)
		) {
			await this.assert(
				userId,
				grantScopes(effective.grants, "company", "read").length
					? "company"
					: "customer_pool",
				"read",
			);
			return {
				userId,
				grants: effective.grants,
				resource: "company",
				action: "read",
				scopes: {
					CustomerListPreference: { userId },
					CustomerSegment: { userId },
				},
				writeScopes: {
					CustomerListPreference: { userId },
					CustomerSegment: { id: { in: [] } },
				},
			};
		}
		if (
			[
				"companies.duplicateSearchPreferences",
				"companies.saveDuplicateSearchPreferences",
			].includes(path)
		) {
			if (
				!grantScopes(effective.grants, "company", "duplicate_search").includes(
					"all",
				) ||
				(effective.enabled &&
					!grantScopes(effective.grants, "company", "read").length)
			)
				throw new ForbiddenException("没有查重偏好访问权限");
			return {
				userId,
				grants: effective.grants,
				resource: "company",
				action: "duplicate_search",
				scopes: {},
				writeScopes: {},
			};
		}
		if (path.startsWith("customerRecycle.")) {
			if (
				!grantScopes(
					effective.grants,
					"settings",
					"manage_recycle_bin",
				).includes("all")
			)
				throw new ForbiddenException("没有回收站操作资格");
			return {
				userId,
				grants: effective.grants,
				resource: "settings",
				action: "manage_recycle_bin",
				scopes: {},
			};
		}
		if (
			effective.enabled &&
			[
				"inspect",
				"poolGroups",
				"preview",
				"start",
				"run",
				"job",
				"cancel",
				"errors",
				"history",
			].some((procedure) => path === `customerImport.${procedure}`)
		) {
			if (
				!grantScopes(effective.grants, "company", "create").length &&
				!grantScopes(effective.grants, "customer_pool", "create").includes(
					"all",
				)
			)
				throw new ForbiddenException("没有客户或公海客户创建权限");
			const scopes = {
				CustomerImportJob: { createdById: userId },
				CustomerImportRow: { job: { is: { createdById: userId } } },
				Company: { id: { in: [] } },
				Contact: { id: { in: [] } },
			};
			return { userId, grants: effective.grants, scopes, writeScopes: scopes };
		}
		if (
			(mutation
				? [
						"approverRestrictions.save",
						"approverRestrictions.remove",
						"workflowRules.save",
					]
				: ["approverRestrictions.list", "workflowRules.list"]
			).includes(path)
		) {
			await requireWorkspaceAdmin(this.db, userId);
			return {
				userId,
				grants: effective.grants,
				resource: "settings",
				action: "manage",
				scopes: {},
			};
		}
		if (
			mutation &&
			["deals.submitSalesOrder", "deals.saveSalesMilestone"].includes(path)
		) {
			return {
				userId,
				grants: effective.grants,
				resource: "sales_order",
				action:
					path === "deals.saveSalesMilestone" &&
					grantScopes(effective.grants, "sales_order", "track").includes("all")
						? "track"
						: undefined,
				scopes: {},
				writeScopes: { Company: { id: { in: [] } } },
			};
		}
		if (!effective.enabled) {
			const visibility = await customerPoolDealVisibility(this.db, userId);
			if (path.startsWith("quotations.")) {
				const privateCompany = { poolState: "PRIVATE" };
				const privateDeal = {
					AND: [visibility, { company: { is: privateCompany } }],
				};
				const quotation = {
					OR: [
						{ deal: { is: privateDeal } },
						{ dealId: null, company: { is: privateCompany } },
					],
				};
				const scopes: AccessContext["scopes"] = {
					Company: privateCompany,
					Deal: privateDeal,
					Quotation: quotation,
					QuotationItem: { quotation: { is: quotation } },
				};
				const writeScopes: AccessContext["scopes"] = {
					Company: ["owner", "admin"].includes(effective.systemRole)
						? privateCompany
						: { ...privateCompany, ownerId: userId },
				};
				if (
					!mutation &&
					grantScopes(effective.grants, "customer_pool", "read").length
				)
					widenPublicPoolDealReads(
						scopes,
						writeScopes,
						poolDealReadScope(userId, effective.grants),
					);
				return { userId, grants: effective.grants, scopes, writeScopes };
			}
			if (!Object.keys(visibility).length) return null;
			const scopes: AccessContext["scopes"] = { Deal: visibility };
			scopes.Sample = {
				OR: [
					{ deal: { is: visibility } },
					{ dealId: null, company: { is: { poolState: "PRIVATE" } } },
				],
			};
			scopes.Quotation = {
				OR: [{ dealId: null }, { deal: { is: visibility } }],
			};
			scopes.SalesOrder = {
				OR: [{ dealId: null }, { deal: { is: visibility } }],
			};
			scopes.Payment = { order: { is: scopes.SalesOrder } };
			scopes.SalesOrderItem = { order: { is: scopes.SalesOrder } };
			scopes.QuotationItem = { quotation: { is: scopes.Quotation } };
			scopes.DealContact = { deal: { is: visibility } };
			scopes.Activity = {
				OR: [{ dealId: null }, { deal: { is: visibility } }],
			};
			scopes.AgentConversation = {
				OR: [{ dealId: null }, { deal: { is: visibility } }],
			};
			return { userId, grants: [], scopes };
		}
		const [alias, procedure = ""] = path.split(".");
		let resource: AccessResource | undefined = (
			{
				companies: "company",
				products: "product",
				customerPool: "customer_pool",
				customerSettings: "settings",
				customerMatching: "settings",
				customerDuplicate: "settings",
				customerPoolOrganizations: "settings",
				customerImport: "company",
				customerExportJobs: "company",
				contacts: "contact",
				activities: "followup",
				google: "mail",
				mailLibrary: "mail",
				mailContacts: "mail",
				mailCustomer: "mail",
				mailWork: "mail",
				mailSharing: "mail",
				mailAccounts: "mail",
				mailSettings: "mail",
				mailOrganization: "mail",
				mailAutomation: "mail",
				mailImport: "mail",
				mailSubordinates: "mail",
				accessHierarchy: "settings",
				users: "user",
				settings: "settings",
				sso: "settings",
				workspace: "settings",
			} as Record<string, AccessResource>
		)[alias ?? ""];
		let action: AccessAction = "read";
		if (alias === "customerSharing") resource = "company";
		if (alias === "customerOwnership") resource = "company";
		if (
			[
				"customerImport.job",
				"customerImport.history",
				"customerImport.errors",
			].includes(path)
		)
			action = "create";
		if (
			[
				"customerSettings.tags",
				"customerSettings.tagOptions",
				"customerSettings.savePrivateTag",
				"customerSettings.deletePrivateTag",
			].includes(path)
		)
			resource = "company";
		if (
			[
				"companies.followUpMentions",
				"companies.markFollowUpMentionRead",
				"companies.followUpSnippets",
				"companies.saveFollowUpSnippets",
			].includes(path)
		)
			resource = "followup";
		if (path === "customerSettings.groupOptions") resource = "company";
		if (
			!mutation &&
			[
				"customerSettings.myFollowTasks",
				"customerSettings.myFollowTaskReminders",
				"customerSettings.myMailReplyTasks",
				"customerSettings.myMailReplyTaskReminders",
			].includes(path)
		)
			resource = "company";
		if (path === "customerSettings.businessTypeOptions") resource = "company";
		if (path === "customerSettings.stageOptions") resource = "company";
		if (path === "customerFields.createOptions") {
			resource = "company";
			action = "create";
		}
		if (path === "companies.customerNumberPreview") action = "create";
		if (path === "customerSettings.assignGroups") resource = "company";
		if (path === "customerSettings.assignTags") resource = "company";
		if (path === "customerSettings.applyBulkTags") resource = "company";
		if (
			!mutation &&
			[
				"workspace.get",
				"customerSettings.sourceOptions",
				"users.me",
				"google.status",
				"google.zohoStatus",
				"google.mailRuntime",
			].includes(path)
		)
			resource = undefined;
		if (path === "workspace.members") resource = "user";
		if (
			alias === "products" &&
			["specifications", "specificationGroups"].includes(procedure ?? "")
		)
			action = "manage";
		if (mutation) {
			action =
				procedure === "create" ||
				procedure === "startCompose" ||
				path === "companies.aiExtract"
					? "create"
					: /send|recoverSend/i.test(procedure)
						? "send"
						: /delete|trash|purge/i.test(procedure)
							? "delete"
							: /complete/i.test(procedure)
								? "complete"
								: /share|grant|revoke/i.test(procedure) &&
										["mailSharing", "mailAccounts"].includes(alias ?? "")
									? "share"
									: /createCustomer|linkCustomer|linkInquiry|AutoCreate|relink|suppress/i.test(
												procedure,
											)
										? "intake"
										: "update";
			if (resource === "settings") {
				action =
					alias === "customerSettings"
						? "manage_customer"
						: ["customerMatching", "customerDuplicate"].includes(alias ?? "") ||
								path === "customerPoolOrganizations.duplicateScope"
							? "manage_duplicate"
							: alias === "customerPoolOrganizations"
								? "manage_pool_groups"
								: "manage";
			}
			if (
				alias === "products" &&
				[
					"saveCategoryCatalog",
					"createSpecification",
					"createSpecificationGroup",
					"updateSpecificationGroup",
					"updateSpecification",
					"updateSpecificationValue",
					"createSpecificationValue",
					"deleteSpecificationValue",
					"deleteSpecification",
					"deleteSpecificationGroup",
				].includes(procedure ?? "")
			)
				action = "manage";
			if (path === "companies.creationPoolGroups") action = "create";
			if (path === "companies.generateCustomerAnalysis") action = "read";
			if (path === "companies.createSchedule") {
				resource = "followup";
				action = "create";
			}
			if (path === "companies.cancelSchedule") {
				resource = "followup";
				action = "delete";
			}
			if (
				["companies.updateSchedule", "companies.completeSchedule"].includes(
					path,
				)
			) {
				resource = "followup";
				action = "update";
			}
			if (path === "companies.exportSelected") action = "export";
			if (path === "companies.releaseToPool") action = "release";
			if (path === "companies.merge" || path === "companies.mergeBatch")
				action = "merge";
			if (path === "companies.transferOwner") action = "assign";
			if (path === "companies.reassignOwner") action = "reassign";
			if (path === "companies.cancelFollowing") action = "cancel_following";
			if (path === "companies.shareFollowingMember") action = "share";
			if (path === "companies.removeFollowingMember")
				action = "remove_follower";
			if (
				[
					"companies.followUpMentions",
					"companies.markFollowUpMentionRead",
				].includes(path)
			)
				action = "read";
			if (
				[
					"companies.followUpSnippets",
					"companies.saveFollowUpSnippets",
				].includes(path)
			)
				action = "create";
			if (path === "companies.bulkFollowUp") action = "bulk_followup";
			if (path === "google.purgeThreads") action = "purge";
			if (path === "customerSettings.deletePrivateTag") action = "update";
			if (
				[
					"companies.setFollow",
					"companies.markScheduleReminderRead",
					"companies.saveScheduleNotificationPreferences",
					"companies.acknowledgeScheduleDesktop",
					"companies.saveScheduleEditorPreferences",
					"companies.setFollows",
					"companies.saveSegment",
					"companies.deleteSegment",
				].includes(path)
			)
				action = "read";
			if (
				[
					"customerImport.preview",
					"customerImport.remainingPreview",
					"customerImport.remainingApply",
					"customerImport.inspect",
					"customerImport.start",
					"customerImport.run",
					"customerImport.cancel",
				].includes(path)
			)
				action = "create";
			if (
				["mailAutomation.cancelSchedule", "mailAutomation.bulkAction"].includes(
					path,
				)
			)
				action = "read";
		}
		if (mutation && path === "deals.reviewSalesOrder") {
			resource = "sales_order";
			action = "approve";
		}
		if (path === "customerPool.setFollow") action = "read";
		if (path === "customerPool.updateProfile") action = "update";
		if (alias === "customerExportJobs")
			action = ["start", "startFiltered"].includes(procedure)
				? "export"
				: "read";
		if (alias === "customerSharing") action = "share";
		if (alias === "customerOwnership") action = "read";
		if (
			["companies.claimFromPool", "companies.poolClaimConfiguration"].includes(
				path,
			)
		) {
			if (
				!grantScopes(effective.grants, "customer_pool", "read").includes(
					"all",
				) ||
				!grantScopes(effective.grants, "customer_pool", "claim").includes("all")
			)
				throw new ForbiddenException("没有读取全部公海客户或领取的权限");
			return {
				userId,
				grants: effective.grants,
				resource: "customer_pool",
				action: "claim",
				scopes: {},
			};
		}
		if (resource && !grantScopes(effective.grants, resource, action).length)
			throw new ForbiddenException("没有执行此操作的权限");
		if (resource === "customer_pool") {
			if (
				(mutation &&
					path !== "customerPool.setFollow" &&
					path !== "customerPool.moveGroups" &&
					path !== "customerPool.updateProfile" &&
					path !== "customerPool.documentMove") ||
				!grantScopes(effective.grants, resource, "read").includes("all") ||
				([
					"customerPool.moveGroups",
					"customerPool.documentMove",
					"customerPool.updateProfile",
				].includes(path) &&
					!grantScopes(effective.grants, resource, "update").includes("all"))
			)
				throw new ForbiddenException("当前公海读取范围尚不支持此操作");
			return {
				userId,
				grants: effective.grants,
				resource,
				action,
				scopes: {
					Company: { poolState: "PUBLIC" },
					CustomerDocument: { company: { is: { poolState: "PUBLIC" } } },
					CustomerDocumentFolder: { company: { is: { poolState: "PUBLIC" } } },
					CustomerGroupMembership: { company: { is: { poolState: "PUBLIC" } } },
					CustomerHistoryEvent: { company: { is: { poolState: "PUBLIC" } } },
					Contact: { id: { in: [] } },
					Deal: { id: { in: [] } },
					Activity: { id: { in: [] } },
					CustomerFollow: { userId, company: { is: { poolState: "PUBLIC" } } },
					CustomerTag: {
						OR: [
							{ scope: "COMPANY", ownerId: null },
							{ scope: "PRIVATE", ownerId: userId },
						],
					},
				},
				writeScopes: {
					Company:
						path === "customerPool.updateProfile"
							? { poolState: "PUBLIC" }
							: { id: { in: [] } },
					CustomerDocument: {
						company: {
							is:
								path === "customerPool.documentMove"
									? { poolState: "PUBLIC" }
									: { id: { in: [] } },
						},
					},
					CustomerDocumentFolder: { id: { in: [] } },
					CustomerGroupMembership: {
						company: {
							is:
								path === "customerPool.moveGroups"
									? { poolState: "PUBLIC" }
									: { id: { in: [] } },
						},
					},
					CustomerHistoryEvent: {
						company: {
							is: [
								"customerPool.moveGroups",
								"customerPool.updateProfile",
							].includes(path)
								? { poolState: "PUBLIC" }
								: { id: { in: [] } },
						},
					},
					Contact: { id: { in: [] } },
					Deal: { id: { in: [] } },
					Activity: { id: { in: [] } },
					CustomerFollow:
						path === "customerPool.setFollow"
							? { userId, company: { is: { poolState: "PUBLIC" } } }
							: { companyId: { in: [] } },
				},
			};
		}
		if (
			mutation &&
			!resource &&
			alias !== "access" &&
			alias !== "conversations" &&
			!grantScopes(effective.grants, "company", "update").length
		)
			throw new ForbiddenException("没有执行此操作的权限");
		const safeScope = async (value: "company" | "contact" | "followup") =>
			grantScopes(effective.grants, value, "read").length
				? this.scopeForEffective(effective, value, "read")
				: { id: { in: [] } };
		const [company, contact, activity] = await Promise.all([
			safeScope("company"),
			safeScope("contact"),
			safeScope("followup"),
		]);
		const scopes: AccessContext["scopes"] = {
			CustomerImportJob: { createdById: userId },
			CustomerFollow: { userId, company: { is: company } },
			CustomerImportRow: { job: { is: { createdById: userId } } },
			CustomerTag: {
				OR: [
					{ scope: "COMPANY", ownerId: null },
					{ scope: "PRIVATE", ownerId: userId },
				],
			},
			Company: company,
			Contact: contact,
			Activity: activity,
			CompanyEnrichment: { company: { is: company } },
			CustomerGroupMembership: { company: { is: company } },
			CustomerTagAssignment: {
				AND: [
					{ company: { is: company } },
					{
						tag: {
							is: {
								OR: [
									{ scope: "COMPANY", ownerId: null },
									{ scope: "PRIVATE", ownerId: userId },
								],
							},
						},
					},
				],
			},
			ContactFact: { contact: { is: contact } },
			ContactBrief: { contact: { is: contact } },
			Deal: {
				AND: [
					{ company: { is: company } },
					await customerPoolDealVisibility(this.db, userId),
				],
			},
		};
		scopes.Sample = {
			OR: [
				{ deal: { is: scopes.Deal } },
				{ dealId: null, company: { is: company } },
			],
		};
		scopes.SampleRevision = { sample: { is: scopes.Sample } };
		const ordinaryOrders = {
			OR: [
				{ deal: { is: scopes.Deal } },
				{ dealId: null, company: { is: company } },
			],
		};
		scopes.Quotation = {
			OR: [
				ordinaryOrders,
				{
					dealId: null,
					company: { is: sharedCustomerResource(userId, "ORDERS") },
				},
			],
		};
		scopes.SalesOrder = {
			OR: [
				ordinaryOrders,
				{ company: { is: sharedCustomerResource(userId, "ORDERS") } },
			],
		};
		scopes.Payment = { order: { is: scopes.SalesOrder } };
		scopes.SalesOrderItem = { order: { is: scopes.SalesOrder } };
		scopes.QuotationItem = { quotation: { is: scopes.Quotation } };
		scopes.DealContact = {
			AND: [{ deal: { is: scopes.Deal } }, { contact: { is: contact } }],
		};
		scopes.AgentConversation = {
			userId,
			AND: [
				{ OR: [{ companyId: null }, { company: { is: company } }] },
				{ OR: [{ contactId: null }, { contact: { is: contact } }] },
				{ OR: [{ dealId: null }, { deal: { is: scopes.Deal } }] },
			],
		};
		scopes.AgentTask = { userId };
		if (!grantScopes(effective.grants, "mail", "read").length) {
			scopes.Activity = {
				AND: [activity, mailActivityScope({ id: { in: [] } })],
			};
			for (const model of [
				"EmailThread",
				"EmailMessage",
				"EmailAttachment",
				"EmailDraft",
				"EmailSendAttempt",
				"EmailSendAttemptAttachment",
				"EmailDraftAttachment",
				"MailWork",
			])
				scopes[model] =
					model === "MailWork" ? { threadId: { in: [] } } : { id: { in: [] } };
		} else {
			const grants = await this.db.accessMailboxGrant.findMany({
				where: { recipientId: userId, canRead: true },
				select: { ownerId: true },
			});
			const activeOwners = await this.db.member.findMany({
				where: {
					organizationId: WORKSPACE_ID,
					userId: { in: grants.map((grant) => grant.ownerId) },
					user: { disabledAt: null },
				},
				select: { userId: true },
			});
			const messages = {
				OR: [
					ownMailMessages(userId),
					{
						thread: { company: { is: sharedCustomerResource(userId, "MAIL") } },
					},
					{
						syncs: {
							some: {
								userId: { in: activeOwners.map((member) => member.userId) },
								source: { not: "crm-distribution" },
								OR: [
									{ mailboxAccountId: null },
									{
										mailboxAccount: {
											legacyDefault: true,
											grants: { none: { recipientId: userId } },
										},
									},
								],
							},
						},
					},
					{
						syncs: {
							some: {
								source: { not: "crm-distribution" },
								mailboxAccount: {
									user: {
										disabledAt: null,
										members: { some: { organizationId: WORKSPACE_ID } },
									},
									grants: { some: { recipientId: userId, canRead: true } },
								},
							},
						},
					},
				],
			};
			scopes.EmailMessage = messages;
			scopes.EmailThread = { messages: { some: messages } };
			scopes.EmailAttachment = { message: { is: messages } };
			scopes.Activity = { AND: [activity, mailActivityScope(messages)] };
		}
		scopes.MailWork = { thread: { is: scopes.EmailThread } };
		scopes.MailWorkEvent = { work: { is: scopes.MailWork } };
		if (grantScopes(effective.grants, "mail", "read").length) {
			scopes.EmailDraft = { userId };
			scopes.EmailSendAttempt = { userId };
			scopes.EmailSendAttemptAttachment = { attempt: { is: { userId } } };
			scopes.EmailDraftAttachment = { draft: { is: { userId } } };
		}
		scopes.CalendarEvent = {
			OR: [
				{ syncedByUserId: userId },
				{ syncs: { some: { userId } } },
				{ company: { is: sharedCustomerResource(userId, "CALENDAR") } },
			],
		};
		scopes.CalendarAttendee = { event: { is: scopes.CalendarEvent } };
		if (grantScopes(effective.grants, "followup", "read").length) {
			scopes.Activity = {
				OR: [
					scopes.Activity,
					{
						AND: [
							ordinaryActivityPoolBoundary(),
							{ company: { is: company } },
							{
								calendarEvent: {
									is: {
										company: { is: sharedCustomerResource(userId, "CALENDAR") },
									},
								},
							},
						],
					},
				],
			};
		}
		const personalMail = grantScopes(effective.grants, "mail", "read").length
			? { userId }
			: { userId: { in: [] } };
		for (const model of [
			"MailPreference",
			"MailQuickText",
			"MailPersonalState",
			"MailFolder",
			"MailLabel",
			"MailLabelMessage",
			"MailRule",
			"MailBlacklist",
			"MailSendJob",
			"MailBulkJob",
			"MailImportJob",
			"MailTracking",
		])
			scopes[model] = personalMail;
		scopes.MailTrackingEvent = { tracking: { is: personalMail } };
		scopes.MailImportEntry = { job: { is: personalMail } };
		const legacyOwners = await this.db.accessMailboxGrant.findMany({
			where: {
				recipientId: userId,
				OR: [{ canRead: true }, { canSend: true }, { canDownload: true }],
			},
			select: { ownerId: true },
		});
		scopes.MailboxAccount = {
			user: {
				disabledAt: null,
				members: { some: { organizationId: WORKSPACE_ID } },
			},
			OR: [
				{ userId },
				{
					grants: {
						some: {
							recipientId: userId,
							OR: [{ canRead: true }, { canSend: true }, { canDownload: true }],
						},
					},
				},
				{
					legacyDefault: true,
					userId: { in: legacyOwners.map((grant) => grant.ownerId) },
				},
			],
		};
		scopes.MailboxAlias = { mailboxAccount: { is: scopes.MailboxAccount } };
		scopes.MailboxAccountFolder = {
			mailboxAccount: { is: scopes.MailboxAccount },
		};
		scopes.MailboxAccountGrant = {
			OR: [{ recipientId: userId }, { mailboxAccount: { userId } }],
		};
		scopes.MailboxSync = personalMail;
		const legacyReadOwners = await this.db.accessMailboxGrant.findMany({
			where: { recipientId: userId, canRead: true },
			select: { ownerId: true },
		});
		scopes.EmailMessageSync = {
			message: { is: scopes.EmailMessage },
			OR: [
				{ userId },
				{
					source: { not: "crm-distribution" },
					mailboxAccount: {
						user: {
							disabledAt: null,
							members: { some: { organizationId: WORKSPACE_ID } },
						},
						grants: { some: { recipientId: userId, canRead: true } },
					},
				},
				{
					source: { not: "crm-distribution" },
					userId: { in: legacyReadOwners.map((grant) => grant.ownerId) },
					user: {
						disabledAt: null,
						members: { some: { organizationId: WORKSPACE_ID } },
					},
					OR: [
						{ mailboxAccountId: null },
						{
							mailboxAccount: {
								legacyDefault: true,
								grants: { none: { recipientId: userId } },
							},
						},
					],
				},
			],
		};
		const writeScopes: AccessContext["scopes"] = {};
		writeScopes.SalesOrder = ordinaryOrders;
		writeScopes.SalesOrderItem = { order: { is: ordinaryOrders } };
		writeScopes.Payment = { order: { is: ordinaryOrders } };
		writeScopes.CalendarEvent = {
			OR: [{ syncedByUserId: userId }, { syncs: { some: { userId } } }],
		};
		writeScopes.CalendarAttendee = { event: { is: writeScopes.CalendarEvent } };
		scopes.CustomerSegment = { userId };
		writeScopes.CustomerSegment = { userId };
		scopes.MailReadReceipt = { userId, message: { is: scopes.EmailMessage } };
		scopes.MailDistribution = { message: { is: scopes.EmailMessage } };
		writeScopes.MailDistribution = { actorId: userId };
		writeScopes.MailReadReceipt = {
			userId,
			mailboxAccount: { is: { userId } },
		};
		writeScopes.MailboxAccount = { userId };
		writeScopes.MailboxAlias = { mailboxAccount: { is: { userId } } };
		writeScopes.MailboxAccountFolder = { mailboxAccount: { is: { userId } } };
		writeScopes.MailboxAccountGrant = { mailboxAccount: { is: { userId } } };
		for (const [model, value] of [
			["Company", "company"],
			["Contact", "contact"],
			["Activity", "followup"],
		] as const) {
			const writeAction = resource === value && mutation ? action : "update";
			writeScopes[model] = grantScopes(effective.grants, value, writeAction)
				.length
				? await this.scopeForEffective(effective, value, writeAction)
				: { id: { in: [] } };
		}
		writeScopes.Quotation = {
			OR: [
				{ deal: { is: scopes.Deal } },
				{ dealId: null, company: { is: writeScopes.Company } },
			],
		};
		writeScopes.Sample = {
			OR: [
				{ deal: { is: scopes.Deal } },
				{ dealId: null, company: { is: writeScopes.Company } },
			],
		};
		writeScopes.QuotationItem = { quotation: { is: writeScopes.Quotation } };
		writeScopes.CompanyEnrichment = { company: { is: writeScopes.Company } };
		writeScopes.CustomerGroupMembership = {
			company: { is: writeScopes.Company },
		};
		writeScopes.CustomerImportJob = { createdById: userId };
		writeScopes.CustomerFollow = { userId, company: { is: scopes.Company } };
		writeScopes.CustomerImportRow = { job: { is: { createdById: userId } } };
		writeScopes.CustomerSource = grantScopes(
			effective.grants,
			"settings",
			"manage",
		).includes("all")
			? {}
			: { id: { in: [] } };
		writeScopes.CustomerTag = {
			OR: [
				{ scope: "PRIVATE", ownerId: userId },
				...(grantScopes(effective.grants, "settings", "manage").includes("all")
					? [{ scope: "COMPANY", ownerId: null }]
					: []),
			],
		};
		writeScopes.CustomerTagAssignment = {
			AND: [
				{ company: { is: writeScopes.Company } },
				{ tag: { is: scopes.CustomerTag } },
			],
		};
		writeScopes.ContactFact = { contact: { is: writeScopes.Contact } };
		writeScopes.ContactBrief = { contact: { is: writeScopes.Contact } };
		if (
			mutation &&
			(path === "companies.merge" || path === "companies.mergeBatch")
		) {
			const mergeCompany = await this.scopeForEffective(
				effective,
				"company",
				"merge",
				true,
			);
			for (const model of [
				"Contact",
				"Deal",
				"Quotation",
				"Sample",
				"SalesOrder",
				"Activity",
				"EmailThread",
				"CalendarEvent",
				"AgentConversation",
				"CustomerHistoryEvent",
				"CustomerFollowTask",
				"CustomerMailReplyTask",
			] as const)
				writeScopes[model] = { company: { is: mergeCompany } };
			const mergeCompanies = await this.db.company.findMany({
				where: mergeCompany,
				select: { id: true },
			});
			writeScopes.AgentTask = {
				companyId: { in: mergeCompanies.map((record) => record.id) },
			};
		}
		if (alias === "quotations" && !mutation)
			scopes.Company = {
				OR: [company, sharedCustomerResource(userId, "ORDERS")],
			};
		const publicPoolDealReads =
			!mutation &&
			(alias === "deals" ||
				(alias === "quotations" &&
					grantScopes(effective.grants, "customer_pool", "read").length > 0));
		if (publicPoolDealReads)
			widenPublicPoolDealReads(
				scopes,
				writeScopes,
				poolDealReadScope(userId, effective.grants),
			);
		if (
			!mutation &&
			["deals.orderList", "deals.order"].includes(path) &&
			grantScopes(effective.grants, "sales_order", "read").includes("all")
		) {
			const privateCompany = { poolState: "PRIVATE" };
			const deal = { company: { is: privateCompany } };
			const order = { company: { is: privateCompany } };
			for (const [model, extra] of Object.entries({
				Company: privateCompany,
				Deal: deal,
				SalesOrder: order,
				SalesOrderItem: { order: { is: order } },
				Payment: { order: { is: order } },
			})) {
				const original = scopes[model];
				if (!original) continue;
				writeScopes[model] ??= original;
				scopes[model] = { OR: [original, extra] };
			}
		}
		return {
			userId,
			grants: effective.grants,
			scopes,
			writeScopes,
			resource,
			action,
			publicPoolDealReads,
		};
	}

	async assertMailbox(
		userId: string,
		ownerId: string,
		action: "read" | "send" | "download",
	) {
		const effective = await this.assert(userId, "mail", action);
		await requireWorkspaceRole(this.db, ownerId);
		if (ownerId === userId) return;
		if (
			action === "send" &&
			(await this.db.zohoMailbox.count({
				where: { userId: ownerId, account: { legacyDefault: false } },
			}))
		)
			throw new ForbiddenException("请选择已单独获得代发授权的邮箱账户");
		if (!effective.enabled) {
			const legacy =
				action !== "send" &&
				(await this.db.mailboxShare.findUnique({
					where: { ownerId_recipientId: { ownerId, recipientId: userId } },
				}));
			if (!legacy) throw new ForbiddenException("未获得该邮箱的授权");
			return;
		}
		const grant = await this.db.accessMailboxGrant.findUnique({
			where: { ownerId_recipientId: { ownerId, recipientId: userId } },
		});
		if (
			!grant ||
			!(action === "read"
				? grant.canRead
				: action === "send"
					? grant.canSend
					: grant.canRead && grant.canDownload)
		)
			throw new ForbiddenException("该邮箱未授权此操作");
	}

	async subordinateMailOwners(userId: string, action: "read" | "download") {
		const effective = await this.effective(userId);
		if (
			!effective.enabled ||
			!grantScopes(effective.grants, "mail", action).includes(
				"managed_department_tree",
			) ||
			(action === "download" &&
				!grantScopes(effective.grants, "mail", "read").includes(
					"managed_department_tree",
				))
		)
			return [];
		const owners = await managedDepartmentOwnerIds(
			this.db,
			userId,
			effective.managedTeamIds,
		);
		const active = await this.db.member.findMany({
			where: {
				organizationId: WORKSPACE_ID,
				userId: { in: owners.filter((owner) => owner !== userId) },
				user: { disabledAt: null },
			},
			select: { user: { select: { id: true, name: true, email: true } } },
			orderBy: { user: { name: "asc" } },
		});
		return active.map((member) => member.user);
	}

	async assertSubordinateMailbox(
		userId: string,
		ownerId: string,
		action: "read" | "download",
	) {
		await requireWorkspaceRole(this.db, userId);
		const owners = await this.subordinateMailOwners(userId, action);
		if (!owners.some((owner) => owner.id === ownerId))
			throw new ForbiddenException("没有查看该下属邮件的权限");
	}

	async mailboxes(userId: string) {
		const effective = await this.effective(userId);
		const grants = effective.enabled
			? await this.db.accessMailboxGrant.findMany({
					where: { recipientId: userId },
				})
			: [];
		const rows = await this.db.zohoMailbox.findMany({
			where: {
				userId: { in: [userId, ...grants.map((grant) => grant.ownerId)] },
				OR: [{ account: null }, { account: { legacyDefault: true } }],
				user: {
					disabledAt: null,
					members: { some: { organizationId: WORKSPACE_ID } },
				},
			},
			select: { userId: true, email: true },
		});
		const legacyRows = rows.map((row) => {
			const grant = grants.find((entry) => entry.ownerId === row.userId);
			const allowed = (action: AccessAction) =>
				!effective.enabled ||
				grantScopes(effective.grants, "mail", action).length > 0;
			return {
				ownerId: row.userId,
				email: row.email,
				canRead: allowed("read") && (row.userId === userId || !!grant?.canRead),
				canSend: allowed("send") && (row.userId === userId || !!grant?.canSend),
				canDownload:
					allowed("download") &&
					(row.userId === userId || !!grant?.canDownload),
			};
		});
		const accounts = await this.db.mailboxAccount.findMany({
			where: {
				user: {
					disabledAt: null,
					members: { some: { organizationId: WORKSPACE_ID } },
				},
				OR: [
					{ userId },
					{ grants: { some: { recipientId: userId } } },
					{
						legacyDefault: true,
						userId: { in: grants.map((grant) => grant.ownerId) },
					},
				],
			},
		});
		const mapped = [];
		for (const account of accounts) {
			const capabilities = await accountCapabilities(this.db, userId, account);
			const aliases = await this.db.mailboxAlias.findMany({
				where: { mailboxAccountId: account.id, verifiedAt: { not: null } },
				select: { id: true, email: true, displayName: true },
			});
			mapped.push({
				...capabilities,
				ownerId: account.userId,
				email: account.email,
				accountId: account.id,
				provider: account.provider,
				enabled: account.enabled,
				aliases,
			});
		}
		return [
			...mapped,
			...legacyRows
				.filter(
					(row) =>
						!accounts.some(
							(account) =>
								account.legacyDefault && account.userId === row.ownerId,
						),
				)
				.map((row) => ({
					...row,
					accountId: null,
					provider: "ZOHO",
					enabled: true,
					aliases: [],
				})),
		];
	}

	async saveMailbox(
		actorId: string,
		input: {
			ownerId: string;
			recipientId: string;
			canRead: boolean;
			canSend: boolean;
			canDownload: boolean;
			version: number;
		},
	) {
		const role = await requireWorkspaceRole(this.db, actorId);
		await this.assert(actorId, "mail", "share");
		if (input.canDownload && !input.canRead)
			throw new BadRequestException("下载附件需要同时允许读取邮箱");
		if (actorId !== input.ownerId && role !== "owner")
			throw new ForbiddenException("只有邮箱所有者或工作区所有者可以授权邮箱");
		if (input.ownerId === input.recipientId)
			throw new BadRequestException("本人邮箱由业务角色控制，无需共享给自己");
		await requireWorkspaceRole(this.db, input.ownerId);
		await requireWorkspaceRole(this.db, input.recipientId);
		return changeMailboxPermissions(
			this.db,
			{
				actorId,
				ownerId: input.ownerId,
				recipientId: input.recipientId,
				action: "mailbox.grant",
			},
			async (tx) => {
				const where = {
					ownerId: input.ownerId,
					recipientId: input.recipientId,
				};
				const before = await tx.accessMailboxGrant.findUnique({
					where: { ownerId_recipientId: where },
				});
				const legacy = await tx.mailboxShare.findUnique({
					where: { ownerId_recipientId: where },
				});
				if ((before?.version ?? 0) !== input.version)
					throw new ConflictException("邮箱授权已改变，请刷新后重试");
				const data = {
					canRead: input.canRead,
					canSend: input.canSend,
					canDownload: input.canDownload,
				};
				if (before) {
					const changed = await tx.accessMailboxGrant.updateMany({
						where: { id: before.id, version: input.version },
						data: { ...data, version: { increment: 1 } },
					});
					if (!changed.count)
						throw new ConflictException("邮箱授权已改变，请刷新后重试");
				} else
					await tx.accessMailboxGrant.create({
						data: { ...where, ...data, version: 1 },
					});
				if (input.canRead)
					await tx.mailboxShare.upsert({
						where: { ownerId_recipientId: where },
						create: where,
						update: {},
					});
				else await tx.mailboxShare.deleteMany({ where });
				return {
					result: { ...where, ...data },
					before:
						before ??
						(legacy
							? { canRead: true, canSend: false, canDownload: true }
							: undefined),
					after: data,
				};
			},
		);
	}

	async chooseSender(
		userId: string,
		input: { draftId: string; ownerId: string; contentVersion: string },
	) {
		await this.assertMailbox(userId, input.ownerId, "send");
		const { DRAFT_SELECT, contentVersion, presentDraft } = await import(
			"../google/email-draft.service"
		);
		return this.db.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
			await tx.$queryRaw`SELECT id FROM "emailDraft" WHERE id = ${input.draftId} AND "userId" = ${userId} FOR UPDATE`;
			await assertMailDraftEditable(tx, input.draftId);
			const draft = await tx.emailDraft.findFirst({
				where: {
					id: input.draftId,
					userId,
					status: { in: ["DRAFT", "FAILED"] },
				},
				select: DRAFT_SELECT,
			});
			if (
				!draft ||
				draft.currentAttemptId ||
				contentVersion(draft) !== input.contentVersion
			)
				throw new ConflictException("草稿状态已改变，请刷新后重试");
			const updated = await tx.emailDraft.update({
				where: { id: draft.id },
				data: {
					senderOwnerId: input.ownerId === userId ? null : input.ownerId,
					senderAccountId: null,
					senderAliasId: null,
				},
				select: DRAFT_SELECT,
			});
			await tx.accessPolicy.updateMany({
				where: { id: WORKSPACE_ID },
				data: { version: { increment: 1 } },
			});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "mail.sender",
					targetId: draft.id,
					after: { ownerId: input.ownerId },
				},
			});
			return presentDraft(updated);
		});
	}

	async recordShares(actorId: string) {
		await requireWorkspaceAdmin(this.db, actorId);
		const shares = await this.db.accessRecordShare.findMany({
			orderBy: { createdAt: "desc" },
			take: 200,
		});
		return Promise.all(
			shares.map(async (share) => {
				const company =
					share.resource === "company"
						? await this.db.company.findUnique({
								where: { id: share.recordId },
								select: { name: true },
							})
						: null;
				const contact =
					share.resource === "contact"
						? await this.db.contact.findUnique({
								where: { id: share.recordId },
								select: { firstName: true, lastName: true },
							})
						: null;
				return {
					...share,
					recordName:
						company?.name ??
						(contact
							? [contact.firstName, contact.lastName].filter(Boolean).join(" ")
							: "跟进记录"),
				};
			}),
		);
	}

	async shareRecord(
		actorId: string,
		input: {
			resource: "company" | "contact" | "followup";
			recordId: string;
			userId: string;
			shared: boolean;
		},
	) {
		await requireWorkspaceAdmin(this.db, actorId);
		await requireWorkspaceRole(this.db, input.userId);
		const exists =
			input.resource === "company"
				? await this.db.company.count({ where: { id: input.recordId } })
				: input.resource === "contact"
					? await this.db.contact.count({ where: { id: input.recordId } })
					: await this.db.activity.count({ where: { id: input.recordId } });
		if (!exists) throw new NotFoundException("记录不存在");
		return this.db.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
			const where = {
				resource: input.resource,
				recordId: input.recordId,
				userId: input.userId,
			};
			if (input.shared)
				await tx.accessRecordShare.upsert({
					where: { resource_recordId_userId: where },
					create: where,
					update: {},
				});
			else await tx.accessRecordShare.deleteMany({ where });
			if (!input.shared)
				await tx.agentTask.updateMany({
					where: { userId: input.userId, finishedAt: null },
					data: {
						finishedAt: new Date(),
						outcome: "Cancelled: record sharing changed.",
					},
				});
			await tx.accessPolicy.updateMany({
				where: { id: WORKSPACE_ID },
				data: { version: { increment: 1 } },
			});
			await tx.accessAudit.create({
				data: {
					actorId,
					action: input.shared ? "record.share" : "record.revoke",
					targetId: input.recordId,
					after: { resource: input.resource, userId: input.userId },
				},
			});
			return { shared: input.shared };
		});
	}

	async overview(actorId: string) {
		await requireWorkspaceAdmin(this.db, actorId);
		const [
			policy,
			roles,
			teams,
			assignments,
			mailboxGrants,
			invitations,
			members,
			audit,
			partnerReview,
		] = await Promise.all([
			this.db.accessPolicy.findUnique({ where: { id: WORKSPACE_ID } }),
			this.db.accessRole.findMany({ orderBy: { name: "asc" } }),
			this.db.accessTeam.findMany({ orderBy: { name: "asc" } }),
			this.db.accessMember.findMany({ orderBy: { userId: "asc" } }),
			this.db.accessMailboxGrant.findMany({ orderBy: { id: "asc" } }),
			this.db.accessInvitation.findMany({
				where: { acceptedAt: null },
				orderBy: { createdAt: "desc" },
			}),
			this.db.member.findMany({
				where: { organizationId: WORKSPACE_ID },
				orderBy: { userId: "asc" },
				select: {
					userId: true,
					role: true,
					user: { select: { name: true, email: true, disabledAt: true } },
				},
			}),
			this.db.accessAudit.findMany({
				take: 100,
				orderBy: { createdAt: "desc" },
			}),
			partnerPolicy(this.db),
		]);
		return {
			policy,
			roles: roles.map((role) => ({
				...role,
				grants: parseGrants(role.grants),
			})),
			teams,
			assignments,
			mailboxGrants,
			invitations,
			members,
			audit: audit.map((entry) => ({
				id: entry.id,
				actorId: entry.actorId,
				action: entry.action,
				targetId: entry.targetId,
				createdAt: entry.createdAt,
				before: entry.before === null ? null : JSON.stringify(entry.before),
				after: entry.after === null ? null : JSON.stringify(entry.after),
			})),
			catalog: partnerReview
				? RESOURCE_ACTIONS
				: {
						...RESOURCE_ACTIONS,
						supplier: RESOURCE_ACTIONS.supplier.filter(
							(action) => action !== "approve",
						),
						logistics: RESOURCE_ACTIONS.logistics.filter(
							(action) => action !== "approve",
						),
					},
		};
	}

	async initialize(actorId: string) {
		await requireWorkspaceAdmin(this.db, actorId);
		await this.db.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT true AS locked FROM pg_advisory_xact_lock(hashtext('customer-builtin-field-policy'))`;
			await tx.accessPolicy.createMany({
				data: [{ id: WORKSPACE_ID }],
				skipDuplicates: true,
			});
			await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
			await requireWorkspaceAdmin(tx, actorId);
			const policy = await tx.accessPolicy.findUniqueOrThrow({
				where: { id: WORKSPACE_ID },
			});
			for (const role of DEFAULT_ACCESS_ROLES.filter(
				(row) => !policy.deletedDefaultRoleIds.includes(row.id),
			))
				await tx.accessRole.upsert({
					where: { id: role.id },
					create: { ...role, grants: role.grants },
					update: {},
				});
			const members = await tx.member.findMany({
				where: { organizationId: WORKSPACE_ID },
				select: { userId: true },
			});
			for (const member of members)
				await tx.accessMember.upsert({
					where: { userId: member.userId },
					create: { userId: member.userId, roleIds: ["access-legacy"] },
					update: {},
				});
			const shares = await tx.mailboxShare.findMany();
			for (const share of shares)
				await tx.accessMailboxGrant.upsert({
					where: {
						ownerId_recipientId: {
							ownerId: share.ownerId,
							recipientId: share.recipientId,
						},
					},
					create: {
						ownerId: share.ownerId,
						recipientId: share.recipientId,
						canRead: true,
						canDownload: true,
					},
					update: {},
				});
			await tx.accessPolicy.updateMany({
				where: { id: WORKSPACE_ID },
				data: { version: { increment: 1 } },
			});
			await tx.accessAudit.create({
				data: { actorId, action: "policy.initialize", targetId: WORKSPACE_ID },
			});
		});
		return this.overview(actorId);
	}

	async saveRole(
		actorId: string,
		input: {
			id?: string;
			name: string;
			grants: AccessGrant[];
			version: number;
		},
	) {
		await requireWorkspaceAdmin(this.db, actorId);
		const grants = parseGrants(input.grants);
		return this.db.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT true AS locked FROM pg_advisory_xact_lock(hashtext('customer-builtin-field-policy'))`;
			await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
			await requireWorkspaceAdmin(tx, actorId);
			const before = input.id
				? await tx.accessRole.findUnique({ where: { id: input.id } })
				: null;
			if (input.id && !before) throw new NotFoundException("角色不存在");
			if (before && before.version !== input.version)
				throw new ConflictException("角色已被修改，请刷新后重试");
			if (before)
				await new CustomerFieldAccessService(tx as Db).assertRoleGrants(
					before.id,
					input.name,
					grants,
				);
			const after = before
				? await tx.accessRole.update({
						where: { id: before.id, version: input.version },
						data: { name: input.name, grants, version: { increment: 1 } },
					})
				: await tx.accessRole.create({ data: { name: input.name, grants } });
			const affected = await tx.accessMember.findMany({
				where: { roleIds: { has: after.id } },
				select: { userId: true },
			});
			await tx.agentTask.updateMany({
				where: {
					userId: { in: affected.map((member) => member.userId) },
					finishedAt: null,
				},
				data: {
					finishedAt: new Date(),
					outcome: "Cancelled: permissions changed.",
				},
			});
			await tx.accessPolicy.updateMany({
				where: { id: WORKSPACE_ID },
				data: { version: { increment: 1 } },
			});
			await tx.accessAudit.create({
				data: {
					actorId,
					action: "role.save",
					targetId: after.id,
					before: before
						? { name: before.name, grants: before.grants }
						: undefined,
					after: { name: after.name, grants: after.grants },
				},
			});
			return { ...after, grants: parseGrants(after.grants) };
		});
	}

	async changeRole(
		actorId: string,
		input: { id: string; version: number; hidden?: boolean },
	) {
		return this.db.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT true AS locked FROM pg_advisory_xact_lock(hashtext('customer-builtin-field-policy'))`;
			await tx.accessPolicy.createMany({
				data: [{ id: WORKSPACE_ID }],
				skipDuplicates: true,
			});
			await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
			await tx.$queryRaw`SELECT id FROM "member" WHERE "organizationId" = ${WORKSPACE_ID} AND "userId" = ${actorId} FOR SHARE`;
			await requireWorkspaceAdmin(tx, actorId);
			await tx.$queryRaw`SELECT id FROM "accessRole" WHERE id = ${input.id} FOR UPDATE`;
			const role = await tx.accessRole.findUnique({
				where: { id: input.id },
				include: { fieldPolicy: true },
			});
			if (!role) throw new NotFoundException("角色不存在");
			if (role.id === "access-legacy")
				throw new BadRequestException("系统为现有成员保留了此兼容角色");
			if (role.version !== input.version)
				throw new ConflictException("角色已被修改，请刷新后重试");
			const where = { id: role.id, version: input.version };
			const deleting = input.hidden === undefined;
			if (deleting) {
				const refs = await roleReferences(tx, role.id);
				if (refs.length)
					throw new ConflictException(
						`无法删除角色，仍用于：${refs.join("、")}`,
					);
				await recordRoleDeletion(tx, role.id);
				await tx.accessRole.delete({ where });
			} else {
				if (role.hidden === input.hidden) return { id: role.id };
				await tx.accessRole.update({
					where,
					data: { hidden: input.hidden, version: { increment: 1 } },
				});
			}
			await tx.accessPolicy.update({
				where: { id: WORKSPACE_ID },
				data: { version: { increment: 1 } },
			});
			await tx.accessAudit.create({
				data: {
					actorId,
					targetId: role.id,
					action: deleting
						? "role.delete"
						: input.hidden
							? "role.hide"
							: "role.restore",
					before: roleSnapshot(role),
					after: deleting ? { removed: true } : { hidden: input.hidden },
				},
			});
			return { id: role.id };
		});
	}

	async assign(
		actorId: string,
		input: {
			userId: string;
			roleIds: string[];
			teamIds: string[];
			managedTeamIds?: string[];
			version: number;
		},
	) {
		await requireWorkspaceAdmin(this.db, actorId);

		return this.db.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
			await requireWorkspaceAdmin(tx, actorId);
			const target = await tx.member.findUnique({
				where: {
					organizationId_userId: {
						organizationId: WORKSPACE_ID,
						userId: input.userId,
					},
				},
				select: { role: true, user: { select: { disabledAt: true } } },
			});
			if (!target || !isWorkspaceRole(target.role))
				throw new NotFoundException("成员不存在");
			const before = await tx.accessMember.findUnique({
				where: { userId: input.userId },
			});
			if (target.user.disabledAt) {
				const removed =
					before?.roleIds.filter((id) => !input.roleIds.includes(id)) ?? [];
				if (
					!before ||
					!removed.length ||
					input.roleIds.some((id) => !before.roleIds.includes(id)) ||
					JSON.stringify(input.teamIds) !== JSON.stringify(before.teamIds) ||
					(input.managedTeamIds &&
						JSON.stringify(input.managedTeamIds) !==
							JSON.stringify(before.managedTeamIds)) ||
					(await lockAssignmentRoles(tx, removed)).filter((role) => role.hidden)
						.length !== new Set(removed).size
				)
					throw new ForbiddenException("停用账号只能移除已隐藏的角色");
			}
			if (
				(await lockAssignmentRoles(tx, input.roleIds)).filter(
					(role) => !role.hidden || before?.roleIds.includes(role.id),
				).length !== new Set(input.roleIds).size ||
				(await tx.accessTeam.count({
					where: { id: { in: input.teamIds } },
				})) !== new Set(input.teamIds).size ||
				(input.managedTeamIds !== undefined &&
					(await tx.accessTeam.count({
						where: { id: { in: input.managedTeamIds } },
					})) !== new Set(input.managedTeamIds).size)
			)
				throw new BadRequestException("角色已隐藏，或角色、团队不存在");

			if ((before?.version ?? 0) !== input.version)
				throw new ConflictException("成员权限已被修改，请刷新后重试");
			if (before) {
				const changed = await tx.accessMember.updateMany({
					where: { userId: input.userId, version: input.version },
					data: {
						roleIds: input.roleIds,
						teamIds: input.teamIds,
						...(input.managedTeamIds !== undefined
							? { managedTeamIds: input.managedTeamIds }
							: {}),
						version: { increment: 1 },
					},
				});
				if (!changed.count)
					throw new ConflictException("成员权限已被修改，请刷新后重试");
			} else
				await tx.accessMember.create({
					data: {
						userId: input.userId,
						roleIds: input.roleIds,
						teamIds: input.teamIds,
						managedTeamIds: input.managedTeamIds ?? [],
						version: 1,
					},
				});
			const after = await tx.accessMember.findUniqueOrThrow({
				where: { userId: input.userId },
			});
			await tx.agentTask.updateMany({
				where: { userId: input.userId, finishedAt: null },
				data: {
					finishedAt: new Date(),
					outcome: "Cancelled: permissions changed.",
				},
			});
			await tx.accessPolicy.updateMany({
				where: { id: WORKSPACE_ID },
				data: { version: { increment: 1 } },
			});
			await tx.accessAudit.create({
				data: {
					actorId,
					action: "member.assign",
					targetId: input.userId,
					before: before
						? {
								roleIds: before.roleIds,
								teamIds: before.teamIds,
								managedTeamIds: before.managedTeamIds,
							}
						: undefined,
					after: {
						roleIds: after.roleIds,
						teamIds: after.teamIds,
						managedTeamIds: after.managedTeamIds,
					},
				},
			});
			return after;
		});
	}

	async createTeam(actorId: string, name: string) {
		await requireWorkspaceAdmin(this.db, actorId);
		return this.db.$transaction(async (tx) => {
			await tx.accessPolicy.createMany({
				data: [{ id: WORKSPACE_ID }],
				skipDuplicates: true,
			});
			await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
			await requireWorkspaceAdmin(tx, actorId);
			const departments = await tx.accessTeam.findMany({
				select: { id: true, name: true, parentId: true },
				orderBy: { id: "asc" },
				take: 1001,
			});
			if (departments.some((department) => department.name === name))
				throw new ConflictException(
					"A department with this name already exists.",
				);
			try {
				validateDepartmentTree([
					...departments,
					{ id: randomUUID(), name, parentId: null },
				]);
			} catch (error) {
				throw new BadRequestException(
					error instanceof Error
						? error.message
						: "Invalid department hierarchy.",
				);
			}
			const team = await tx.accessTeam.create({ data: { name } });
			await tx.accessPolicy.updateMany({
				where: { id: WORKSPACE_ID },
				data: { version: { increment: 1 } },
			});
			await tx.accessAudit.create({
				data: {
					actorId,
					action: "team.create",
					targetId: team.id,
					after: { name },
				},
			});
			return team;
		});
	}

	async preview(
		actorId: string,
		input: { cursor?: string; limit?: number } = {},
	) {
		await requireWorkspaceAdmin(this.db, actorId);
		return this.db.$transaction(
			async (tx) => {
				await tx.$executeRaw`SET TRANSACTION READ ONLY`;
				return new AccessService(tx as Db).previewInSnapshot(actorId, {
					cursor: input.cursor,
					limit: input.limit ?? 25,
				});
			},
			{
				isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
				maxWait: 10_000,
				timeout: 30_000,
			},
		);
	}

	private async previewInSnapshot(
		actorId: string,
		input: { cursor?: string; limit: number },
	) {
		await requireWorkspaceAdmin(this.db, actorId);
		const snapshot = await mailImpactSnapshot(this.db);
		const overview = await this.overview(actorId);
		const rows = await Promise.all(
			overview.members
				.filter((member) => !member.user.disabledAt)
				.filter((member) => snapshot.principals.get(member.userId)?.active)
				.map(async (member) => {
					const [companyScope, contactScope, effective] = await Promise.all([
						this.scope(member.userId, "company", "read", true),
						this.scope(member.userId, "contact", "read", true),
						this.effective(member.userId),
					]);
					const [companies, contacts] = await Promise.all([
						this.db.company.count({ where: companyScope }),
						this.db.contact.count({ where: contactScope }),
					]);
					return {
						userId: member.userId,
						name: member.user.name,
						companies,
						contacts,
						roles: effective.roles.map((role) => role.name),
						missingRole: member.role === "member" && !effective.roles.length,
					};
				}),
		);
		return {
			fingerprint: snapshot.fingerprint,
			version: snapshot.policy.version,
			enabled: snapshot.policy.enabled,
			rows,
			totalCompanies: await this.db.company.count(),
			totalContacts: await this.db.contact.count(),
			mailImpact: mailImpactSummary(snapshot, input),
		};
	}

	async mailImpact(
		actorId: string,
		input: {
			fingerprint: string;
			userId: string;
			cursor?: string;
			limit: number;
		},
	) {
		await requireWorkspaceAdmin(this.db, actorId);
		return this.db.$transaction(
			async (tx) => {
				await tx.$executeRaw`SET TRANSACTION READ ONLY`;
				await requireWorkspaceAdmin(tx, actorId);
				const snapshot = await mailImpactSnapshot(tx);
				if (snapshot.fingerprint !== input.fingerprint)
					throw new ConflictException("权限配置已改变，请重新生成迁移预览");
				const principal = snapshot.principals.get(input.userId);
				if (!principal)
					throw new NotFoundException("Workspace member not found.");
				return {
					fingerprint: snapshot.fingerprint,
					currentEnabled: snapshot.policy.enabled,
					targetEnabled: !snapshot.policy.enabled,
					member: mailImpactMember(principal),
					accounts: mailImpactAccounts(snapshot, input.userId, input),
					legacyZohoMailboxCount: snapshot.legacyZoho.filter(
						(row) => row.userId === input.userId,
					).length,
					legacyGoogleIdentityCount: snapshot.googleIdentities.filter(
						(row) => row.userId === input.userId,
					).length,
					actionScope: "GLOBAL_ELIGIBILITY" as const,
					accountCoverage: "MAILBOX_ACCOUNT_RECORDS_ONLY" as const,
					historicalMessagesCompared: false as const,
					mappingsApplied: false as const,
				};
			},
			{
				isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
				maxWait: 10_000,
				timeout: 30_000,
			},
		);
	}

	async setEnabled(
		actorId: string,
		input: { enabled: boolean; fingerprint: string; version: number },
	) {
		if ((await requireWorkspaceRole(this.db, actorId)) !== "owner")
			throw new ForbiddenException("只有所有者可以切换权限策略");
		return this.db
			.$transaction(
				async (tx) => {
					await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
					await tx.$queryRaw`SELECT m.id FROM "member" m JOIN "user" u ON u.id = m."userId" WHERE m."organizationId" = ${WORKSPACE_ID} AND m."userId" = ${actorId} FOR SHARE OF m, u`;
					if ((await requireWorkspaceRole(tx, actorId)) !== "owner")
						throw new ForbiddenException("只有所有者可以切换权限策略");
					const snapshot = await mailImpactSnapshot(tx);
					if (
						snapshot.fingerprint !== input.fingerprint ||
						snapshot.policy.version !== input.version
					)
						throw new ConflictException("权限配置已改变，请重新预览");
					if (
						input.enabled &&
						[...snapshot.principals.values()].some(
							(row) =>
								row.active &&
								row.systemRole === "member" &&
								!row.configuredRoles.length,
						)
					)
						throw new BadRequestException("请先为所有可用成员分配业务角色");
					const result = await tx.accessPolicy.updateMany({
						where: { id: WORKSPACE_ID, version: input.version },
						data: { enabled: input.enabled, version: { increment: 1 } },
					});
					if (!result.count)
						throw new ConflictException("权限策略已改变，请重新预览");
					await tx.accessAudit.create({
						data: {
							actorId,
							action: input.enabled ? "policy.enable" : "policy.disable",
							targetId: WORKSPACE_ID,
							before: { enabled: snapshot.policy.enabled },
							after: { enabled: input.enabled, fingerprint: input.fingerprint },
						},
					});
					return { enabled: input.enabled };
				},
				{
					isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
					maxWait: 10_000,
					timeout: 30_000,
				},
			)
			.catch((error: unknown) => {
				if (mailImpactSerializationConflict(error))
					throw new ConflictException("权限配置已改变，请重新预览");
				throw error;
			});
	}

	async invite(
		actorId: string,
		input: { email: string; roleIds: string[]; teamIds: string[] },
	) {
		await requireWorkspaceAdmin(this.db, actorId);
		const email = input.email.trim().toLowerCase();
		if (!isWorkspaceEmail(email))
			throw new BadRequestException(
				"该邮箱不在现有登录白名单内，请先由管理员配置白名单",
			);
		return this.db.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
			await requireWorkspaceAdmin(tx, actorId);
			if (
				(await lockAssignmentRoles(tx, input.roleIds)).filter(
					(role) => !role.hidden,
				).length !== new Set(input.roleIds).size ||
				(await tx.accessTeam.count({
					where: { id: { in: input.teamIds } },
				})) !== new Set(input.teamIds).size
			)
				throw new BadRequestException("角色已隐藏，或角色、团队不存在");
			const invitation = await tx.accessInvitation.upsert({
				where: { email },
				create: {
					...input,
					email,
					expiresAt: new Date(Date.now() + 7 * 86400000),
				},
				update: {
					roleIds: input.roleIds,
					teamIds: input.teamIds,
					acceptedAt: null,
					expiresAt: new Date(Date.now() + 7 * 86400000),
				},
			});
			await tx.accessPolicy.updateMany({
				where: { id: WORKSPACE_ID },
				data: { version: { increment: 1 } },
			});
			await tx.accessAudit.create({
				data: {
					actorId,
					action: "user.invite",
					targetId: invitation.id,
					after: { email, roleIds: input.roleIds, teamIds: input.teamIds },
				},
			});
			return invitation;
		});
	}

	async disable(actorId: string, userId: string, disabled: boolean) {
		const role = await requireWorkspaceAdmin(this.db, actorId);
		if (actorId === userId) throw new ForbiddenException("不能停用自己的账号");
		return this.db.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
			const members = await tx.$queryRaw<
				{ userId: string; role: string }[]
			>`SELECT "userId", role FROM "member" WHERE "organizationId" = ${WORKSPACE_ID} FOR UPDATE`;
			const target = members.find((member) => member.userId === userId);
			if (!target) throw new NotFoundException("成员不存在");
			if (target.role !== "member" && role !== "owner")
				throw new ForbiddenException("只有所有者可以停用管理员或所有者");
			if (
				disabled &&
				target.role === "owner" &&
				(await tx.user.count({
					where: {
						id: {
							in: members
								.filter((member) => member.role === "owner")
								.map((member) => member.userId),
						},
						disabledAt: null,
					},
				})) <= 1
			)
				throw new ForbiddenException("必须保留至少一个可用所有者");
			await tx.user.update({
				where: { id: userId },
				data: { disabledAt: disabled ? new Date() : null },
			});
			if (disabled) {
				await tx.session.deleteMany({ where: { userId } });
				await tx.agentTask.updateMany({
					where: { userId, finishedAt: null },
					data: {
						finishedAt: new Date(),
						outcome: "Cancelled: user disabled.",
					},
				});
			}
			await tx.accessPolicy.updateMany({
				where: { id: WORKSPACE_ID },
				data: { version: { increment: 1 } },
			});
			await tx.accessAudit.create({
				data: {
					actorId,
					action: disabled ? "user.disable" : "user.enable",
					targetId: userId,
				},
			});
			return { userId, disabled };
		});
	}
}
