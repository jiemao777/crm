"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { CustomerProductPicker } from "@crm/ui/components/customer-product-picker";
import { Skeleton } from "@crm/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

export function CustomerMainProductPicker({
	id,
	values,
	onChange,
	disabled = false,
}: {
	id?: string;
	values: readonly string[];
	onChange: (values: string[]) => void;
	disabled?: boolean;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const text = (chinese: string, english: string) =>
		localizeUiText(language, chinese, english);
	const query = useQuery(trpc.companies.mainProductCatalog.queryOptions());
	if (query.isPending) return <Skeleton className="h-8 w-full" />;
	if (query.isError)
		return (
			<Alert>
				<AlertDescription>{query.error.message}</AlertDescription>
				<Button
					type="button"
					variant="outline"
					disabled={query.isFetching}
					onClick={() => query.refetch()}
				>
					{text("重试", "Retry")}
				</Button>
			</Alert>
		);
	return (
		<CustomerProductPicker
			id={id}
			options={query.data.nodes}
			values={values}
			onChange={onChange}
			disabled={disabled}
			labels={{
				placeholder: text("请选择", "Select"),
				search: text("搜索主营产品", "Search main products"),
				menu: text("主营产品分类", "Main product categories"),
				empty: text("暂无数据", "No results"),
				clear: text("清空主营产品", "Clear main products"),
				expand: (label) =>
					localizeUiText(
						language,
						{ parts: ["展开"], values: [label] },
						`Expand ${label}`,
					),
				remove: (label) =>
					localizeUiText(
						language,
						{ parts: ["移除"], values: [label] },
						`Remove ${label}`,
					),
			}}
		/>
	);
}
