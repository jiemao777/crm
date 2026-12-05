import { Button } from "@crm/ui/components/button";
import { DateRangePicker } from "@crm/ui/components/date-range-picker";
import { useState } from "react";
import { createRoot } from "react-dom/client";

function Fixture() {
	const [range, setRange] = useState({
		from: "2026-10-01",
		through: "2026-10-02",
	});
	const [disabled, setDisabled] = useState(false);
	return (
		<>
			<DateRangePicker
				from={range.from}
				through={range.through}
				locale="zh-CN"
				placeholder="选择创建日期范围"
				clearLabel="清空"
				doneLabel="完成"
				disabled={disabled}
				onChange={setRange}
			/>
			<output>{JSON.stringify(range)}</output>
			<Button onClick={() => setDisabled(!disabled)}>切换禁用</Button>
		</>
	);
}
const root = document.getElementById("root");
if (!root) throw new Error("Fixture root missing");
createRoot(root).render(<Fixture />);
