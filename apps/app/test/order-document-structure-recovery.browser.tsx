import { Button } from "@crm/ui/components/button";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { OrderDocumentTemplateStructureEditor } from "../components/crm/order-document-template-structure-editor";
import { LanguageProvider } from "../lib/i18n";
import { orderDocumentStructureKeys } from "../lib/order-document-structure-draft";
import { TRPCReactProvider } from "../lib/trpc/client";

const pending = 'broken pending\n{"requestId":"retained-original"';
const draft = "broken draft\n原文保留";
const validPending = JSON.stringify({
	requestId: "123e4567-e89b-42d3-a456-426614174000",
	expectedVersion: 1,
	name: "Recovered PI",
	operations: [
		{ sheet: "Sheet1", axis: "ROW", action: "INSERT", position: 1, count: 1 },
	],
	confirmRemovedBindings: false,
});
const keys = orderDocumentStructureKeys("fixture", "template-fixture");
const other = orderDocumentStructureKeys("other-user", "template-fixture");

function Fixture() {
	const [open, setOpen] = useState(false);
	const [verified, setVerified] = useState(false);
	const [valid, setValid] = useState(false);
	const [saved, setSaved] = useState(false);
	const [templateVersion, setTemplateVersion] = useState(1);
	const [restarted, setRestarted] = useState(false);
	return (
		<>
			<Button
				onClick={() => {
					sessionStorage.setItem(keys.pending, pending);
					sessionStorage.setItem(keys.draft, draft);
					sessionStorage.setItem(other.pending, "other-user-record");
					setOpen(true);
				}}
			>
				载入损坏恢复样本
			</Button>
			<Button
				onClick={() => {
					sessionStorage.setItem(keys.pending, validPending);
					sessionStorage.setItem(keys.draft, draft);
					sessionStorage.setItem(other.pending, "other-user-record");
					setValid(true);
					setOpen(true);
				}}
			>
				载入有效请求及损坏草稿
			</Button>
			<Button onClick={() => setOpen(true)}>重新打开恢复样本</Button>
			<Button
				onClick={() => {
					sessionStorage.removeItem(keys.pending);
					sessionStorage.setItem(
						keys.draft,
						JSON.stringify({
							expectedVersion: 1,
							name: "Expired PI",
							operations: [
								{
									sheet: "Sheet1",
									axis: "ROW",
									action: "INSERT",
									position: 1,
									count: 1,
								},
							],
						}),
					);
					setOpen(true);
				}}
			>
				载入过期草稿
			</Button>
			<Button
				onClick={() => {
					const stored = JSON.parse(
						sessionStorage.getItem(keys.draft) ?? "null",
					);
					setRestarted(
						stored?.expectedVersion === templateVersion &&
							stored?.operations?.length === 0 &&
							sessionStorage.getItem(keys.pending) === null,
					);
				}}
			>
				验证按当前版本重新开始
			</Button>
			<Button
				onClick={() =>
					setVerified(
						sessionStorage.getItem(keys.pending) ===
							(valid ? validPending : pending) &&
							sessionStorage.getItem(keys.draft) === draft &&
							sessionStorage.getItem(other.pending) === "other-user-record",
					)
				}
			>
				验证恢复记录保留
			</Button>
			{verified ? <p>原始记录保留</p> : null}
			{saved ? <p>原请求保存已确认</p> : null}
			{restarted ? <p>当前版本草稿已重建</p> : null}
			{open ? (
				<OrderDocumentTemplateStructureEditor
					userId="fixture"
					template={{
						id: "template-fixture",
						name: "PI test",
						version: templateVersion,
					}}
					onClose={() => setOpen(false)}
					onSaved={() => {
						if (!valid) throw Error("Corrupted recovery must not save");
						setSaved(true);
						setTemplateVersion((version) => version + 1);
						setOpen(false);
					}}
				/>
			) : null}
		</>
	);
}

const root = document.getElementById("root");
if (!root) throw Error("Missing fixture root");
createRoot(root).render(
	<TRPCReactProvider>
		<LanguageProvider initialLanguage="zh">
			<Fixture />
		</LanguageProvider>
	</TRPCReactProvider>,
);
