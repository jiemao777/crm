"use client";

import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { useId } from "react";
import {
	type ProductLogistics,
	productLogistics,
} from "../../../../../api/src/products/product-logistics.contracts";
import { productPriceAmount } from "../../../../../api/src/products/product-pricing.contracts";

const sections = [
	{
		key: "product",
		label: "尺寸信息",
		fields: [
			["length", "产品长度（cm）"],
			["width", "产品宽度（cm）"],
			["height", "产品高度（cm）"],
			["volume", "产品体积（m³）"],
			["netWeight", "产品净重（kg）"],
		],
	},
	{
		key: "packaging",
		label: "包装信息",
		fields: [
			["length", "包装长度（cm）"],
			["width", "包装宽度（cm）"],
			["height", "包装高度（cm）"],
			["volume", "包装体积（m³）"],
			["grossWeight", "包装毛重（kg）"],
			["productCount", "每包装产品数"],
			["description", "包装说明"],
		],
	},
	{
		key: "carton",
		label: "外箱信息",
		fields: [
			["length", "单箱长度（cm）"],
			["width", "单箱宽度（cm）"],
			["height", "单箱高度（cm）"],
			["volume", "单箱体积（m³）"],
			["netWeight", "单箱净重（kg）"],
			["grossWeight", "单箱毛重（kg）"],
			["productCount", "每箱产品数"],
			["packagingMethod", "包装方式"],
		],
	},
] as const;

export type LogisticsDraft = Record<
	"product" | "packaging" | "carton",
	Record<string, string>
>;
const textFields = new Set(["description", "packagingMethod"]);

export function logisticsDraft(
	initial: ProductLogistics | null,
): LogisticsDraft {
	return {
		product: {
			length: initial?.product.length ?? "",
			width: initial?.product.width ?? "",
			height: initial?.product.height ?? "",
			volume: initial?.product.volume ?? "",
			netWeight: initial?.product.netWeight ?? "",
		},
		packaging: {
			length: initial?.packaging.length ?? "",
			width: initial?.packaging.width ?? "",
			height: initial?.packaging.height ?? "",
			volume: initial?.packaging.volume ?? "",
			grossWeight: initial?.packaging.grossWeight ?? "",
			productCount: initial?.packaging.productCount ?? "",
			description: initial?.packaging.description ?? "",
		},
		carton: {
			length: initial?.carton.length ?? "",
			width: initial?.carton.width ?? "",
			height: initial?.carton.height ?? "",
			volume: initial?.carton.volume ?? "",
			netWeight: initial?.carton.netWeight ?? "",
			grossWeight: initial?.carton.grossWeight ?? "",
			productCount: initial?.carton.productCount ?? "",
			packagingMethod: initial?.carton.packagingMethod ?? "",
		},
	};
}

export function parseLogisticsDraft(draft: LogisticsDraft) {
	if (
		Object.values(draft).every((section) =>
			Object.values(section).every((value) => value.trim() === ""),
		)
	)
		return { success: true as const, data: null };
	return productLogistics.safeParse(
		Object.fromEntries(
			Object.entries(draft).map(([section, fields]) => [
				section,
				Object.fromEntries(
					Object.entries(fields).map(([key, value]) => [
						key,
						textFields.has(key) ? value : value.trim() === "" ? null : value,
					]),
				),
			]),
		),
	);
}

export function productVolume(
	length: string,
	width: string,
	height: string,
): string | null {
	if (
		![length, width, height].every(
			(value) => productPriceAmount.safeParse(value).success,
		)
	)
		return null;
	const volume =
		(Number(length) / 100) * (Number(width) / 100) * (Number(height) / 100);
	return volume.toFixed(6).replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1");
}

export function formatLogisticsMeasurement(
	key: string,
	value: string,
	section: keyof LogisticsDraft = "product",
): string {
	const precision = ["length", "width", "height"].includes(key)
		? 2
		: ["netWeight", "grossWeight"].includes(key)
			? section === "carton"
				? 2
				: 4
			: key === "productCount" && section === "carton"
				? 2
				: null;
	if (precision === null || !/^\d+(?:\.\d*)?$/.test(value)) return value;
	const [whole, fraction] = value.split(".");
	return fraction === undefined
		? value
		: `${whole}.${fraction.slice(0, precision)}`;
}

export function ProductLogisticsEditor({
	draft,
	disabled,
	onChange,
}: {
	draft: LogisticsDraft;
	disabled: boolean;
	onChange: (value: LogisticsDraft) => void;
}) {
	const prefix = useId();
	const validation = parseLogisticsDraft(draft);
	return (
		<FieldGroup>
			{sections.map((section) => (
				<FieldGroup key={section.key}>
					<FieldLabel>{section.label}</FieldLabel>
					{section.fields.map(([key, label]) => (
						<Field key={key}>
							<FieldLabel htmlFor={`${prefix}-${section.key}-${key}`}>
								{label}
							</FieldLabel>
							<Input
								id={`${prefix}-${section.key}-${key}`}
								value={draft[section.key][key] ?? ""}
								disabled={disabled}
								maxLength={textFields.has(key) ? 20000 : 80}
								inputMode={textFields.has(key) ? "text" : "decimal"}
								onChange={(event) => {
									const next = {
										...draft[section.key],
										[key]: formatLogisticsMeasurement(
											key,
											event.target.value,
											section.key,
										),
									};
									if (["length", "width", "height"].includes(key)) {
										const volume = productVolume(
											next.length ?? "",
											next.width ?? "",
											next.height ?? "",
										);
										if (volume !== null) next.volume = volume;
									}
									onChange({ ...draft, [section.key]: next });
								}}
							/>
						</Field>
					))}
				</FieldGroup>
			))}
			{!validation.success && (
				<p role="status">
					请填写非负数；每包装产品数最多八位小数，其他字段最多六位小数。
				</p>
			)}
		</FieldGroup>
	);
}
