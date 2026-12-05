import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { MailOrganizationStack } from "@crm/ui/components/mail-organization-layout";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MailTrackingPanel } from "../app/(app)/[slug]/mail/mail-tracking-panel";
import { LanguageProvider } from "../lib/i18n";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

const root = document.getElementById("root");
if (!root) throw new Error("Missing tracking fixture root");
const language = root.dataset.language === "en" ? "en" : "zh";
const txt = (zh: string, en: string) => (language === "zh" ? zh : en);

function Fixture() {
	const queryClient = useQueryClient();
	const trpc = useTRPC();
	const [open, setOpen] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	async function refresh() {
		setRefreshing(true);
		try {
			await queryClient.invalidateQueries({
				queryKey: trpc.access.me.pathKey(),
			});
			await queryClient.invalidateQueries({
				queryKey: trpc.mailAutomation.pathKey(),
			});
		} finally {
			setRefreshing(false);
		}
	}
	return (
		<>
			<Button onClick={() => setOpen(true)}>
				{txt("打开追踪夹具", "Open tracking fixture")}
			</Button>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent size="wide" scrollable>
					<DialogHeader>
						<DialogTitle>
							{txt("隔离追踪验收", "Isolated tracking verification")}
						</DialogTitle>
						<DialogDescription>
							{txt(
								"仅内存测试记录，不连接数据库或邮件服务。",
								"Memory records only. No database or mail provider.",
							)}
						</DialogDescription>
					</DialogHeader>
					<MailOrganizationStack>
						<Button
							variant="outline"
							disabled={refreshing}
							onClick={() => void refresh()}
						>
							{txt("刷新夹具查询", "Refresh fixture queries")}
						</Button>
						<MailTrackingPanel open={open} />
					</MailOrganizationStack>
				</DialogContent>
			</Dialog>
		</>
	);
}

createRoot(root).render(
	<LanguageProvider initialLanguage={language}>
		<TRPCReactProvider>
			<Fixture />
		</TRPCReactProvider>
	</LanguageProvider>,
);
