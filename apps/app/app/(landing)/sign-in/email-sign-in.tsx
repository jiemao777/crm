"use client";

import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { Spinner } from "@crm/ui/components/spinner";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";

const rememberedEmailKey = "crm.rememberedSignInEmail";

async function rememberCredentials(email: string, password: string) {
	try {
		localStorage.setItem(rememberedEmailKey, email);
	} catch {
		// The browser may block site storage independently of its password manager.
	}

	const { PasswordCredential } = window as Window & {
		PasswordCredential?: new (data: {
			id: string;
			password: string;
		}) => Credential;
	};
	if (PasswordCredential && navigator.credentials) {
		try {
			await navigator.credentials.store(
				new PasswordCredential({ id: email, password }),
			);
		} catch {
			// Declining to save a password must still complete the sign-in.
		}
	}
}

export function EmailSignIn() {
	const { t } = useLanguage();
	const emailId = useId();
	const passwordId = useId();
	const rememberId = useId();
	const emailInput = useRef<HTMLInputElement>(null);
	const [remember, setRemember] = useState(false);
	const [pending, setPending] = useState(false);

	useEffect(() => {
		try {
			const savedEmail = localStorage.getItem(rememberedEmailKey);
			if (savedEmail) {
				setRemember(true);
				if (emailInput.current && !emailInput.current.value) {
					emailInput.current.value = savedEmail;
				}
			}
		} catch {
			// Site storage is optional.
		}
	}, []);

	function changeRemember(checked: boolean) {
		setRemember(checked);
		if (!checked) {
			try {
				localStorage.removeItem(rememberedEmailKey);
			} catch {
				// Site storage is optional.
			}
		}
	}

	async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (pending) return;
		const data = new FormData(event.currentTarget);
		const email = String(data.get("email"));
		const password = String(data.get("password"));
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

			if (remember) await rememberCredentials(email, password);
			window.location.replace("/");
		} catch (error) {
			toast.error(error instanceof Error ? error.message : t("signin.failed"));
			setPending(false);
		}
	}

	return (
		<form className="flex flex-col gap-4" method="post" onSubmit={handleSubmit}>
			<FieldGroup>
				<Field>
					<FieldLabel htmlFor={emailId}>{t("signin.email")}</FieldLabel>
					<Input
						id={emailId}
						name="email"
						ref={emailInput}
						type="email"
						placeholder="you@company.com"
						autoComplete={remember ? "username" : "off"}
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
						name="password"
						type="password"
						placeholder="••••••••"
						autoComplete={remember ? "current-password" : "off"}
						enterKeyHint="go"
						className="max-md:min-h-11 max-md:text-base"
						required
					/>
				</Field>
				<Field orientation="horizontal">
					<Checkbox
						id={rememberId}
						checked={remember}
						disabled={pending}
						onCheckedChange={(checked) => changeRemember(checked === true)}
					/>
					<FieldLabel htmlFor={rememberId}>
						{t("signin.rememberCredentials")}
					</FieldLabel>
				</Field>
			</FieldGroup>

			<Button type="submit" className="max-md:min-h-11" disabled={pending}>
				{pending ? <Spinner data-icon="inline-start" /> : null}
				{t("signin.submit")}
			</Button>
		</form>
	);
}
