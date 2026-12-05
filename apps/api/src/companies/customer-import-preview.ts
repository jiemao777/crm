import { resolveCustomerImportCountry } from "@crm/db/customer-import-countries";
import { BadRequestException } from "@nestjs/common";
import type { CustomerFieldSnapshot } from "./customer-field-transfer";
import { CustomerFieldValueError } from "./customer-field-values";
import { customerImportInput } from "./customer-import.contracts";
import { parseCustomerCsv } from "./customer-import-csv";
import { importCustomFieldValues } from "./customer-import-custom-fields";
import { groupCustomerImportRows } from "./customer-import-grouping";
import {
	customerImportRecordInput,
	customerImportWebsite,
} from "./customer-import-record";
import { normalizeDomain } from "./domain";

export function previewCustomerImport(
	value: unknown,
	parsedFile?: ReturnType<typeof parseCustomerCsv>,
	groupCompanies = true,
	providedDefinitions?: CustomerFieldSnapshot[],
) {
	const input = customerImportInput.parse(value);
	const customFieldDefinitions = providedDefinitions ?? [];
	let parsed = parsedFile;
	if (!parsed) {
		if (input.csv === undefined)
			throw new BadRequestException("Excel文件需先解析");
		parsed = parseCustomerCsv(input.csv);
	}
	if (input.mapping.some((item) => item.column >= parsed.headers.length))
		throw new BadRequestException("映射列超出 CSV 表头范围");
	const mappedCustomIds = input.mapping
		.filter((item) => item.field.startsWith("custom_"))
		.map((item) => item.field.slice(7));
	if (
		mappedCustomIds.some(
			(id) => !customFieldDefinitions.some((field) => field.id === id),
		)
	)
		throw new BadRequestException("自定义字段不存在或已隐藏，请重新映射");
	const parsedRows = parsed.rows.map((row) => {
		const fields = Object.fromEntries(
			input.mapping.map(({ column, field }) => [
				field,
				row.values[column]?.trim() ?? "",
			]),
		);
		const errors: string[] = [];
		if (fields.poolGroupName && input.target !== "PUBLIC")
			errors.push("公海分组仅适用于公海导入，请选择公海目标");
		if (row.values.length !== parsed.headers.length)
			errors.push("字段数量与表头不一致");
		let customFields: Record<string, string | number | null> | undefined;
		try {
			customFields = importCustomFieldValues(
				customFieldDefinitions,
				Object.fromEntries(
					mappedCustomIds.map((id) => [id, fields[`custom_${id}`] ?? ""]),
				),
			);
		} catch (error) {
			if (!(error instanceof CustomerFieldValueError)) throw error;
			errors.push(error.message);
		}
		const website = customerImportWebsite(fields.website);
		const country = resolveCustomerImportCountry(fields.country);
		if (country === null)
			errors.push("国家地区不符合导入规范，请使用模板中的中文、英文或国家代码");
		if (website === null) errors.push("公司网址无效");
		const domain = normalizeDomain(fields.domain || website || undefined);
		if (fields.domain && !domain) errors.push("客户域名无效");
		if (fields.domain && website && normalizeDomain(website) !== domain)
			errors.push("公司网址与客户域名不一致");
		const contactFields = [
			fields.contactFirstName,
			fields.contactLastName,
			fields.contactEmail,
			fields.contactPhone,
			fields.contactTitle,
			fields.contactLinkedinUrl,
			fields.contactTwitterUrl,
			fields.contactFacebookUrl,
			fields.contactGender,
			fields.contactNotes,
		];
		const contact = contactFields.some(Boolean)
			? {
					firstName: fields.contactFirstName ?? "",
					lastName: fields.contactLastName || undefined,
					email: fields.contactEmail?.toLowerCase() || undefined,
					phone: fields.contactPhone || undefined,
					title: fields.contactTitle || undefined,
					linkedinUrl: fields.contactLinkedinUrl || undefined,
					twitterUrl: fields.contactTwitterUrl || undefined,
					facebookUrl: fields.contactFacebookUrl || undefined,
					gender: fields.contactGender || undefined,
					notes: fields.contactNotes || undefined,
				}
			: undefined;
		const result = customerImportRecordInput.safeParse({
			...(providedDefinitions !== undefined
				? { customFields, customFieldDefinitions }
				: {}),
			importTarget: input.target ?? "PRIVATE",
			poolGroupName: fields.poolGroupName || null,
			name: fields.name,
			shortName: fields.shortName || null,
			customerNumber: fields.customerNumber || null,
			address: fields.address || null,
			tagNames: fields.tagNames || null,
			domain: domain ?? undefined,
			customerType: fields.customerType || "LEAD",
			customerStageName: fields.customerStageName || null,
			leadSource: fields.leadSource || null,
			customerLevel: fields.customerLevel || null,
			industry: fields.industry || null,
			productInterest: fields.productInterest || null,
			website: website || null,
			country: country?.chinese || null,
			phone: fields.phone || null,
			fax: fields.fax || null,
			description: fields.description || null,
			contact,
		});
		if (!result.success)
			errors.push(
				...result.error.issues.map(
					(issue) => `${issue.path.join(".")}: ${issue.message}`,
				),
			);
		if ((fields.name?.length ?? 0) > 200)
			errors.push("客户名称最多 200 个字符");
		return result.success && !errors.length
			? {
					recordNumber: row.recordNumber,
					valid: true as const,
					data: result.data,
					errors,
				}
			: {
					recordNumber: row.recordNumber,
					valid: false as const,
					data: null,
					errors,
				};
	});
	const rows = groupCompanies
		? groupCustomerImportRows(parsedRows)
		: parsedRows;
	return {
		headers: parsed.headers,
		rows,
		total: rows.length,
		valid: rows.filter((row) => row.valid).length,
	};
}
