import { Button } from "@crm/ui/components/button";
import { CustomerMatchingTreePicker } from "@crm/ui/components/customer-matching-tree-picker";
import { useState } from "react";
import { createRoot } from "react-dom/client";

function Fixture() {
	const [values, setValues] = useState<string[]>([]);
	const [disabled, setDisabled] = useState(false);
	return (
		<>
			<Button onClick={() => setDisabled((previous) => !previous)}>
				切换锁定
			</Button>
			<p>已选键：{JSON.stringify(values)}</p>
			<CustomerMatchingTreePicker
				options={[
					{ value: "first", label: "重名分类", keywords: [], parentId: null },
					{
						value: "first-child",
						label: "谷物",
						keywords: ["grain"],
						parentId: "first",
					},
					{ value: "second", label: "重名分类", keywords: [], parentId: null },
					{
						value: "second-child",
						label: "稻米",
						keywords: ["rice"],
						parentId: "second",
					},
				]}
				value={values}
				onValueChange={setValues}
				disabled={disabled}
				searchLabel="搜索分类"
				emptyLabel="没有匹配选项"
				expandLabel="展开"
				collapseLabel="收起"
			/>
		</>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Fixture root missing");
createRoot(root).render(<Fixture />);
