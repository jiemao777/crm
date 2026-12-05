export const CUSTOMER_CONTACT_EVENTS = [
	"refer_follow_company",
	"refer_send_mail",
	"refer_receive_mail",
	"refer_edm",
	"refer_modified_data",
	"refer_remark",
	"refer_modified_quotation",
	"refer_modified_order",
	"refer_upload_company_file",
	"refer_contact_send_message",
	"refer_contact_receive_message",
] as const;

export const CUSTOMER_FOLLOW_UP_EVENTS = [
	"refer_follow_contact_send_message",
	"refer_follow_send_mail",
	"refer_follow_edm",
	"refer_follow_remark",
] as const;

export type CustomerContactEvent = (typeof CUSTOMER_CONTACT_EVENTS)[number];
export type CustomerFollowUpEvent = (typeof CUSTOMER_FOLLOW_UP_EVENTS)[number];

export const CUSTOMER_FOLLOW_EVENT_LABELS: Record<
	CustomerContactEvent | CustomerFollowUpEvent,
	{ zh: string; en: string }
> = {
	refer_follow_company: {
		zh: "获取公海/同事客户",
		en: "Acquire a public pool or colleague's customer",
	},
	refer_send_mail: {
		zh: "发送邮件（客户+商机）",
		en: "Send email (customer and inquiry)",
	},
	refer_receive_mail: {
		zh: "接收邮件（客户+商机）",
		en: "Receive email (customer and inquiry)",
	},
	refer_edm: {
		zh: "营销邮件（客户+商机）",
		en: "Marketing email (customer and inquiry)",
	},
	refer_modified_data: { zh: "编辑客户", en: "Edit customer" },
	refer_remark: {
		zh: "新建跟进（客户+商机）",
		en: "Create follow-up (customer and inquiry)",
	},
	refer_modified_quotation: {
		zh: "新建/编辑报价单",
		en: "Create or edit quotation",
	},
	refer_modified_order: {
		zh: "新建/编辑销售订单",
		en: "Create or edit sales order",
	},
	refer_upload_company_file: {
		zh: "上传客户文档",
		en: "Upload customer document",
	},
	refer_contact_send_message: { zh: "发送聊天消息", en: "Send chat message" },
	refer_contact_receive_message: {
		zh: "接收聊天消息",
		en: "Receive chat message",
	},
	refer_follow_contact_send_message: {
		zh: "发送聊天消息",
		en: "Send chat message",
	},
	refer_follow_send_mail: {
		zh: "发送邮件（客户+商机）",
		en: "Send email (customer and inquiry)",
	},
	refer_follow_edm: {
		zh: "营销邮件（客户+商机）",
		en: "Marketing email (customer and inquiry)",
	},
	refer_follow_remark: {
		zh: "新建跟进（客户+商机）",
		en: "Create follow-up (customer and inquiry)",
	},
};
