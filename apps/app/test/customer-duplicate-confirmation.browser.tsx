import { Button } from "@crm/ui/components/button";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "sonner";
import { useCustomerDuplicateConfirmation } from "../components/crm/customer-duplicate-confirmation";
import { LanguageProvider } from "../lib/i18n";

function Fixture() {
	const [saved, setSaved] = useState<unknown[]>([]);
	const duplicate = useCustomerDuplicateConfirmation<{
		name: string;
		contact: { email: string };
	}>((input, confirmation) =>
		setSaved((rows) => [...rows, { input, confirmation }]),
	);
	const warning = {
		status: "CONFIRMATION_REQUIRED",
		blocked: [],
		warnings: ["name", "email"],
		confirmation: { version: 3, fingerprint: "a".repeat(64) },
	};
	return (
		<>
			<Button
				onClick={() => {
					const input = {
						name: "Original submission",
						contact: { email: "original@fixture.invalid" },
					};
					duplicate.handle({ data: { duplicate: warning } }, input);
					input.name = "Changed afterward";
					input.contact.email = "changed@fixture.invalid";
				}}
			>
				测试警告
			</Button>
			<Button
				onClick={() =>
					duplicate.handle(
						{
							data: {
								duplicate: {
									status: "BLOCKED",
									blocked: ["phone"],
									warnings: [],
									confirmation: null,
								},
							},
						},
						{ name: "Blocked", contact: { email: "blocked@fixture.invalid" } },
					)
				}
			>
				测试阻止
			</Button>
			<output aria-label="确认保存记录">{JSON.stringify(saved)}</output>
			{duplicate.dialog}
			<Toaster />
		</>
	);
}
const root = document.getElementById("root");
if (!root) throw Error("Missing duplicate fixture root");
createRoot(root).render(
	<LanguageProvider
		initialLanguage={
			new URLSearchParams(location.search).get("language") === "en"
				? "en"
				: "zh"
		}
	>
		<Fixture />
	</LanguageProvider>,
);
