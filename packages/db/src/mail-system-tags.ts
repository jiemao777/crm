export const MAIL_SYSTEM_TAGS = [
	{ id: "11", name: "开发信" },
	{ id: "22", name: "个人询盘" },
	{ id: "12", name: "平台询盘" },
	{ id: "13", name: "报价" },
	{ id: "14", name: "PO" },
	{ id: "21", name: "样品PI" },
	{ id: "15", name: "PI" },
	{ id: "18", name: "CI" },
	{ id: "17", name: "PL" },
	{ id: "19", name: "水单" },
	{ id: "1", name: "已分发邮件" },
	{ id: "2", name: "接收分发邮件" },
	{ id: "3", name: "AiReach" },
	{ id: "4", name: "智能销售" },
] as const;

export function validMailSystemTags(ids: readonly string[]) {
	const allowed = new Set<string>(MAIL_SYSTEM_TAGS.map((tag) => tag.id));
	return (
		ids.length <= MAIL_SYSTEM_TAGS.length && ids.every((id) => allowed.has(id))
	);
}
