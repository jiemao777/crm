import { FilterMultiSelect } from "@crm/ui/components/filter-multi-select";
import { useState } from "react";
import { createRoot } from "react-dom/client";

function Fixture() {
	const [value, setValue] = useState<string[]>([]);
	return (
		<>
			<FilterMultiSelect
				value={value}
				onChange={setValue}
				maximum={2}
				options={[
					{ value: "a", label: "Alice" },
					{ value: "b", label: "Bob" },
					{ value: "c", label: "Carol" },
				]}
				labels={{
					placeholder: "选择跟进人",
					search: "搜索跟进人",
					empty: "没有匹配人员",
					selected: "已选",
					clear: "清空",
					done: "完成",
				}}
			/>
			<output>{JSON.stringify(value)}</output>
		</>
	);
}
const root = document.getElementById("root");
if (!root) throw new Error("Fixture root missing");
createRoot(root).render(<Fixture />);
