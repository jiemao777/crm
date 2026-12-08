const SUPPLIER_ACCESS_RESOURCES = [
	"supplier",
	"supplier_contact",
	"supplier_bank_account",
	"supplier_quote",
	"supplier_document",
] as const;

export const ACCESS_RESOURCES = [
	"website_inquiry",
	"company",
	"customer_pool",
	"contact",
	"followup",
	"mail",
	"user",
	"settings",
	"product",
	"sales_order",
	"purchase_order",
	"shipment",
	"logistics",
	"payment_request",
	"supplier_payment",
	"receipt",
	"finance_report",
	...SUPPLIER_ACCESS_RESOURCES,
] as const;
export const ACCESS_ACTIONS = [
	"read",
	"create",
	"update",
	"delete",
	"assign",
	"export",
	"send",
	"download",
	"intake",
	"share",
	"complete",
	"invite",
	"disable",
	"manage",
	"manage_customer",
	"manage_duplicate",
	"manage_pool_groups",
	"create_public_group_customer",
	"claim",
	"release",
	"delete_document",
	"edit_code_create",
	"edit_code_update",
	"manage_recycle_bin",
	"duplicate_search",
	"merge",
	"reassign",
	"cancel_following",
	"remove_follower",
	"bulk_followup",
	"purge",
	"manage_orders",
	"use_company_seal",
	"upload_attachment",
	"delete_attachment",
	"approve",
	"track",
	"void",
] as const;
export const ACCESS_SCOPES = [
	"own",
	"team",
	"all",
	"shared",
	"department",
	"department_tree",
	"managed_department_tree",
] as const;
export type AccessResource = (typeof ACCESS_RESOURCES)[number];
export type AccessAction = (typeof ACCESS_ACTIONS)[number];
export type AccessScope = (typeof ACCESS_SCOPES)[number];
export type AccessGrant = {
	resource: AccessResource;
	action: AccessAction;
	scope: AccessScope;
};

export function isSupplierAccessResource(resource: AccessResource) {
	return SUPPLIER_ACCESS_RESOURCES.some((value) => value === resource);
}

export function canReadAllCustomerPool(
	permission:
		| { enabled: boolean; systemRole: string; grants: readonly AccessGrant[] }
		| null
		| undefined,
) {
	return (
		!!permission &&
		(grantScopes(permission.grants, "customer_pool", "read").includes("all") ||
			(!permission.enabled &&
				["owner", "admin"].includes(permission.systemRole)))
	);
}

export const RESOURCE_ACTIONS: Record<AccessResource, readonly AccessAction[]> =
	{
		company: [
			"create_public_group_customer",
			"bulk_followup",
			"cancel_following",
			"remove_follower",
			"reassign",
			"merge",
			"duplicate_search",
			"read",
			"create",
			"update",
			"delete",
			"assign",
			"export",
			"share",
			"release",
			"download",
			"delete_document",
		],
		customer_pool: [
			"read",
			"create",
			"update",
			"delete",
			"assign",
			"claim",
			"download",
			"delete_document",
		],
		contact: [
			"read",
			"create",
			"update",
			"delete",
			"assign",
			"export",
			"share",
		],
		followup: ["read", "create", "update", "delete", "assign", "complete"],
		mail: [
			"read",
			"create",
			"update",
			"delete",
			"send",
			"download",
			"intake",
			"share",
			"purge",
			"export",
		],
		user: ["read", "invite", "disable", "assign"],
		settings: [
			"read",
			"manage",
			"manage_customer",
			"manage_duplicate",
			"manage_pool_groups",
			"manage_recycle_bin",
			"manage_orders",
			"use_company_seal",
		],
		sales_order: [
			"read",
			"upload_attachment",
			"delete_attachment",
			"export",
			"approve",
			"track",
		],
		purchase_order: ["read", "create", "update", "approve", "export"],
		shipment: ["read", "create", "update"],
		logistics: ["read", "create", "update", "approve", "delete"],
		payment_request: ["read", "create", "update", "approve", "export"],
		supplier_payment: ["read", "create", "void"],
		receipt: ["read", "create", "void"],
		finance_report: ["read"],
		website_inquiry: ["read", "assign", "manage"],
		supplier: ["read", "create", "update", "approve", "delete", "export"],
		supplier_contact: ["read", "create", "update", "delete"],
		supplier_bank_account: ["read", "create", "update", "delete", "manage"],
		supplier_quote: ["read", "create"],
		supplier_document: ["read", "download"],
		product: [
			"read",
			"create",
			"update",
			"delete",
			"export",
			"edit_code_create",
			"edit_code_update",
			"manage",
		],
	};

export function validGrant(value: unknown): value is AccessGrant {
	if (!value || typeof value !== "object") return false;
	const grant = value as AccessGrant;
	return (
		ACCESS_RESOURCES.includes(grant.resource) &&
		RESOURCE_ACTIONS[grant.resource].includes(grant.action) &&
		ACCESS_SCOPES.includes(grant.scope) &&
		(![
			"manage_recycle_bin",
			"duplicate_search",
			"manage_customer",
			"manage_duplicate",
			"manage_pool_groups",
			"create_public_group_customer",
			"manage_orders",
			"use_company_seal",
		].includes(grant.action) ||
			grant.scope === "all") &&
		((grant.resource !== "product" &&
			!isSupplierAccessResource(grant.resource)) ||
			grant.scope === "all") &&
		(grant.resource !== "sales_order" ||
			grant.scope === (grant.action === "export" ? "own" : "all") ||
			(grant.action === "read" && grant.scope === "own")) &&
		(grant.resource !== "purchase_order" ||
			grant.scope === "all" ||
			(grant.scope === "own" && grant.action !== "approve")) &&
		(grant.resource !== "shipment" ||
			grant.scope === "all" ||
			grant.scope === "own") &&
		(grant.resource !== "logistics" || grant.scope === "all") &&
		(grant.resource !== "payment_request" ||
			grant.scope === "all" ||
			(grant.scope === "own" && grant.action !== "approve")) &&
		(![
			"supplier_payment",
			"receipt",
			"finance_report",
			"website_inquiry",
		].includes(grant.resource) ||
			grant.scope === "all") &&
		(!["department", "department_tree", "managed_department_tree"].includes(
			grant.scope,
		) ||
			["company", "contact", "followup"].includes(grant.resource) ||
			(grant.resource === "mail" &&
				grant.scope === "managed_department_tree" &&
				["read", "download"].includes(grant.action)))
	);
}

export function parseGrants(value: unknown): AccessGrant[] {
	if (!Array.isArray(value) || !value.every(validGrant))
		throw new Error("Invalid permission grants");
	return value;
}

export function grantScopes(
	grants: readonly AccessGrant[],
	resource: AccessResource,
	action: AccessAction,
): AccessScope[] {
	return [
		...new Set(
			grants
				.filter(
					(grant) =>
						grant.resource === resource &&
						(grant.action === action ||
							(resource === "settings" &&
								[
									"manage_customer",
									"manage_duplicate",
									"manage_pool_groups",
								].includes(action) &&
								grant.action === "manage")),
				)
				.map((grant) => grant.scope),
		),
	];
}

function businessGrants(scope: AccessScope, readOnly = false): AccessGrant[] {
	return [
		{ resource: "user", action: "read", scope: "all" },
		...(["company", "contact", "followup"] as const).flatMap((resource) =>
			RESOURCE_ACTIONS[resource]
				.filter((action) =>
					readOnly
						? action === "read"
						: ![
								"export",
								"share",
								"release",
								"merge",
								"reassign",
								"cancel_following",
								"remove_follower",
								"download",
								"delete_document",
								"duplicate_search",
								"create_public_group_customer",
							].includes(action),
				)
				.map((action) => ({ resource, action, scope })),
		),
	];
}

function productGrants(): AccessGrant[] {
	return RESOURCE_ACTIONS.product.map((action) => ({
		resource: "product" as const,
		action,
		scope: "all" as const,
	}));
}

export const DEFAULT_ACCESS_ROLES = [
	{
		id: "access-inquiry-operations",
		name: "运营管理员",
		grants: RESOURCE_ACTIONS.website_inquiry.map((action) => ({
			resource: "website_inquiry" as const,
			action,
			scope: "all" as const,
		})),
	},
	{
		id: "access-shared",
		name: "共享资料查看",
		grants: [
			...(["company", "contact", "followup"] as const).map((resource) => ({
				resource,
				action: "read" as const,
				scope: "shared" as const,
			})),
			...productGrants(),
		],
	},
	{
		id: "access-sales",
		name: "销售人员",
		grants: [
			...businessGrants("own"),
			...productGrants(),
			...RESOURCE_ACTIONS.mail
				.filter((action) => !["share", "purge", "export"].includes(action))
				.map((action) => ({
					resource: "mail" as const,
					action,
					scope: "own" as const,
				})),
		],
	},
	{
		id: "access-manager",
		name: "销售主管",
		grants: [
			...businessGrants("team"),
			...productGrants(),
			...RESOURCE_ACTIONS.mail
				.filter((action) => action !== "share")
				.map((action) => ({
					resource: "mail" as const,
					action,
					scope: "own" as const,
				})),
		],
	},
	{
		id: "access-readonly",
		name: "只读成员",
		grants: [
			...businessGrants("own", true),
			...productGrants(),
			{
				resource: "mail" as const,
				action: "read" as const,
				scope: "own" as const,
			},
		],
	},
	{
		id: "access-legacy",
		name: "现有成员兼容权限",
		grants: [
			...businessGrants("own"),
			...(["company", "contact", "followup"] as const).map((resource) => ({
				resource,
				action: "read" as const,
				scope: "all" as const,
			})),
			...productGrants(),
			...RESOURCE_ACTIONS.mail.map((action) => ({
				resource: "mail" as const,
				action,
				scope: "own" as const,
			})),
		],
	},
];
