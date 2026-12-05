import type { z } from "zod";
import type { customerImportRecordInput } from "./customer-import-record";

type RecordData = z.infer<typeof customerImportRecordInput>;
type Row = {
	recordNumber: number;
	valid: boolean;
	data: RecordData | null;
	errors: string[];
};
const normalizedName = (value: string) =>
	value.normalize("NFKC").trim().toLocaleLowerCase("en");

export function customerImportCompanySignature(data: RecordData) {
	const { contact, groupRootRecordNumber, ...company } = data;
	return JSON.stringify(
		Object.fromEntries(
			Object.entries({ ...company, name: normalizedName(company.name) }).sort(
				([a], [b]) => a.localeCompare(b),
			),
		),
	);
}

export function customerImportCompanyContentSignature(data: RecordData) {
	const {
		organizationPoolSelection,
		poolGroupId,
		customerStageVersion,
		tagSelections,
		poolGroupSelection,
		...record
	} = data;
	return customerImportCompanySignature({
		...record,
		tagSelections: tagSelections.map((tag) => ({ ...tag, version: 1 })),
		poolGroupSelection: poolGroupSelection
			? { ...poolGroupSelection, version: 1 }
			: poolGroupSelection,
	});
}

export function groupCustomerImportRows(rows: Row[]) {
	const companies = new Map<
		string,
		{ recordNumber: number; signature: string }
	>();
	const records = new Set<string>();
	return rows.map((row) => {
		if (!row.valid || !row.data) return row;
		const { groupRootRecordNumber, ...data } = row.data;
		const name = normalizedName(data.name);
		const root = companies.get(name);
		const signature = customerImportCompanySignature(data);
		const record = JSON.stringify([signature, data.contact ?? null]);
		const errors = [...row.errors];
		if (records.has(record)) errors.push("文件中记录重复");
		if (root && root.signature !== signature)
			errors.push("同一客户的公司信息不一致，请统一后重新预览");
		if (root && !data.contact) errors.push("同一客户的后续记录需要联系人信息");
		if (errors.length) return { ...row, valid: false, data: null, errors };
		records.add(record);
		if (!root)
			companies.set(name, { recordNumber: row.recordNumber, signature });
		return {
			...row,
			data: {
				...data,
				...(root ? { groupRootRecordNumber: root.recordNumber } : {}),
			},
		};
	});
}
