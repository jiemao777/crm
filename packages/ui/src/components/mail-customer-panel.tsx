"use client";

import { Button } from "@crm/ui/components/button";
import { PersonAvatar } from "@crm/ui/components/person-avatar";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@crm/ui/components/tabs";
import { ChevronDown, ChevronUp, Pencil, Plus, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@crm/ui/components/dialog";

export function MailCustomerPanel({
	title,
	closeLabel,
	name,
	email,
	image,
	linked,
	actions,
	createActions,
	editActions,
	researchEmail,
	activeTab,
	onTabChange,
	insight,
	context,
	tabLabels,
	unlinkedLabel,
	latestLabel,
	latestDate,
	followUpLabel,
	historyLabel,
	history,
	followUp,
	onClose,
	guide,
	correspondence,
	onResearch,
	companyName,
	website,
	country,
	researchNeedsArchive,
}: {
	title: string;
	closeLabel: string;
	name: string;
	email?: string | null;
	image?: string | null;
	linked: ReactNode;
	actions?: ReactNode;
	createActions?: ReactNode;
	editActions?: ReactNode;
	researchEmail?: string;
	activeTab?: string;
	onTabChange?: (value: string) => void;
	insight?: ReactNode;
	context?: ReactNode;
	tabLabels: { insight: string; profile: string };
	unlinkedLabel: string;
	latestLabel: string;
	latestDate: string;
	followUpLabel: string;
	historyLabel: string;
	history: { id: string; name: string; date: string }[];
	followUp: ReactNode;
	onClose: () => void;
	guide?: ReactNode;
	correspondence?: ReactNode;
	onResearch?: () => void;
	companyName?: string | null;
	website?: string | null;
	country?: string | null;
	researchNeedsArchive?: boolean;
}) {
	const [internalTab, setInternalTab] = useState(insight ? "insight" : "profile");
 const tab = activeTab ?? internalTab;
 const setTab = (value: string) => { setInternalTab(value); onTabChange?.(value); };
	const [identityOpen, setIdentityOpen] = useState(true);
	const [logisticsOpen, setLogisticsOpen] = useState(false);
	const [researchOpen, setResearchOpen] = useState(false);
	return (
		<aside
			data-slot="mail-customer-panel"
			aria-label={title}
			className="flex min-h-0 flex-col overflow-hidden border-l bg-background text-xs"
		>
			<header className="sticky top-0 z-10 flex shrink-0 items-center justify-between border-b bg-background px-4 py-3">
				<h3 className="text-sm font-semibold">{title}</h3>
				<Button
					size="icon-xs"
					variant="ghost"
					aria-label={closeLabel}
					onClick={onClose}
				>
					<X />
				</Button>
			</header>
			<div
				data-slot="mail-customer-identity"
				className="flex shrink-0 flex-col gap-3 p-4"
			>
				<div className="flex items-start gap-3">
					<PersonAvatar
						name={name}
						email={email ?? undefined}
						src={image}
						size="sm"
					/>
					<div className="min-w-0 flex-1">
						<p className="break-words text-sm font-semibold">{name}</p>
						<div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground text-xs">
							{linked || (
								<span className="text-muted-foreground">{unlinkedLabel}</span>
							)}
                            {country ? <span className="text-muted-foreground">{country}</span> : null}
						</div>
					</div>
                    {createActions ?? (actions ? <Button variant="ghost" size="icon-xs" aria-label="建档与关联客户" onClick={() => setTab("profile")}><Plus /></Button> : null)}
                    {editActions ?? <Button variant="ghost" size="icon-xs" aria-label="查看客户资料" onClick={() => setTab("profile")}><Pencil /></Button>}
                </div>
                {identityOpen ? <dl data-slot="mail-sales-identity-fields">
					<div><dt>公司名称</dt><dd>{companyName || "--"}</dd></div>
					<div><dt>联系人邮箱</dt><dd>{(researchEmail ?? email) || "--"}</dd></div>
					<div><dt>公司官网</dt><dd>{website || "--"}</dd></div>
				</dl> : null}
				<Button variant="ghost" size="icon-xs" className="self-center" aria-label={identityOpen ? "收起联系人资料" : "展开联系人资料"} aria-expanded={identityOpen} onClick={() => setIdentityOpen(!identityOpen)}>{identityOpen ? <ChevronUp /> : <ChevronDown />}</Button>
			</div>
			<Tabs
				key={email}
				value={tab}
				onValueChange={setTab}
				data-slot="mail-customer-tabs"
			>
				<TabsList variant="line" scrollable>
					{insight ? (
						<TabsTrigger value="insight">{tabLabels.insight}</TabsTrigger>
					) : null}
					{tab === "profile" ? <TabsTrigger value="profile">{tabLabels.profile}</TabsTrigger> : null}
					{tab === "follow-up" ? <TabsTrigger value="follow-up">{followUpLabel}</TabsTrigger> : null}
					{tab === "guide" ? <TabsTrigger value="guide">谈单指南</TabsTrigger> : null}
					{tab === "history" ? <TabsTrigger value="history">{correspondence ? "往来邮件" : historyLabel}</TabsTrigger> : null}
				</TabsList>
				{insight ? <TabsContent value="insight">{insight}</TabsContent> : null}
				<TabsContent value="guide">{guide}</TabsContent>
				<TabsContent value="profile">
					{actions ? (
						<div
							className="flex flex-wrap gap-2"
							data-slot="mail-customer-actions"
						>
							{actions}
						</div>
					) : null}
					{context}
					<dl className="text-xs">
						<dt className="text-muted-foreground">{latestLabel}</dt>
						<dd className="mt-1 tabular-nums">{latestDate}</dd>
					</dl>
				</TabsContent>
				<TabsContent value="follow-up">
					<section>
						<h4 className="mb-3 text-sm font-semibold">{followUpLabel}</h4>
						{followUp}
					</section>
				</TabsContent>
				<TabsContent value="history">
					{correspondence ?? <section>
						<h4 className="mb-3 text-sm font-semibold">{historyLabel}</h4>
						<ol className="flex flex-col gap-4 border-l pl-3">
							{history.map((item) => (
								<li key={item.id} className="text-xs">
									<p className="text-muted-foreground tabular-nums">
										{item.date}
									</p>
									<p className="mt-1 break-words">{item.name}</p>
								</li>
							))}
						</ol>
					</section>}
				</TabsContent>
			</Tabs>
			<nav data-slot="mail-sales-shortcuts" aria-label="销售助手快捷操作">
				<button type="button" onClick={() => setTab("guide")} disabled={!guide}>谈单指南</button>
				<button type="button" onClick={() => researchNeedsArchive ? setResearchOpen(true) : onResearch?.()} disabled={!onResearch}>发起背调</button>
				<button type="button" onClick={() => setTab("profile")}>建档建议</button>
				<button type="button" onClick={() => setLogisticsOpen(true)}>物流查价</button>
				<button type="button" onClick={() => setTab("history")}>往来邮件</button>
				<button type="button" aria-label={followUpLabel} onClick={() => setTab("follow-up")}>···</button>
			</nav>
            <Dialog open={researchOpen} onOpenChange={setResearchOpen}>
                <DialogContent><DialogHeader><DialogTitle>发起背调</DialogTitle><DialogDescription>该发件人尚未关联客户。请先通过建档建议确认公司或联系人，再进入客户 Agent 发起背调。</DialogDescription></DialogHeader><Button onClick={() => { setResearchOpen(false); onResearch?.(); }}>查看建档建议</Button></DialogContent>
            </Dialog>
            <Dialog open={logisticsOpen} onOpenChange={setLogisticsOpen}>
				<DialogContent><DialogHeader><DialogTitle>物流查价</DialogTitle><DialogDescription>尚未接入物流报价服务，当前无法查询运费。请联系管理员配置服务。</DialogDescription></DialogHeader></DialogContent>
			</Dialog>
		</aside>
	);
}
