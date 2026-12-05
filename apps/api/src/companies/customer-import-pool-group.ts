import { BadRequestException } from "@nestjs/common";

type Group = {
	id: string;
	name: string;
	parentId: string | null;
	version: number;
};
const normalize = (value: string) =>
	value.normalize("NFKC").trim().toLocaleLowerCase("en");
export class CustomerImportPoolGroupSelectionRequired extends BadRequestException {}

export function customerImportPoolGroupResolver(groups: Group[]) {
	const names = new Map<string, Group | null>();
	for (const group of groups) {
		const name = normalize(group.name);
		names.set(name, names.has(name) ? null : group);
	}
	return (value: string | null | undefined) => {
		if (!value?.trim()) return null;
		const group = names.get(normalize(value));
		if (!group)
			throw new CustomerImportPoolGroupSelectionRequired(
				"公海分组不存在或名称有歧义，请使用已配置的唯一分组名称",
			);
		return group;
	};
}
