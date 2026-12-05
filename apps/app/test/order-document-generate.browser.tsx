import { Button } from "@crm/ui/components/button";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { OrderDocumentGenerate } from "../components/crm/order-document-generate";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root");
const failureMode = new URLSearchParams(window.location.search).has(
	"storage-failure",
);
let rejectWrites = false;
if (failureMode) {
	const originalSetItem = Storage.prototype.setItem;
	Storage.prototype.setItem = function (key: string, value: string) {
		if (rejectWrites) throw new Error("隔离验收：存储写入失败");
		originalSetItem.call(this, key, value);
	};
}

function Fixture() {
	const [failing, setFailing] = useState(false);
	return (
		<>
			{failureMode ? (
				<Button
					onClick={() => {
						rejectWrites = !failing;
						setFailing(!failing);
					}}
				>
					{failing ? "恢复存储写入" : "模拟存储写入失败"}
				</Button>
			) : null}
			<OrderDocumentGenerate companyId="fixture" orderId="order-fixture" />
		</>
	);
}
createRoot(root).render(
	<TRPCReactProvider>
		<LanguageProvider initialLanguage="zh">
			<Fixture />
		</LanguageProvider>
	</TRPCReactProvider>,
);
