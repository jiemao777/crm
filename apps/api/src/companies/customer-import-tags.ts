import { BadRequestException } from "@nestjs/common";

export class CustomerImportTagSelectionRequired extends BadRequestException {}
export type CustomerImportTagSelection = {
	id: string;
	name: string;
	version: number;
	scope: "COMPANY" | "PRIVATE";
	ownerId: string | null;
};
const normalize = (value: string) =>
	value.normalize("NFKC").trim().toLocaleLowerCase("en");

export function customerImportTagResolver(tags: CustomerImportTagSelection[]) {
	const names = new Map<string, CustomerImportTagSelection | null>();
	for (const tag of tags) {
		const key = normalize(tag.name);
		names.set(key, names.has(key) ? null : tag);
	}
	return (value: string | null | undefined) => {
		const labels = (value ?? "")
			.split(/[;；]/)
			.map((label) => label.trim())
			.filter(Boolean);
		if (labels.length > 100 || labels.some((label) => label.length > 100))
			throw new CustomerImportTagSelectionRequired(
				"最多导入100个标签，每个标签名称最多100个字符",
			);
		const selected = new Map<string, CustomerImportTagSelection>();
		for (const label of labels) {
			const tag = names.get(normalize(label));
			if (!tag)
				throw new CustomerImportTagSelectionRequired(
					"标签不存在、不可访问或名称有歧义，请使用已配置的唯一标签名称",
				);
			selected.set(tag.id, tag);
		}
		return [...selected.values()];
	};
}
