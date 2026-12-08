import {
	PDF_PAGE_NUMBER_FORMATS,
	pdfPageNumbers,
	pdfWatermark,
} from "@crm/db/pdf-tools-contracts";
import { Card, CardContent, CardTitle } from "@crm/ui/components/card";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Input } from "@crm/ui/components/input";
import { Label } from "@crm/ui/components/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useId } from "react";
import { useLanguage } from "@/lib/i18n";
import { translate } from "@/lib/i18n-core";
import { NumberField } from "../pdf-editor/properties";
import type { Settings } from "./page-plan";

type Numbers = NonNullable<Settings["pageNumbers"]>;
export function pageNumberText(
	format: Numbers["format"],
	n: number,
	total: number,
) {
	if (format === "n") return String(n);
	if (format === "n_of_total") return n + " / " + total;
	return translate("zh", "pdfPlan.chineseNumber", { n, total });
}

function Choice<T extends string>({
	label,
	options,
	value,
	onChange,
	text,
}: {
	label: string;
	options: readonly T[];
	value: T;
	onChange: (value: T) => void;
	text: (value: T) => string;
}) {
	const id = useId();
	return (
		<div>
			<Label htmlFor={id}>{label}</Label>
			<Select
				value={value}
				onValueChange={(next) => {
					const option = options.find((item) => item === next);
					if (option) onChange(option);
				}}
			>
				<SelectTrigger id={id} aria-label={label}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{options.map((option) => (
						<SelectItem key={option} value={option}>
							{text(option)}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</div>
	);
}

export function PlanSettings({
	settings,
	change,
}: {
	settings: Settings;
	change: (settings: Settings) => void;
}) {
	const { t } = useLanguage();
	const id = useId();
	const { watermark, pageNumbers } = settings;
	return (
		<Card>
			<CardContent>
				<CardTitle>{t("pdfPlan.settings")}</CardTitle>
				<Label htmlFor={id + "-name"}>{t("pdfPlan.name")}</Label>
				<Input
					id={id + "-name"}
					maxLength={200}
					value={settings.name ?? ""}
					onChange={(e) => change({ ...settings, name: e.target.value })}
				/>
				<Label>
					<Checkbox
						aria-label={t("pdfPlan.watermark")}
						checked={!!watermark}
						onCheckedChange={(on) =>
							change({
								...settings,
								watermark: on
									? pdfWatermark.parse({ text: t("pdfPlan.watermark") })
									: undefined,
							})
						}
					/>
					{t("pdfPlan.watermark")}
				</Label>
				{watermark && (
					<>
						<Label htmlFor={id + "-text"}>{t("pdfPlan.text")}</Label>
						<Input
							id={id + "-text"}
							required
							maxLength={100}
							value={watermark.text}
							onChange={(e) =>
								change({
									...settings,
									watermark: { ...watermark, text: e.target.value },
								})
							}
						/>
						<NumberField
							label={t("pdfEditor.size")}
							min={8}
							max={200}
							step={1}
							value={watermark.fontSize}
							onChange={(fontSize) =>
								change({ ...settings, watermark: { ...watermark, fontSize } })
							}
						/>
						<Label htmlFor={id + "-color"}>{t("pdfEditor.color")}</Label>
						<Input
							id={id + "-color"}
							type="color"
							value={watermark.color}
							onChange={(e) =>
								change({
									...settings,
									watermark: { ...watermark, color: e.target.value },
								})
							}
						/>
						<NumberField
							label={t("pdfEditor.opacity")}
							min={0.05}
							max={1}
							step={0.05}
							value={watermark.opacity}
							onChange={(opacity) =>
								change({ ...settings, watermark: { ...watermark, opacity } })
							}
						/>
						<NumberField
							label={t("pdfPlan.angle")}
							min={-90}
							max={90}
							step={1}
							value={watermark.angle}
							onChange={(angle) =>
								change({ ...settings, watermark: { ...watermark, angle } })
							}
						/>
					</>
				)}
				<Label>
					<Checkbox
						aria-label={t("pdfPlan.numbers")}
						checked={!!pageNumbers}
						onCheckedChange={(on) =>
							change({
								...settings,
								pageNumbers: on ? pdfPageNumbers.parse({}) : undefined,
							})
						}
					/>
					{t("pdfPlan.numbers")}
				</Label>
				{pageNumbers && (
					<>
						<Choice
							label={t("pdfPlan.format")}
							options={PDF_PAGE_NUMBER_FORMATS}
							value={pageNumbers.format}
							text={(format) => pageNumberText(format, 3, 10)}
							onChange={(format) =>
								change({ ...settings, pageNumbers: { ...pageNumbers, format } })
							}
						/>
						<Choice
							label={t("pdfPlan.position")}
							options={["bottom-center", "bottom-right", "top-right"] as const}
							value={pageNumbers.position}
							text={(p) => t(`pdfPlan.${p}`)}
							onChange={(position) =>
								change({
									...settings,
									pageNumbers: { ...pageNumbers, position },
								})
							}
						/>
						<NumberField
							label={t("pdfEditor.size")}
							min={6}
							max={36}
							step={1}
							value={pageNumbers.fontSize}
							onChange={(fontSize) =>
								change({
									...settings,
									pageNumbers: { ...pageNumbers, fontSize },
								})
							}
						/>
						<NumberField
							label={t("pdfPlan.startAt")}
							min={1}
							max={100000}
							step={1}
							integer
							value={pageNumbers.startAt}
							onChange={(startAt) =>
								change({
									...settings,
									pageNumbers: { ...pageNumbers, startAt },
								})
							}
						/>
					</>
				)}
			</CardContent>
		</Card>
	);
}
