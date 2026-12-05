import { Button } from "@crm/ui/components/button";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
	CustomerFollowTaskTargetEditor,
	type FollowTaskTarget,
} from "../app/(app)/[slug]/companies/settings/customer-follow-task-target-editor";

function Fixture() {
	const [target, setTarget] = useState<FollowTaskTarget>(() => {
		const params = new URL(window.location.href).searchParams;
		if (params.has("purchase"))
			return {
				mode: "AND",
				conditions: [
					{
						field: "annualPurchaseBand",
						operator: "in",
						value: null,
						values: ["NONE", "USD_1K_TO_5K"],
					},
				],
			};
		if (params.has("rating"))
			return {
				mode: "AND",
				conditions: [
					{ field: "customerStarRating", operator: "gte", value: "3" },
				],
			};
		return params.has("sources")
			? {
					mode: "AND",
					conditions: [
						{ field: "leadSource", operator: "eq", value: "历史停用来源" },
					],
				}
			: { mode: "ALL" };
	});
	const [disabled, setDisabled] = useState(false);
	return (
		<>
			<Button onClick={() => setDisabled((current) => !current)}>
				{disabled ? "允许编辑" : "禁止编辑"}
			</Button>
			<CustomerFollowTaskTargetEditor
				target={target}
				change={setTarget}
				disabled={disabled}
				stages={[
					{ id: "inquiry", name: "询盘客户" },
					{ id: "active", name: "成交客户" },
				]}
				sources={{
					configured: true,
					rows: [{ name: "展会" }, { name: "__none" }],
				}}
			/>
			<pre>{JSON.stringify(target)}</pre>
		</>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Fixture root missing");
createRoot(root).render(<Fixture />);
