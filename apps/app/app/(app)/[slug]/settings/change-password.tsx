"use client";

import { authClient } from "@crm/auth/client";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { Field, FieldDescription, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";

export function ChangePassword() {
	const { language } = useLanguage();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const id = useId();
	const [current, setCurrent] = useState("");
	const [next, setNext] = useState("");
	const [confirm, setConfirm] = useState("");
	const [pending, setPending] = useState(false);
	const mismatch = confirm.length > 0 && next !== confirm;
	async function submit() {
		setPending(true);
		try {
			const { error } = await authClient.changePassword({
				currentPassword: current,
				newPassword: next,
				revokeOtherSessions: true,
			});
			if (error) {
				toast.error(
					error.code === "INVALID_PASSWORD"
						? text("当前密码不正确", "The current password is incorrect")
						: error.code === "CREDENTIAL_ACCOUNT_NOT_FOUND"
							? text(
									"此账号没有登录密码，请联系管理员设置",
									"This account has no password; ask an admin to set one",
								)
							: (error.message ?? text("修改失败", "Could not change it")),
				);
				return;
			}
			setCurrent("");
			setNext("");
			setConfirm("");
			toast.success(
				text(
					"密码已修改，其他设备已登出",
					"Password changed; other devices were signed out",
				),
			);
		} finally {
			setPending(false);
		}
	}
	return (
		<Card>
			<CardHeader>
				<CardTitle>{text("修改密码", "Change password")}</CardTitle>
				<CardDescription>
					{text(
						"修改你自己的登录密码。修改后其他设备会被登出。",
						"Change your own sign-in password. Other devices will be signed out.",
					)}
				</CardDescription>
			</CardHeader>
			<CardContent>
				<div className="flex flex-col gap-4">
					<Field>
						<FieldLabel htmlFor={`${id}-current`}>
							{text("当前密码", "Current password")}
						</FieldLabel>
						<Input
							id={`${id}-current`}
							type="password"
							autoComplete="current-password"
							value={current}
							onChange={(event) => setCurrent(event.target.value)}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${id}-next`}>
							{text("新密码", "New password")}
						</FieldLabel>
						<Input
							id={`${id}-next`}
							type="password"
							autoComplete="new-password"
							value={next}
							onChange={(event) => setNext(event.target.value)}
						/>
						<FieldDescription>
							{text("至少 8 位。", "At least 8 characters.")}
						</FieldDescription>
					</Field>
					<Field data-invalid={mismatch || undefined}>
						<FieldLabel htmlFor={`${id}-confirm`}>
							{text("确认新密码", "Confirm new password")}
						</FieldLabel>
						<Input
							id={`${id}-confirm`}
							type="password"
							autoComplete="new-password"
							aria-invalid={mismatch || undefined}
							value={confirm}
							onChange={(event) => setConfirm(event.target.value)}
						/>
						{mismatch ? (
							<FieldDescription>
								{text(
									"两次输入的新密码不一致",
									"The new passwords do not match",
								)}
							</FieldDescription>
						) : null}
					</Field>
					<div>
						<Button
							disabled={
								pending ||
								!current ||
								next.length < 8 ||
								next !== confirm ||
								next === current
							}
							onClick={() => void submit()}
						>
							{text("修改密码", "Change password")}
						</Button>
					</div>
				</div>
			</CardContent>
		</Card>
	);
}
