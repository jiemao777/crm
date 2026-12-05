"use client";

import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { SearchableSelect } from "@crm/ui/components/searchable-select";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Files } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { downloadQuotationFile } from "./download-quotation-file";

type QuoteSelection = { id: string; number: string };
type Template = RouterOutputs["quotations"]["listTemplates"][number];
type TemplateProps = {
	companyId?: string;
	quote?: QuoteSelection;
	hasEdits?: boolean;
	stale?: boolean;
};

export function QuotationTemplates(props: TemplateProps) {
	const trpc = useTRPC();
	const { t } = useLanguage();
	const catalog = useQuery(trpc.quotations.listTemplates.queryOptions());
	if (catalog.isSuccess && !catalog.data.length) return null;

	return (
		<Dialog>
			<DialogTrigger asChild>
				<Button type="button" variant="outline">
					<Files aria-hidden />
					{t("quotationTemplates.title")}
				</Button>
			</DialogTrigger>
			<DialogContent scrollable>
				<DialogHeader>
					<DialogTitle>{t("quotationTemplates.title")}</DialogTitle>
					<DialogDescription>
						{t("quotationTemplates.description")}
					</DialogDescription>
				</DialogHeader>
				{catalog.isPending ? (
					<p role="status">{t("common.loading")}</p>
				) : catalog.isError ? (
					<div role="alert">
						{catalog.error.message}
						<Button variant="link" onClick={() => void catalog.refetch()}>
							{t("common.retry")}
						</Button>
					</div>
				) : (
					<TemplateForm {...props} templates={catalog.data} />
				)}
			</DialogContent>
		</Dialog>
	);
}

function TemplateForm({
	companyId,
	quote,
	hasEdits,
	stale,
	templates,
}: TemplateProps & { templates: Template[] }) {
	const { t } = useLanguage();
	const trpc = useTRPC();
	const [templateId, setTemplateId] = useState(templates[0]?.id);
	const template = templates.find((item) => item.id === templateId);
	const [search, setSearch] = useState("");
	const q = useDeferredValue(search);
	const [pickedQuote, setPickedQuote] = useState<QuoteSelection>();
	const selected = quote ?? pickedQuote;
	const choices = useQuery({
		...trpc.quotations.list.queryOptions({ companyId, q, page: 1 }),
		enabled: !quote,
	});
	const download = useMutation({
		mutationFn: async (format: "xlsx" | "pdf") => {
			if (!selected || !template) return;
			await downloadQuotationFile(
				selected.id,
				format,
				`${selected.number}-${template.name}.${format}`,
				template.id,
			);
		},
	});
	return (
		<>
			<label className="grid gap-1 text-sm font-medium">
				{t("quotationTemplates.template")}
				<select
					className="h-8 w-full rounded-sm border border-input bg-background px-2 text-sm font-normal"
					value={templateId ?? ""}
					disabled={download.isPending}
					onChange={(event) => {
						setTemplateId(event.target.value);
						download.reset();
					}}
				>
					{templates.map((item) => (
						<option key={item.id} value={item.id}>
							{item.name}
						</option>
					))}
				</select>
			</label>
			{quote ? (
				<p className="text-sm">
					{t("quotationTemplates.quote")} · {quote.number}
				</p>
			) : (
				<div className="grid gap-1">
					<span className="text-sm font-medium">
						{t("quotationTemplates.quote")}
					</span>
					<SearchableSelect
						label={t("quotationTemplates.quote")}
						placeholder={t("quotationTemplates.pick")}
						searchLabel={t("quotationTemplates.search")}
						emptyLabel={
							choices.isFetching
								? t("common.loading")
								: t("quotationTemplates.noMatches")
						}
						value={pickedQuote?.id ?? ""}
						selectedLabel={pickedQuote?.number}
						disabled={download.isPending}
						options={(choices.isError ? [] : (choices.data?.rows ?? [])).map(
							(row) => ({
								value: row.id,
								label: `${row.quoteNumber} · ${row.company.name}`,
							}),
						)}
						onSearchChange={setSearch}
						onValueChange={(id) => {
							const row = choices.data?.rows.find((entry) => entry.id === id);
							if (row) setPickedQuote({ id, number: row.quoteNumber });
							download.reset();
						}}
					/>
					{choices.isError && (
						<div role="alert">
							{choices.error.message}
							<Button variant="link" onClick={() => void choices.refetch()}>
								{t("common.retry")}
							</Button>
						</div>
					)}
				</div>
			)}
			{stale && <p role="alert">{t("quotationTemplates.stale")}</p>}
			{hasEdits && !stale && (
				<p role="status">{t("quotationTemplates.unsaved")}</p>
			)}
			{download.isError && <p role="alert">{download.error.message}</p>}
			<DialogFooter>
				{template?.formats.map((format) => (
					<Button
						key={format}
						variant={format === "xlsx" ? "default" : "outline"}
						disabled={
							!selected ||
							stale ||
							(!quote && choices.isError) ||
							download.isPending
						}
						onClick={() => download.mutate(format)}
					>
						{download.isPending && download.variables === format
							? t("quotationTemplates.generating")
							: t("quotationTemplates.export", {
									format: format === "xlsx" ? "Excel" : "PDF",
								})}
					</Button>
				))}
			</DialogFooter>
		</>
	);
}
