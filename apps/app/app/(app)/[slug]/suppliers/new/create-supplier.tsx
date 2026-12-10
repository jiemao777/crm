"use client";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { SupplierEditor } from "../supplier-form";
export function CreateSupplier() {
	const trpc = useTRPC(),
		cache = useCrmCache(),
		router = useRouter(),
		url = useWorkspaceUrl(),
		access = useAccess();
	const mutation = useMutation(trpc.suppliers.save.mutationOptions());
	if (!access.can("supplier", "create") || !access.can("supplier", "read"))
		return <p>{access.reason}</p>;
	return (
		<SupplierEditor
			cancel={() => router.push(url("/suppliers"))}
			save={async (input) => {
				const result = await mutation.mutateAsync(input);
				await cache.partner("supplier");
				toast.success(
					"reviewPending" in result ? "已提交档案审核" : "供应商已创建",
				);
				router.replace(
					url(
						"reviewPending" in result
							? "/suppliers"
							: "/suppliers/" + encodeURIComponent(result.id),
					),
				);
			}}
		/>
	);
}
