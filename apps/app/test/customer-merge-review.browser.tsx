import { Button } from "@crm/ui/components/button";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MergeReview } from "../app/(app)/[slug]/companies/merge-review";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider } from "../lib/trpc/client";

function Fixture() {
	const [allowed, setAllowed] = useState(true);
	const [busy, setBusy] = useState(false);
	const [done, setDone] = useState(0);
	return (
		<>
			<Button disabled={busy} onClick={() => setAllowed(!allowed)}>
				{allowed ? "关闭合并入口权限" : "恢复合并入口权限"}
			</Button>
			<MergeReview
				keepId="keep"
				mergeIds={["merge"]}
				allowed={allowed}
				onBusy={setBusy}
				onCancel={() => {}}
				onDone={async () => {
					setDone((value) => value + 1);
				}}
			/>
			<output id="merge-review-state">
				{JSON.stringify({ allowed, busy, done })}
			</output>
		</>
	);
}
const root = document.getElementById("root");
if (!root) throw Error("Fixture root required");
createRoot(root).render(
	<LanguageProvider initialLanguage="zh">
		<TRPCReactProvider>
			<Fixture />
		</TRPCReactProvider>
	</LanguageProvider>,
);
