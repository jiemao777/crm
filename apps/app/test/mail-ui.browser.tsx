"use client";
import { useMountEffect } from "@crm/ui/hooks/use-mount-effect";
import { useState } from "react";
import { Mailbox } from "../app/(app)/[slug]/mail/mailbox";
import { LanguageProvider } from "../lib/i18n";

export default function MailUiFixture() {
	const [ready, setReady] = useState(false);
	useMountEffect(() => {
		const original = window.fetch;
		window.fetch = Object.assign(
			(input: Parameters<typeof fetch>[0], init?: RequestInit) =>
				original(
					typeof input === "string" && input.startsWith("/api/trpc")
						? input.replace("/api/trpc", "/api/mail-ui-rpc")
						: input,
					init,
				),
			original,
		);
		setReady(true);
		return () => {
			window.fetch = original;
		};
	});
	return (
		<LanguageProvider initialLanguage="zh">
			<div className="flex h-screen flex-col">
				<header className="flex h-12 shrink-0 items-center justify-between border-b px-4">
					<h1>隔离测试邮箱</h1>
					<div id="app-header-actions" />
				</header>
				{ready ? <Mailbox /> : <p>加载测试邮箱…</p>}
			</div>
		</LanguageProvider>
	);
}
