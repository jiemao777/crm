export const SALES_GUIDE_STAGES = [
	{ name: "询盘", steps: ["初步介绍", "产品信息", "确认需求", "获取信任"] },
	{
		name: "报价",
		steps: [
			"初步报价",
			"价格谈判",
			"报价确认",
			"包装沟通",
			"精准报价",
			"服务介绍",
			"物流及货期",
			"付款沟通",
		],
	},
	{ name: "样品", steps: ["样品单", "开模或打样", "寄样", "样品到货"] },
	{
		name: "订单",
		steps: ["PI单", "签订合同", "定金", "发货", "尾款", "收货", "交易完成"],
	},
	{ name: "赢单", steps: ["交易回访", "产品推荐", "市场信息", "节日活动"] },
	{ name: "输单", steps: ["获取原因", "最后印象", "再次激活"] },
] as const;

export type SalesGuideKind = "script" | "document" | "advice";
export type SalesGuideLink = {
	stage: string;
	step: string;
	flowId?: string;
	stageId?: string;
	stepId?: string;
};
export type SalesGuideFlow = {
	id: string;
	name: string;
	stages: { id: string; name: string; steps: { id: string; name: string }[] }[];
};
export const SALES_GUIDE_DEFAULT_FLOW: SalesGuideFlow = {
	id: "standard",
	name: "外贸销售标准流程",
	stages: SALES_GUIDE_STAGES.map((stage, stageIndex) => ({
		id: `standard-stage-${stageIndex}`,
		name: stage.name,
		steps: stage.steps.map((step, stepIndex) => ({
			id: `standard-step-${stageIndex}-${stepIndex}`,
			name: step,
		})),
	})),
};
export function salesGuideCatalog(flows: SalesGuideFlow[]) {
	return flows.flatMap((flow) =>
		flow.stages.flatMap((stage) =>
			stage.steps.map((step) => ({
				flowId: flow.id,
				stageId: stage.id,
				stepId: step.id,
				stage: stage.name,
				step: step.name,
			})),
		),
	);
}
export function salesGuideLinks(row: {
	stage: string;
	step: string;
	links?: unknown;
}): SalesGuideLink[] {
	const links = Array.isArray(row.links)
		? row.links.filter(
				(value): value is SalesGuideLink =>
					!!value &&
					typeof value.stage === "string" &&
					typeof value.step === "string",
			)
		: row.step
			? [{ stage: row.stage, step: row.step }]
			: [];
	const catalog = salesGuideCatalog([SALES_GUIDE_DEFAULT_FLOW]);
	return links.map((link) =>
		link.stepId
			? link
			: (catalog.find(
					(item) => item.stage === link.stage && item.step === link.step,
				) ?? link),
	);
}
export type SalesGuideEntry = {
	id: string;
	kind: SalesGuideKind;
	stage: string;
	step: string;
	links?: SalesGuideLink[];
	title: string;
	body: string;
	document?: unknown;
	scope: "PERSONAL" | "TEAM";
	filename: string | null;
	size: number | null;
	version: number;
	updatedAt: string;
	canEdit: boolean;
};

const lessons = [
	[
		"询盘",
		"初步介绍",
		"个人和公司介绍",
		"Hello, this is [your name] from [company]. We specialize in [products]. Could you share more about your project and the products you are looking for?",
		"提供真实的公司和产品资料，介绍已核实的优势与客户案例。使用话术前替换方括号内容，不添加未经确认的资质或承诺。",
	],
	[
		"询盘",
		"产品信息",
		"产品推荐",
		"Thank you for your interest. Could you tell us how you plan to use the product and your preferred specifications? We can then recommend suitable options for your review.",
		"了解产品要求、应用场景和目标市场，判断询价产品是否符合实际需求，再推荐合适产品。",
	],
	[
		"询盘",
		"确认需求",
		"产品规格确认",
		"To prepare an accurate quotation, please confirm the material, dimensions, quantity, packaging requirements and delivery destination.",
		"核实规格、数量、包装、交货地点及采购时间；区分已确认要求和待确认信息。",
	],
	[
		"询盘",
		"获取信任",
		"资料与案例",
		"We can provide available product specifications and relevant company information for your review. Please let us know which documents would help your evaluation.",
		"了解客户来源、行业、采购经验和决策角色，提供可验证的资料；不要把邮件中的自述当成独立背调结果。",
	],
	[
		"报价",
		"初步报价",
		"报价准备",
		"We are preparing a quotation based on your requirements. Please confirm the quantity and delivery destination so we can specify pricing and shipping terms.",
		"报价说明币种、数量、贸易条款、有效期及包含和不包含的项目。",
	],
	[
		"报价",
		"价格谈判",
		"价格沟通",
		"Thank you for your feedback. Could you share your target quantity and budget? We can review the specifications and packaging options before confirming any price adjustment.",
		"先明确数量、规格和目标预算；任何降价以内部确认后的报价为准。",
	],
	[
		"报价",
		"报价确认",
		"确认报价",
		"Please review the quotation and confirm the specifications, quantity, currency and delivery terms. Let us know if any details need clarification.",
		"逐项确认报价版本，记录双方确认的规格和条款。",
	],
	[
		"报价",
		"包装沟通",
		"包装要求",
		"Do you prefer standard packaging or customized packaging? Please share any artwork, labeling and protection requirements.",
		"确认包装材料、印刷文件、装箱数量与防护要求。",
	],
	[
		"报价",
		"精准报价",
		"最终规格",
		"Before we finalize the quotation, please confirm the approved specifications and packaging. We will list any tooling or additional charges separately.",
		"以最终规格核算价格，单列模具、打样和其他费用。",
	],
	[
		"报价",
		"服务介绍",
		"服务范围",
		"Please let us know the support you need for this project. We will confirm the services we can provide and their scope in writing.",
		"明确服务范围及责任，不承诺尚未验证的能力。",
	],
	[
		"报价",
		"物流及货期",
		"运输信息",
		"Please confirm the destination address or port and your required delivery date. We will check the available shipping options and estimated lead time.",
		"区分生产周期与运输周期；运费和时效须核实后确认。",
	],
	[
		"报价",
		"付款沟通",
		"付款条款",
		"We will include the proposed payment terms in the formal quotation. Please review them and let us know if you have any questions.",
		"通过已验证渠道确认付款条款和账户，避免仅凭邮件更改收款信息。",
	],
	[
		"样品",
		"样品单",
		"样品确认",
		"Please confirm the sample specifications, quantity and delivery address. We will confirm sample costs and timing before proceeding.",
		"书面确认样品规格、费用、寄送地址和评估标准。",
	],
	[
		"订单",
		"PI单",
		"订单核对",
		"Please review the order details, including specifications, quantity, packaging, payment terms and delivery schedule, before confirming the order.",
		"核对订单与最终报价一致，落实审批及交付节点。",
	],
	[
		"赢单",
		"交易回访",
		"交付跟进",
		"Thank you for your order. Please let us know when the goods arrive and whether they meet the agreed requirements.",
		"跟踪交付与验收，记录客户反馈及后续需求。",
	],
	[
		"输单",
		"获取原因",
		"了解反馈",
		"Thank you for considering us. If you are comfortable sharing feedback, we would appreciate knowing which requirements we could better address in the future.",
		"尊重客户决定，记录确认过的未成交原因，不频繁打扰。",
	],
] as const;

export const SALES_GUIDE_DEFAULTS: SalesGuideEntry[] = lessons.flatMap(
	([stage, step, title, body, advice], index) =>
		[
			{
				id: `builtin-script-${index}`,
				kind: "script",
				stage,
				step,
				title,
				body,
			},
			{
				id: `builtin-advice-${index}`,
				kind: "advice",
				stage,
				step,
				title: step,
				body: advice,
			},
		].map((entry) => ({
			...entry,
			kind: entry.kind as SalesGuideKind,
			scope: "TEAM" as const,
			filename: null,
			size: null,
			version: 0,
			updatedAt: "",
			canEdit: false,
		})),
);

export const SALES_GUIDE_DOCUMENT_TEMPLATES = [
	{
		title: "公司介绍",
		body: "公司名称：\n主营产品：\n已核实的资质：\n联系方式：\n官网：\n资料更新时间：",
	},
	{
		title: "产品规格确认",
		body: "产品名称：\n材质：\n尺寸及公差：\n数量：\n包装：\n质量要求：\n交货地点：\n待确认事项：",
	},
	{
		title: "报价确认清单",
		body: "报价编号及版本：\n币种：\n数量及单价：\n模具／样品费用：\n贸易条款：\n付款条款：\n生产周期：\n有效期：\n确认人及日期：",
	},
];
