import { BadRequestException } from "@nestjs/common";

export class CustomerImportStageSelectionRequired extends BadRequestException {}
type Stage = { id: string; name: string; version: number };
export const normalizeCustomerImportStageName = (name: string) =>
	name.normalize("NFKC").trim().toLocaleLowerCase("en");

export function customerImportStageResolver(stages: Stage[]) {
	const names = new Map<string, Stage | null>();
	for (const stage of stages) {
		const key = normalizeCustomerImportStageName(stage.name);
		names.set(key, names.has(key) ? null : stage);
	}
	return (name: string | null | undefined) => {
		if (!name?.trim()) return null;
		const stage = names.get(normalizeCustomerImportStageName(name));
		if (!stage)
			throw new CustomerImportStageSelectionRequired(
				"客户阶段不存在或名称有歧义，请使用已配置的唯一阶段名称",
			);
		return stage;
	};
}
