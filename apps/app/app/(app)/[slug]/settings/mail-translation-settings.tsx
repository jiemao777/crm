"use client";

import type { MailTranslationMode } from "@crm/db/mail-translation";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";

type Settings = {
	mode: MailTranslationMode;
};

export function MailTranslationSettings() {
	const trpc = useTRPC();
	const settings = useQuery(trpc.settings.mailTranslation.queryOptions());
	const workspace = useQuery(trpc.workspace.get.queryOptions());
	if (!settings.data || !workspace.data) return null;
	return (
		<MailTranslationForm
			key={settings.data.mode}
			settings={settings.data}
			canManage={
				workspace.data.viewerRole === "owner" ||
				workspace.data.viewerRole === "admin"
			}
		/>
	);
}

function MailTranslationForm({
	settings,
	canManage,
}: {
	settings: Settings;
	canManage: boolean;
}) {
	const trpc = useTRPC();
	const cache = useQueryClient();
	const { language } = useLanguage();
	const en = language === "en";
	const [mode, setMode] = useState<MailTranslationMode>(settings.mode);
	const save = useMutation(
		trpc.settings.saveMailTranslation.mutationOptions({
			onSuccess: async () => {
				await cache.invalidateQueries({
					queryKey: trpc.settings.mailTranslation.queryKey(),
				});
				toast.success(
					en ? "Mail translation setting saved" : "邮件翻译设置已保存",
				);
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	return (
		<Card variant="settings">
			<CardHeader>
				<CardTitle>{en ? "Mail translation" : "邮件翻译"}</CardTitle>
				<CardDescription>
					{en
						? "Choose how all members translate received mail. The server enforces this choice for regular and subordinate mail."
						: "管理员选择收件邮件的翻译方式；普通邮件和下属邮件统一生效。"}
				</CardDescription>
			</CardHeader>
			<CardContent className="space-y-4">
				<div className="block space-y-2">
					<span>{en ? "Translation mode" : "翻译方式"}</span>
					<Select
						value={mode}
						onValueChange={(value) => setMode(value as MailTranslationMode)}
						disabled={!canManage || save.isPending}
					>
						<SelectTrigger aria-label={en ? "Translation mode" : "翻译方式"}>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="browser">
								{en ? "Browser translation" : "浏览器翻译"}
							</SelectItem>
							<SelectItem value="machine">
								{en
									? "Machine translation (not connected yet)"
									: "机器翻译（待接入）"}
							</SelectItem>
							<SelectItem value="ai">
								{en ? "AI translation (Agent)" : "AI 翻译（Agent）"}
							</SelectItem>
						</SelectContent>
					</Select>
				</div>
				{mode === "browser" ? (
					<p className="text-muted-foreground text-sm">
						{en
							? "Opens the mail in a browser translation view. Use the browser menu to translate the page; the application never sends this mail to Agent for translation."
							: "邮件将在浏览器专用阅读页打开；请使用浏览器菜单翻译页面。项目不会为翻译调用 Agent。"}
					</p>
				) : null}
				{mode === "machine" ? (
					<p className="text-muted-foreground text-sm">
						{en
							? "Machine translation is not connected yet. Mail translation will be unavailable in this mode and will not fall back to Agent."
							: "机器翻译服务尚未接入；此模式下翻译暂不可用，也不会回退到 Agent。"}
					</p>
				) : null}
				{mode === "ai" ? (
					<p className="text-muted-foreground text-sm">
						{en
							? "Uses the configured Agent model for mail translation."
							: "使用后台 Agent 当前配置的模型翻译邮件。"}
					</p>
				) : null}
				{canManage ? (
					<Button
						disabled={save.isPending}
						onClick={() => save.mutate({ mode })}
					>
						{en ? "Save" : "保存"}
					</Button>
				) : null}
			</CardContent>
		</Card>
	);
}
