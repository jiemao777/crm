"use client";
import { Badge } from "@crm/ui/components/badge";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { SupplierCreateForm } from "./supplier-create-form";

export function CreateSupplier() {
	const trpc = useTRPC(),
		cache = useCrmCache(),
		router = useRouter(),
		url = useWorkspaceUrl(),
		access = useAccess();
	const mutation = useMutation(trpc.suppliers.save.mutationOptions());
	const allowed =
		access.can("supplier", "create") && access.can("supplier", "read");
	const options = useQuery({
		...trpc.partnerReviews.formOptions.queryOptions({ kind: "supplier" }),
		enabled: allowed,
	});
	const review = useQuery({
		...trpc.partnerReviews.list.queryOptions({
			kind: "supplier",
			status: "pending",
			page: 1,
		}),
		enabled: allowed,
	});
	const reviewEnabled = review.data?.enabled;
	return (
		<>
			<header className="mx-auto grid w-full max-w-[1120px] gap-1">
				<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
					<h1 className="font-semibold text-xl">新建供应商</h1>
					{allowed ? (
						<>
							<Badge variant="tag">档案编号自动生成</Badge>
							{reviewEnabled !== undefined ? (
								<Badge variant="secondary">
									{reviewEnabled
										? "新建状态：线索 · 需档案审核"
										: "新建状态：线索"}
								</Badge>
							) : null}
						</>
					) : null}
				</div>
				{allowed ? (
					<p className="text-sm text-muted-foreground">
						{reviewEnabled === true
							? "录入供应商档案与收款资料，审核通过后可关联采购单、请款单与报价。"
							: "录入供应商档案与收款资料，档案生效后可关联采购单、请款单与报价。"}
					</p>
				) : null}
			</header>
			{!allowed || !options.data ? (
				<p
					className="mx-auto w-full max-w-[1120px] text-sm text-muted-foreground"
					role="status"
				>
					{!allowed
						? access.reason
						: options.isError
							? "读取表单权限失败，请刷新重试"
							: "正在读取表单…"}
				</p>
			) : (
				<SupplierCreateForm
					options={options.data}
					reviewEnabled={reviewEnabled}
					cancel={() => router.push(url("/suppliers"))}
					save={async (input) => {
						const result = await mutation.mutateAsync(input);
						await cache.partner("supplier");
						toast(
							"reviewPending" in result ? "已提交档案审核" : "供应商已创建",
							{
								icon: (
									<CheckCircle2
										className="size-4 text-primary"
										aria-hidden="true"
									/>
								),
							},
						);
						router.replace(
							url(
								"reviewPending" in result
									? "/suppliers"
									: `/suppliers/${encodeURIComponent(result.id)}`,
							),
						);
					}}
				/>
			)}
		</>
	);
}
