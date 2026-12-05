import { plainMailDocument, readMailDocument } from "@crm/db/mail-content";
import { Button } from "@crm/ui/components/button";
import {
	MailOrganizationActions,
	MailOrganizationHint,
	MailOrganizationStack,
} from "@crm/ui/components/mail-organization-layout";
import { Toaster } from "@crm/ui/components/sonner";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MailAutomationDialog } from "../app/(app)/[slug]/mail/mail-automation-dialog";
import { MailBulkDialog } from "../app/(app)/[slug]/mail/mail-bulk-dialog";
import { MailImportDialogFixture } from "../app/(app)/[slug]/mail/mail-import-fixture";
import { MailNotifications } from "../app/(app)/[slug]/mail/mail-notifications";
import { SendRecovery } from "../app/(app)/[slug]/mail/send-recovery";
import { MailOrganizationSettings } from "../app/(app)/[slug]/settings/mail-organization/organization-settings";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

const snapshot = {
	draftId: "fixture-source",
	contentVersion: "a".repeat(64),
	attachmentIds: [],
	expectedSender: "sales@example.test",
	subject: "Offer for {{name}} at {{company}}",
	body: "Hello {{name}}, your {{company}} quote is ready. Contact {{email}}.",
	editorDocument: readMailDocument({
		type: "doc" as const,
		content: [
			...plainMailDocument(
				"Hello {{name}}, your {{company}} quote is ready. Contact {{email}}.",
			).content,
			{
				type: "blockquote" as const,
				content: plainMailDocument("Original text retains {{name}}.").content,
			},
			{
				type: "signature" as const,
				attrs: { key: "fixture-signature" },
				content: plainMailDocument("Team signature retains {{company}}.")
					.content,
			},
		],
	}),
};

function Workflows({ page, mode }: { page: string; mode: string }) {
	const queryClient = useQueryClient();
	const trpc = useTRPC();
	const [queueOpen, setQueueOpen] = useState(page === "queue");
	const [recoveryOpen, setRecoveryOpen] = useState(page === "recovery");
	const [action, setAction] = useState("尚未操作");
	async function changeSourceAccess(
		path: "/revoke" | "/restore" | "/list-error" | "/disappear",
	) {
		await fetch(path, { method: "POST" });
		await Promise.all([
			queryClient.invalidateQueries({
				queryKey: trpc.mailAutomation.jobsList.pathKey(),
			}),
			queryClient.invalidateQueries({
				queryKey: trpc.mailAutomation.trackingList.pathKey(),
			}),
			queryClient.invalidateQueries({
				queryKey: trpc.google.sendAttempts.pathKey(),
			}),
			queryClient.invalidateQueries({
				queryKey: trpc.google.sendHistory.pathKey(),
			}),
		]);
		setAction(
			path === "/revoke"
				? "内存源邮箱访问已撤销"
				: path === "/restore"
					? "内存源邮箱访问已恢复"
					: path === "/disappear"
						? "内存审核列表记录已移除"
						: "内存列表权限错误",
		);
	}
	return (
		<MailOrganizationStack>
			<MailOrganizationHint>
				邮件工作流内存验收：真实 UI
				组件，仅使用本机内存数据，不连接数据库或邮件服务。
			</MailOrganizationHint>
			<MailOrganizationActions>
				<a href="/import">导入</a>
				<a href="/queue">发送队列与追踪</a>
				<a href="/bulk">群发预览</a>
				<a href="/organization">文件夹、标签与规则</a>
				<a href="/recovery">发送结果核对</a>
				<a href="/notifications">新邮件提示</a>
			</MailOrganizationActions>
			<output id="workflow-fixture-action">{action}</output>
			{page === "notifications" ? (
				<>
					<MailNotifications />
					<MailOrganizationHint>
						页面加载先建立基线，收到内存邮件后在下一次 30
						秒检查显示真实站内提示。
					</MailOrganizationHint>
					<MailOrganizationActions>
						{["/new-mail", "/notifications-off", "/notifications-on"].map(
							(path) => (
								<Button
									key={path}
									variant="outline"
									onClick={async () => {
										await fetch(path, { method: "POST" });
										setAction(
											path === "/new-mail"
												? "内存邮件已到达"
												: path === "/notifications-off"
													? "内存新邮件提示已关闭"
													: "内存新邮件提示已开启",
										);
									}}
								>
									{path === "/new-mail"
										? "收到一封内存邮件"
										: path === "/notifications-off"
											? "关闭内存提示"
											: "开启内存提示"}
								</Button>
							),
						)}
						<Button
							variant="outline"
							onClick={() => void changeSourceAccess("/revoke")}
						>
							撤销读取权限
						</Button>
						<Button
							variant="outline"
							onClick={() => void changeSourceAccess("/restore")}
						>
							恢复读取权限
						</Button>
					</MailOrganizationActions>
				</>
			) : page === "import" ? (
				<MailImportDialogFixture
					mode={mode === "uploading" || mode === "error" ? mode : "normal"}
				/>
			) : page === "organization" ? (
				<MailOrganizationSettings />
			) : (
				<>
					<MailOrganizationActions>
						<Button onClick={() => setQueueOpen(true)}>打开发送队列</Button>
						<Button variant="outline" onClick={() => setRecoveryOpen(true)}>
							打开发送结果核对
						</Button>
						<Button
							variant="outline"
							onClick={() => void changeSourceAccess("/revoke")}
						>
							撤销源邮箱访问
						</Button>
						<Button
							variant="outline"
							onClick={() => void changeSourceAccess("/restore")}
						>
							恢复源邮箱访问
						</Button>
						<Button
							variant="outline"
							onClick={() => void changeSourceAccess("/list-error")}
						>
							模拟列表权限错误
						</Button>
						<Button
							variant="outline"
							onClick={() => void changeSourceAccess("/disappear")}
						>
							移除审核列表记录
						</Button>
						<MailBulkDialog
							disabled={false}
							defaultInterval={60}
							prepare={async () => snapshot}
							onQueued={async () => setAction("内存群发已创建")}
						/>
					</MailOrganizationActions>
					<MailAutomationDialog
						open={queueOpen}
						onOpenChange={setQueueOpen}
						onOpenDraft={(id) => setAction(`内存草稿：${id}`)}
						onRecovery={() => {
							setQueueOpen(false);
							setRecoveryOpen(true);
							setAction("内存发送结果核对入口");
						}}
					/>
					<SendRecovery
						open={recoveryOpen}
						onOpenChange={setRecoveryOpen}
						hideTrigger
					/>
				</>
			)}
			<Toaster />
		</MailOrganizationStack>
	);
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing mail workflow fixture root.");
createRoot(root).render(
	<LanguageProvider
		initialLanguage={root.dataset.language === "en" ? "en" : "zh"}
	>
		<TRPCReactProvider>
			<Workflows
				page={root.dataset.page ?? "import"}
				mode={root.dataset.mode ?? "normal"}
			/>
		</TRPCReactProvider>
	</LanguageProvider>,
);
