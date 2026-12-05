"use client";
import { mailResearchFields } from "@crm/db/mail-research";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { MailCustomerPanel as Panel } from "@crm/ui/components/mail-customer-panel";
import { MailResearchReport } from "@crm/ui/components/mail-research-report";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import {
	Sheet,
	SheetBody,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
} from "@crm/ui/components/sheet";
import {
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { Info, Pencil } from "lucide-react";
import { type ComponentProps, useState } from "react";
import { toast } from "sonner";
import { CustomerCountrySelect } from "@/components/crm/customer-country-select";
import { MailPhoneFields } from "./mail-phone-fields";

export { MailPhoneFields } from "./mail-phone-fields";

import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useAccess } from "@/lib/use-access";

const SOCIAL_PLATFORMS = [
	{ value: "linkedin", label: "LinkedIn" },
	{ value: "facebook", label: "Facebook" },
	{ value: "twitter", label: "X / Twitter" },
] as const;

type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number]["value"];
type Source = RouterOutputs["mailCustomer"]["researchSource"];
export function MailCustomerPanel({
	threadId,
	canManage,
	...props
}: ComponentProps<typeof Panel> & { threadId: string; canManage: boolean }) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const [open, setOpen] = useState(false);
	const [tab, setTab] = useState("insight");
	const access = useAccess();
	const editable = canManage && access.can("mail", "update");
	const source = useQuery({
		...trpc.mailCustomer.researchSource.queryOptions({ threadId }),
		enabled: canManage,
		refetchInterval: (query) =>
			query.state.data?.status === "running" ? 3000 : false,
	});
	const history = useInfiniteQuery({
		...trpc.mailCustomer.researchHistory.infiniteQueryOptions(
			{ threadId },
			{ getNextPageParam: (page) => page.nextCursor },
		),
		enabled: canManage && (source.data?.runCount ?? 0) > 1,
		refetchInterval: source.data?.status === "running" ? 3000 : false,
	});
	const rerun = useMutation(
		trpc.mailCustomer.saveResearch.mutationOptions({
			onMutate: () => {
				setTab("insight");
				client.setQueryData(
					trpc.mailCustomer.researchSource.queryKey({ threadId }),
					(current) =>
						current ? { ...current, status: "running", error: null } : current,
				);
			},
			onSuccess: async (result) => {
				client.setQueryData(
					trpc.mailCustomer.researchSource.queryKey({ threadId }),
					result,
				);
				await Promise.all([
					client.invalidateQueries({
						queryKey: trpc.mailCustomer.researchSource.pathKey(),
					}),
					client.invalidateQueries({
						queryKey: trpc.mailCustomer.researchHistory.pathKey(),
					}),
				]);
				if (result.status === "succeeded")
					toast.success("背调完成，已保留历史结果");
				else if (result.status === "failed")
					toast.error(result.error || "背调失败，请重试");
			},
			onError: async (failure) => {
				toast.error(failure.message);
				await client.invalidateQueries({
					queryKey: trpc.mailCustomer.researchSource.pathKey(),
				});
			},
		}),
	);
	const pending = rerun.isPending || source.data?.status === "running";
	const research = () => {
		if (!editable || pending) return;
		if (!source.data?.version) {
			setOpen(true);
			return;
		}
		rerun.mutate({
			threadId,
			fields: source.data.fields,
			version: source.data.version,
			requestId: crypto.randomUUID(),
		});
	};
	const fields = source.data?.version ? source.data.fields : undefined;
	const historical = (history.data?.pages.flatMap((page) => page.items) ?? [])
		.filter(
			(row) =>
				row.version !== source.data?.resultVersion && row.status !== "running",
		)
		.sort((a, b) => a.version - b.version);
	return (
		<>
			<Panel
				{...props}
				activeTab={tab}
				onTabChange={setTab}
				companyName={fields?.companyName ?? props.companyName}
				country={fields?.country ?? props.country}
				website={fields?.website ?? props.website}
				researchEmail={fields?.contactEmail}
				editActions={
					editable ? (
						<Button
							variant="ghost"
							size="icon-xs"
							aria-label="编辑背调来源信息"
							disabled={pending}
							onClick={() => setOpen(true)}
						>
							<Pencil />
						</Button>
					) : (
						<span />
					)
				}
				researchNeedsArchive={false}
				onResearch={editable ? research : undefined}
				insight={
					<>
						{(source.data?.runCount ?? 0) > 1 ? (
							<details data-slot="mail-research-history" open>
								<summary>背调历史（{source.data?.runCount} 次）</summary>
								{history.isPending ? <p role="status">加载历史…</p> : null}
								{history.isError ? (
									<Alert>
										<AlertDescription>
											历史加载失败
											<Button variant="link" onClick={() => history.refetch()}>
												重试
											</Button>
										</AlertDescription>
									</Alert>
								) : null}
								{history.hasNextPage ? (
									<Button
										variant="link"
										disabled={history.isFetchingNextPage}
										onClick={() => history.fetchNextPage()}
									>
										加载更早背调
									</Button>
								) : null}
								{historical.map((row) =>
									row.result ? (
										<MailResearchReport
											key={row.id}
											historical
											report={row.result.report}
											sources={row.result.sources}
											email={row.fields?.contactEmail || ""}
											generatedAt={row.completedAt || row.createdAt}
										/>
									) : (
										<section key={row.id} data-slot="mail-research-attempt">
											<time dateTime={row.createdAt}>
												{new Date(row.createdAt).toLocaleString("zh-CN")}
											</time>
											<p>背调未完成：{row.error || "未取得结果"}</p>
										</section>
									),
								)}
								<p data-slot="mail-research-history-divider">以上为历史信息</p>
							</details>
						) : null}
						{source.data?.result ? (
							<MailResearchReport
								key={source.data.resultVersion}
								report={source.data.result.report}
								sources={source.data.result.sources}
								email={
									source.data.resultFields?.contactEmail ??
									source.data.fields.contactEmail
								}
								generatedAt={source.data.generatedAt}
								onResearch={editable ? research : undefined}
								pending={pending}
							/>
						) : null}
						{pending ? (
							<section data-slot="mail-research-attempt" role="status">
								<h4>正在生成背调分析</h4>
								<p>正在检索公开资料并整理结果，完成后会保存在背调历史中。</p>
							</section>
						) : source.data?.error ? (
							<Alert>
								<AlertDescription>
									{source.data.error}
									{editable ? (
										<>
											<Button variant="link" onClick={research}>
												重新背调
											</Button>
											<Button variant="link" onClick={() => setOpen(true)}>
												编辑来源
											</Button>
										</>
									) : null}
								</AlertDescription>
							</Alert>
						) : null}
						{props.insight}
					</>
				}
			/>
			{open ? (
				source.data ? (
					<ResearchEditor
						key={`${threadId}:${source.data.version}`}
						threadId={threadId}
						source={source.data}
						onClose={() => setOpen(false)}
						onComplete={() => {
							setOpen(false);
							setTab("insight");
						}}
					/>
				) : (
					<Sheet open onOpenChange={setOpen} modal={true}>
						<SheetContent size="customer" data-mail-research>
							<SheetHeader>
								<SheetTitle>编辑背调来源信息</SheetTitle>
								<SheetDescription className="sr-only">
									读取已保存的背调来源
								</SheetDescription>
							</SheetHeader>
							<SheetBody>
								{source.isError ? (
									<>
										<p role="alert">{source.error.message}</p>
										<Button onClick={() => source.refetch()}>重试</Button>
									</>
								) : (
									<p role="status">加载中…</p>
								)}
							</SheetBody>
						</SheetContent>
					</Sheet>
				)
			) : null}
		</>
	);
}
function ResearchEditor({
	source,
	threadId,
	onClose,
	onComplete,
}: {
	source: Source;
	threadId: string;
	onClose: () => void;
	onComplete: () => void;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const [fields, setFields] = useState(source.fields);
	const [error, setError] = useState("");
	const [requestId, setRequestId] = useState(() => crypto.randomUUID());
	const change = (field: keyof Source["fields"], value: string) => {
		setFields((current) => ({ ...current, [field]: value }));
		setError("");
		setRequestId(crypto.randomUUID());
	};
	const save = useMutation(
		trpc.mailCustomer.saveResearch.mutationOptions({
			onSuccess: async (result) => {
				client.setQueryData(
					trpc.mailCustomer.researchSource.queryKey({ threadId }),
					result,
				);
				await Promise.all([
					client.invalidateQueries({
						queryKey: trpc.mailCustomer.researchSource.pathKey(),
					}),
					client.invalidateQueries({
						queryKey: trpc.mailCustomer.researchHistory.pathKey(),
					}),
				]);
				if (result.status === "succeeded") {
					toast.success("来源信息已保存，背调完成");
					onComplete();
				} else if (result.status === "failed")
					toast.error(result.error || "背调失败，来源信息已保存");
			},
			onError: (failure) => setError(failure.message),
		}),
	);
	const pending = save.isPending || source.status === "running";
	return (
		<Sheet
			open
			modal={true}
			onOpenChange={(next) => {
				if (!next && !save.isPending) onClose();
			}}
		>
			<SheetContent
				size="customer"
				surface="customer"
				data-mail-research
				onInteractOutside={(event) => event.preventDefault()}
				onEscapeKeyDown={(event) => {
					if (save.isPending) event.preventDefault();
				}}
			>
				<SheetHeader>
					<SheetTitle>编辑背调来源信息</SheetTitle>
					<SheetDescription className="sr-only">
						修改用于本次客户背景调查的来源条件
					</SheetDescription>
				</SheetHeader>
				<form
					id="mail-research-form"
					onSubmit={(event) => {
						event.preventDefault();
						const parsed = mailResearchFields.safeParse(fields);
						if (!parsed.success) {
							setError(parsed.error.issues[0]?.message || "请检查输入");
							return;
						}
						save.mutate({
							threadId,
							fields: parsed.data,
							version: source.version,
							requestId,
						});
					}}
				>
					<SheetBody>
						<Alert data-slot="mail-research-info">
							<Info />
							<AlertDescription>
								完整填写以下信息可获取更详细的背调结果，公司名称、联系人邮箱、公司官网至少填写一个。
							</AlertDescription>
						</Alert>
						<FieldGroup>
							<Field>
								<FieldLabel htmlFor="mail-research-company">
									公司名称
								</FieldLabel>
								<FieldDescription>
									请填写规范的公司名称，避免影响背调结果
								</FieldDescription>
								<Input
									id="mail-research-company"
									placeholder="请输入"
									maxLength={200}
									disabled={pending}
									value={fields.companyName}
									onChange={(event) =>
										change("companyName", event.target.value)
									}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor="mail-research-country">
									国家地区
								</FieldLabel>
								<CustomerCountrySelect
									showFlag
									id="mail-research-country"
									value={fields.country}
									onChange={(value) => change("country", value)}
									disabled={pending}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor="mail-research-phone">
									联系人电话
								</FieldLabel>
								<fieldset disabled={pending}>
									<MailPhoneFields
										id="mail-research-phone"
										phone={fields.phone}
										code={fields.phoneCode}
										onPhone={(value) => change("phone", value)}
										onCode={(value) => change("phoneCode", value)}
									/>
								</fieldset>
							</Field>
							<Field>
								<FieldLabel htmlFor="mail-research-email">
									联系人邮箱
								</FieldLabel>
								<Input
									id="mail-research-email"
									type="email"
									disabled={pending}
									value={fields.contactEmail}
									onChange={(event) =>
										change("contactEmail", event.target.value)
									}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor="mail-research-website">
									公司官网
								</FieldLabel>
								<Input
									id="mail-research-website"
									placeholder="请输入"
									maxLength={2000}
									disabled={pending}
									value={fields.website}
									onChange={(event) => change("website", event.target.value)}
								/>
							</Field>
						</FieldGroup>
						{!pending && (error || source.error) ? (
							<Alert className="mt-4">
								<AlertDescription>{error || source.error}</AlertDescription>
							</Alert>
						) : null}
						{pending ? (
							<p role="status" className="mt-4">
								正在保存并发起背调…
							</p>
						) : null}
					</SheetBody>
				</form>
				<SheetFooter>
					<Button variant="outline" disabled={save.isPending} onClick={onClose}>
						取消
					</Button>
					<Button type="submit" form="mail-research-form" disabled={pending}>
						{pending ? "背调中…" : "保存并发起背调"}
					</Button>
				</SheetFooter>
			</SheetContent>
		</Sheet>
	);
}
