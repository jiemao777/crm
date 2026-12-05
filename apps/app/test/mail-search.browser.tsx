import { Button } from "@crm/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	MailOrganizationActions,
	MailOrganizationHint,
	MailOrganizationStack,
} from "@crm/ui/components/mail-organization-layout";
import {
	useInfiniteQuery,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import { NuqsAdapter } from "nuqs/adapters/react";
import { useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { MailSearchDialog } from "../app/(app)/[slug]/mail/mail-search-dialog";
import { SubordinateMail } from "../app/(app)/[slug]/mail/subordinates/subordinate-mail";
import { LanguageProvider, useLanguage } from "../lib/i18n";
import {
	effectiveMailAttachmentFilter,
	mailSearchDestination,
	mailSearchFilterInput,
	mailSearchFilterUpdates,
	mailSearchParsers,
} from "../lib/mail-search";
import { TRPCReactProvider, useTRPC } from "../lib/trpc/client";

function MailSearchFixture() {
	const { language } = useLanguage();
	const txt = (zh: string, en: string) => (language === "zh" ? zh : en);
	const id = useId();
	const queryClient = useQueryClient();
	const trpc = useTRPC();
	const [action, setAction] = useState("Ready");
	const [viewerId, setViewerId] = useState("search-fixture-current-user");
	const [advanced, setAdvanced] = useQueryStates(mailSearchParsers);
	const [context, setContext] = useQueryStates({
		q: parseAsString.withDefault(""),
		folder: parseAsString.withDefault("all"),
		scope: parseAsStringLiteral(["mine", "shared"]).withDefault("mine"),
		mailboxAccountId: parseAsString,
	});
	const value = {
		...advanced,
		attachmentFilter: effectiveMailAttachmentFilter(
			advanced.attachmentFilter,
			advanced.hasAttachment,
		),
	};
	const input = {
		folder: context.folder === "crm-trash" ? "all" : context.folder,
		state:
			context.folder === "crm-trash" ? ("trash" as const) : ("active" as const),
		scope: context.scope,
		mailboxAccountId: context.mailboxAccountId ?? undefined,
		q: context.q.trim() || undefined,
		...mailSearchFilterInput(
			value,
			Intl.DateTimeFormat().resolvedOptions().timeZone,
		),
	};
	const list = useInfiniteQuery(
		trpc.google.threads.infiniteQueryOptions(input, {
			getNextPageParam: (last) => last.nextCursor ?? undefined,
			enabled: context.folder !== "drafts",
			retry: false,
		}),
	);
	const counts = useQuery({
		...trpc.google.mailCounts.queryOptions({
			scope: context.scope,
			mailboxAccountId: context.mailboxAccountId ?? undefined,
		}),
		retry: false,
	});
	async function control(path: string) {
		const response = await fetch(path, { method: "POST" });
		const result: unknown = await response.json();
		if (
			result &&
			typeof result === "object" &&
			"viewerId" in result &&
			typeof result.viewerId === "string"
		)
			setViewerId(result.viewerId);
		setAction(path);
		await queryClient.invalidateQueries({
			queryKey: trpc.mailOrganization.list.pathKey(),
		});
		await queryClient.invalidateQueries({
			queryKey: trpc.google.mailCounts.pathKey(),
		});
	}
	return (
		<MailOrganizationStack>
			<MailOrganizationHint>
				{txt(
					"高级搜索内存验收：真实搜索组件与邮件查询转换，仅本机合成标签。不会连接数据库或发送邮件。",
					"Advanced search memory fixture: actual search component and mail query mapping with local synthetic labels. No database or sending.",
				)}
			</MailOrganizationHint>
			<Field>
				<FieldLabel htmlFor={id}>{txt("关键词", "Keywords")}</FieldLabel>
				<Input
					id={id}
					value={context.q}
					onChange={(event) =>
						void setContext({ q: event.target.value || null })
					}
				/>
			</Field>
			<MailOrganizationActions>
				<MailSearchDialog
					mailboxes={[
						{ id: "fixture-main", email: "primary@example.test" },
						{ id: "fixture-second", email: "second@example.test" },
					]}
					viewerId={viewerId}
					value={value}
					currentFolder={{
						value: context.folder,
						label:
							context.folder === "crm-archive"
								? "CRM Archive"
								: context.folder === "crm-trash"
									? "CRM Recycle bin"
									: context.folder,
					}}
					folders={(counts.isError ? [] : (counts.data ?? [])).map(
						(folder) => ({ value: folder.path, label: folder.path }),
					)}
					onApply={(next, folder, keyword, target) => {
						if (target?.scope === "subordinates") {
							window.location.assign(
								mailSearchDestination(
									next,
									folder ?? "all",
									keyword ?? "",
									target,
								),
							);
							return;
						}
						void setAdvanced(mailSearchFilterUpdates(next));
						if (folder) void setContext({ folder });
					}}
				/>
				<Button
					variant="outline"
					onClick={() => void control("/revoke-labels")}
				>
					{txt("模拟标签读取撤权", "Revoke label access")}
				</Button>
				<Button variant="outline" onClick={() => void control("/restore")}>
					{txt("恢复标签读取", "Restore labels")}
				</Button>
				<Button
					variant="outline"
					onClick={() => void control("/switch-viewer")}
				>
					{txt("切换合成用户", "Switch synthetic user")}
				</Button>
				<Button variant="outline" onClick={() => void control("/slow-labels")}>
					{txt("慢速标签读取", "Slow label query")}
				</Button>
				<Button
					variant="outline"
					onClick={() => void control("/revoke-folders")}
				>
					{txt("模拟目录读取撤权", "Revoke folder access")}
				</Button>
			</MailOrganizationActions>
			<output id="mail-search-fixture-action">{action}</output>
			<FieldDescription>
				{txt(
					"夹具仅记录实际查询参数，邮件匹配语义由 API 隔离回归验收。",
					"The fixture records actual query parameters. API isolation tests verify mail matching semantics.",
				)}
			</FieldDescription>
			<output id="mail-search-input">{JSON.stringify(input, null, 2)}</output>
			<output id="mail-search-result">
				{list.isError
					? list.error.message
					: context.folder === "drafts"
						? txt("草稿视图，未执行邮件查询", "Drafts view, no message query")
						: list.isFetching
							? txt("查询中", "Loading")
							: txt("查询参数已接收", "Query parameters accepted")}
			</output>
		</MailOrganizationStack>
	);
}

const root = document.getElementById("root");

function SubordinateFixture() {
	const queryClient = useQueryClient();
	const trpc = useTRPC();
	return (
		<>
			<p>下属搜索隔离验收：合成数据，真实组件和查询参数。</p>
			<Button
				onClick={async () => {
					await fetch("/revoke-subordinates", { method: "POST" });
					await queryClient.invalidateQueries({
						queryKey: trpc.mailSubordinates.pathKey(),
					});
				}}
			>
				模拟下属权限撤销
			</Button>
			<Button
				onClick={async () => {
					await fetch("/restore", { method: "POST" });
					await queryClient.invalidateQueries({
						queryKey: trpc.mailSubordinates.pathKey(),
					});
				}}
			>
				恢复下属权限
			</Button>
			<SubordinateMail onNavigate={(path) => window.location.assign(path)} />
		</>
	);
}
if (!root) throw new Error("Mail search fixture root missing.");
createRoot(root).render(
	<NuqsAdapter>
		<LanguageProvider
			initialLanguage={root.dataset.language === "en" ? "en" : "zh"}
		>
			<TRPCReactProvider>
				{window.location.pathname.endsWith("/subordinates") ? (
					<SubordinateFixture />
				) : (
					<MailSearchFixture />
				)}
			</TRPCReactProvider>
		</LanguageProvider>
	</NuqsAdapter>,
);
