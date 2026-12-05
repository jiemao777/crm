"use client";

import { Button } from "@crm/ui/components/button";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@crm/ui/components/tabs";
import Link from "next/link";
import { parseAsStringEnum, useQueryState } from "nuqs";
import {
	PageShellActions,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";
import { CustomerFollowTaskList } from "./customer-follow-task-list";
import { CustomerMailReplyTaskList } from "./customer-mail-reply-task-list";

const taskTypeParser = parseAsStringEnum(["FOLLOW_CUSTOMER", "REPLY_EMAIL"])
	.withDefault("FOLLOW_CUSTOMER")
	.withOptions({ history: "push" });

export function CustomerTaskWorkspace({ slug }: { slug: string }) {
	const { language } = useLanguage();
	const [taskType, setTaskType] = useQueryState("taskType", taskTypeParser);
	return (
		<>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>
						{localizeUiText(language, "跟进任务", "Follow-up tasks")}
					</PageShellTitle>
				</PageShellHeading>
				<PageShellActions>
					<Button asChild variant="outline">
						<Link href={`/${encodeURIComponent(slug)}/companies`}>
							{localizeUiText(language, "返回客户", "Back to customers")}
						</Link>
					</Button>
				</PageShellActions>
			</PageShellHeader>
			<Tabs
				value={taskType}
				onValueChange={(value) => {
					if (value === "FOLLOW_CUSTOMER" || value === "REPLY_EMAIL")
						void setTaskType(value);
				}}
			>
				<TabsList
					variant="line"
					aria-label={
						language !== "en"
							? localizeUiText(language, "任务类型")
							: "Task type"
					}
				>
					<TabsTrigger value="FOLLOW_CUSTOMER">
						{language !== "en"
							? localizeUiText(language, "跟进客户")
							: "Customer follow-up"}
					</TabsTrigger>
					<TabsTrigger value="REPLY_EMAIL">
						{language !== "en"
							? localizeUiText(language, "回复邮件")
							: "Email replies"}
					</TabsTrigger>
				</TabsList>
				<TabsContent value="FOLLOW_CUSTOMER">
					<CustomerFollowTaskList slug={slug} />
				</TabsContent>
				<TabsContent value="REPLY_EMAIL">
					<CustomerMailReplyTaskList slug={slug} />
				</TabsContent>
			</Tabs>
		</>
	);
}
