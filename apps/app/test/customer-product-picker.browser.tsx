import { Button } from "@crm/ui/components/button";
import { CustomerProductPicker } from "@crm/ui/components/customer-product-picker";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import catalog from "../../api/src/companies/customer-main-products.json";

function Fixture() {
	const [values, setValues] = useState<string[]>([]);
	const [events, setEvents] = useState<string[][]>([]);
	const [disabled, setDisabled] = useState(false);
	return (
		<>
			<Button onClick={() => setDisabled((value) => !value)}>切换禁用</Button>
			<CustomerProductPicker
				options={catalog.nodes}
				values={values}
				disabled={disabled}
				onChange={(next) => {
					setValues(next);
					setEvents((previous) => [...previous, next]);
				}}
				labels={{
					placeholder: "请选择",
					search: "搜索主营产品",
					menu: "主营产品分类",
					empty: "暂无数据",
					clear: "清空主营产品",
					expand: (label) => `展开${label}`,
					remove: (label) => `移除${label}`,
				}}
			/>
			<output aria-label="事件记录">
				{JSON.stringify({ values, events, disabled })}
			</output>
		</>
	);
}
const root = document.getElementById("root");
if (!root) throw Error("Missing fixture root");
createRoot(root).render(<Fixture />);
