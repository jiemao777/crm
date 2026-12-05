import { Button } from "@crm/ui/components/button";
import { CustomerProductCascaderMenus } from "@crm/ui/components/customer-product-cascader-menus";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import source from "../../../packages/db/test/fixtures/customer-product-identity-source.json";

function Fixture() {
	const [path, setPath] = useState<string[]>([]);
	const [checked, setChecked] = useState(
		new Map<string, boolean | "indeterminate">(),
	);
	const [events, setEvents] = useState<{ value: string; checked: boolean }[]>(
		[],
	);
	const [disabled, setDisabled] = useState(false);
	return (
		<>
			<Button onClick={() => setDisabled((value) => !value)}>切换禁用</Button>
			<CustomerProductCascaderMenus
				options={source.nodes}
				expandedPath={path}
				checked={checked}
				onExpandedPathChange={setPath}
				onCheckedChange={(value, selected) => {
					setChecked((previous) => new Map(previous).set(value, selected));
					setEvents((previous) => [...previous, { value, checked: selected }]);
				}}
				disabled={disabled}
				menuLabel="主营产品分类"
				expandLabel={(label) => `展开${label}`}
			/>
			<output aria-label="事件记录">
				{JSON.stringify({ path, events, disabled })}
			</output>
		</>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root");
createRoot(root).render(<Fixture />);
