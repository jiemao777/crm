export const okkiCustomerSourceOptions: {
	name: string;
	children?: string[];
}[] = [
	{
		name: "OKKI获客",
		children: [
			"小满发现",
			"小满营销邮件",
			"系统推荐",
			"小满助手",
			"官网询盘 (OKKI Marketing)",
			"OKKI Leads",
			"OKKI SHOPS",
			"潜客运营",
		],
	},
	{ name: "常规获客" },
	{
		name: "B2B平台",
		children: ["环球资源", "环球市场", "中国制造", "电商平台"],
	},
	{ name: "社媒", children: ["社交平台", "FB公共主页", "Facebook Lead表单"] },
	{
		name: "阿里巴巴",
		children: [
			"Alibaba其它来源",
			"信保订单",
			"RFQ",
			"TM咨询",
			"阿里国际站名片",
			"阿里询盘",
		],
	},
	{ name: "ERP同步" },
	{
		name: "业务邮件",
		children: [
			"个人询盘",
			"报价",
			"样品PI",
			"PI",
			"CI",
			"PL",
			"水单",
			"其他业务邮件",
		],
	},
	{ name: "展会" },
	{ name: "互联网" },
	{ name: "阿里邮件" },
	{ name: "ＳＮＳ" },
	{ name: "主动开发" },
	{ name: "公司分配" },
	{ name: "ＲＦＱ" },
	{ name: "阿里在线" },
	{ name: "Exhibition" },
];
