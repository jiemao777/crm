import { Button } from "@crm/ui/components/button";
import {
	CustomerCriteriaEditor,
	type CustomerCriteriaValue,
} from "@crm/ui/components/customer-criteria-editor";
import { useState } from "react";
import { createRoot } from "react-dom/client";

function Fixture() {
	const [disabled, setDisabled] = useState(false);
	const [value, setValue] = useState<CustomerCriteriaValue>({
		kind: "condition",
		field: "country",
		operator: "is_null",
	});
	return (
		<>
			<Button onClick={() => setDisabled(!disabled)}>
				{disabled ? "允许编辑" : "禁止编辑"}
			</Button>
			<CustomerCriteriaEditor
				value={value}
				onChange={setValue}
				disabled={disabled}
				fields={[
					{ value: "country", label: "国家地区" },
					{ value: "industry", label: "行业" },
				]}
				labels={{
					and: "满足全部条件",
					or: "满足任一条件",
					empty: "为空",
					present: "不为空",
					condition: "添加条件",
					group: "添加条件组",
					remove: "移除条件",
				}}
			/>
			<pre>{JSON.stringify(value)}</pre>
		</>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Fixture root missing");
createRoot(root).render(<Fixture />);
