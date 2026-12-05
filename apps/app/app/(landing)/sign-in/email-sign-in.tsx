"use client";

import { Button } from "@crm/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { Spinner } from "@crm/ui/components/spinner";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";

export function EmailSignIn() {
	const { t } = useLanguage();
	const emailId = useId();
	const passwordId = useId();
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [pending, setPending] = useState(false);

	async function handleSubmit(event: React.FormEvent) {
		event.preventDefault();
		setPending(true);

		try {
			const response = await fetch("/api/auth/sign-in/email", {
				method: "POST",
				headers: { "content-type": "application/json" },
				credentials: "same-origin",
				body: JSON.stringify({ email, password }),
			});

			const body = (await response.json().catch(() => null)) as {
				error?: { message?: string } | string;
				message?: string;
			} | null;

			if (!response.ok) {
				const message =
					typeof body?.error === "object"
						? body.error.message
						: typeof body?.error === "string"
							? body.error
							: body?.message;
				throw new Error(message ?? t("signin.failed"));
			}

			window.location.replace("/");
		} catch (error) {
			toast.error(error instanceof Error ? error.message : t("signin.failed"));
			setPending(false);
		}
	}

	return (
		<form className="flex flex-col gap-4" onSubmit={handleSubmit}>
			<FieldGroup>
				<Field>
					<FieldLabel htmlFor={emailId}>{t("signin.email")}</FieldLabel>
					<Input
						id={emailId}
						type="email"
						value={email}
						onChange={(event) => setEmail(event.target.value)}
						placeholder="you@company.com"
						autoComplete="username"
						autoCapitalize="none"
						spellCheck={false}
						enterKeyHint="next"
						className="max-md:min-h-11 max-md:text-base"
						required
					/>
				</Field>
				<Field>
					<FieldLabel htmlFor={passwordId}>{t("signin.password")}</FieldLabel>
					<Input
						id={passwordId}
						type="password"
						value={password}
						onChange={(event) => setPassword(event.target.value)}
						placeholder="••••••••"
						autoComplete="current-password"
						enterKeyHint="go"
						className="max-md:min-h-11 max-md:text-base"
						required
					/>
				</Field>
			</FieldGroup>

			<Button
				type="submit"
				className="max-md:min-h-11"
				disabled={pending || !email || !password}
			>
				{pending ? <Spinner data-icon="inline-start" /> : null}
				{t("signin.submit")}
			</Button>
		</form>
	);
}
