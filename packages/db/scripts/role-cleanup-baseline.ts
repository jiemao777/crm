import { type AccessGrant, parseGrants } from "../src/access-policy";

export const reviewNames = [
	"供应商档案审核",
	"物流商档案审核",
	"往来档案审核查阅",
];
export const obsoleteNames = ["跟单", "物流管理", "销售主管", "共享资料查看"];
export const hideNames = [
	"付款登记",
	"会计",
	"收款核销",
	"出运经办",
	"采购经办",
	"销售跟单",
	"只读成员",
	"运营管理员",
];

function grants(resource: string, scope: string, actions: string) {
	return parseGrants(
		actions.split(" ").map((action) => ({ resource, scope, action })),
	);
}

const seller = (scope: string, mail: string) => [
	...grants("company", scope, "assign bulk_followup create delete read update"),
	...grants("contact", scope, "assign create delete read update"),
	...grants("followup", scope, "assign complete create delete read update"),
	...grants("mail", "own", mail),
	...grants("user", "all", "read"),
];

export const expected: Record<string, AccessGrant[]> = {
	供应商档案审核: grants("supplier", "all", "approve read"),
	物流商档案审核: grants("logistics", "all", "approve read"),
	往来档案审核查阅: [
		...grants("logistics", "all", "read"),
		...grants("supplier", "all", "read"),
	],
	普通用户: [
		...grants(
			"company",
			"own",
			"assign bulk_followup cancel_following create delete_document download merge read share update",
		),
		...grants(
			"company",
			"all",
			"create_public_group_customer duplicate_search",
		),
		...grants("contact", "own", "assign create delete read update"),
		...grants(
			"customer_pool",
			"all",
			"claim create delete_document download read update",
		),
		...grants("followup", "own", "complete create delete read update"),
		...grants(
			"mail",
			"own",
			"create delete download export intake purge read send update",
		),
		...grants("product", "all", "read"),
		...grants("user", "all", "read"),
	],
	销售人员: seller("own", "create delete download intake read send update"),
	销售主管: seller(
		"team",
		"create delete download export intake purge read send update",
	),
	共享资料查看: ["company", "contact", "followup"].flatMap((resource) =>
		grants(resource, "shared", "read"),
	),
	物流管理: grants("logistics", "all", "create delete read update"),
	跟单: [
		...grants("supplier", "all", "read"),
		...grants("supplier_contact", "all", "create read update"),
		...grants("supplier_document", "all", "download read"),
		...grants("supplier_quote", "all", "read"),
	],
	付款登记: [
		...grants("payment_request", "all", "read"),
		...grants("supplier_payment", "all", "read create void"),
		...grants("supplier", "all", "read"),
		...grants("finance_report", "all", "read"),
	],
	会计: [
		...grants("supplier", "all", "read"),
		...grants(
			"supplier_bank_account",
			"all",
			"read create update delete manage",
		),
		...grants("supplier_document", "all", "read download"),
	],
	收款核销: [
		...grants("receipt", "all", "read create void"),
		...grants("sales_order", "all", "read"),
		...grants("company", "all", "read"),
		...grants("finance_report", "all", "read"),
	],
	出运经办: [
		...grants("shipment", "own", "read create update"),
		...grants("sales_order", "own", "read"),
		...grants("company", "own", "read"),
		...grants("logistics", "all", "read"),
	],
	采购经办: [
		...grants("purchase_order", "own", "read create update export"),
		...grants("supplier", "all", "read"),
		...grants("product", "all", "read"),
		...grants("sales_order", "all", "read"),
	],
	销售跟单: [...grants("sales_order", "all", "track")],
	只读成员: [
		...grants("company", "own", "read"),
		...grants("contact", "own", "read"),
		...grants("followup", "own", "read"),
		...grants("mail", "own", "read"),
		...grants("user", "all", "read"),
	],
	运营管理员: grants("website_inquiry", "all", "read assign manage"),
};
