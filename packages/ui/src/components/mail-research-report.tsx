"use client";

import { useState, type ReactNode } from "react";
import { ArrowLeft, Copy } from "lucide-react";
import { Button } from "./button";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "./sheet";
import "./mail-research-report.css";

type Link = { title: string; url: string };
type Profile = {
 companyName: string; country: string; website: string; contactName: string; contactEmail: string; phone: string; position: string;
 contactSocials: Link[]; companySocials: Link[]; employees: string; annualSales: string; trade: string; imports: string; exports: string; exhibitions: string; keyContacts: string;
 contactEvidence: string; companyEvidence: string; tags: string[];
};
type Report = { summary: string; products: string; market: string; evidence: string; profile?: Profile };

function Links({ links }: { links: Link[] }) {
 const safe = links.filter(link => /^https?:\/\//i.test(link.url));
 return safe.length ? <ul>{safe.map(link => <li key={link.url}><a href={link.url} target="_blank" rel="noreferrer">{link.title || link.url}</a></li>)}</ul> : <>--</>;
}

function Rows({ rows }: { rows: [string, ReactNode][] }) {
 return <dl data-slot="research-profile">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "--"}</dd></div>)}</dl>;
}

function Evidence({ text, sources }: { text: string; sources: Link[] }) {
 const [expanded, setExpanded] = useState(false);
 return <div data-slot="research-evidence"><p>公开网页检索</p>{expanded ? <div data-slot="research-evidence-content"><p>{text || "未找到可核实的相关信息。"}</p><Links links={sources} /></div> : null}<Button variant="link" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "收起挖掘详情" : "展开挖掘详情"}</Button></div>;
}

export function MailResearchReport({ report, sources, email, generatedAt, historical = false, onResearch, pending = false }: { report: Report; sources: Link[]; email: string; generatedAt?: string | null; historical?: boolean; onResearch?: () => void; pending?: boolean }) {
 const [open, setOpen] = useState(false);
 const [copied, setCopied] = useState(false);
 const [copyError, setCopyError] = useState(false);
 const profile = report.profile;
 const website = profile?.website || "";
 const contactEmail = profile?.contactEmail || email;
 const websiteLink = website ? <Links links={[{ title: website, url: website }]} /> : "--";
 return <><section data-slot="mail-research-card" data-historical={historical || undefined} aria-label={historical ? "历史背调结果" : "客户背调结果"}>
 <h4>背调分析</h4>{profile?.tags.length ? <div data-slot="research-tags">{profile.tags.map(tag => <span key={tag}>{tag}</span>)}</div> : null}<p>{report.summary || "未找到可核实信息"}</p>
 <h5>背调概要</h5><Rows rows={[["主营产品", report.products], ["官网", websiteLink]]} />
 <Button variant="outline" onClick={() => setOpen(true)}>查看背调详情</Button>{onResearch ? <Button variant="link" disabled={pending} onClick={onResearch}>{pending ? "背调中…" : "重新背调"}</Button> : null}<footer>内容由AI生成{generatedAt ? <time dateTime={generatedAt}>{new Date(generatedAt).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })}</time> : null}</footer>
 </section><Sheet open={open} onOpenChange={setOpen} modal={false}><SheetContent size="customer" data-mail-research-report showCloseButton={false} onInteractOutside={event => event.preventDefault()}>
 <SheetHeader><Button variant="ghost" size="icon-sm" aria-label="返回销售助手" onClick={() => setOpen(false)}><ArrowLeft /></Button><SheetTitle>{historical ? "历史背调详情" : "背调详情"}</SheetTitle><SheetDescription className="sr-only">公司与联系人画像及公开来源</SheetDescription></SheetHeader>
 <SheetBody><h3>背调信息</h3>
 <section><h4>1. 校验输入项信息有效性：</h4><Rows rows={[["邮箱", email ? "已提供邮箱；未进行投递有效性验证" : "未提供邮箱"]]} /></section>
 <section><h4>2. 挖掘邮箱相关信息：</h4><Evidence text={profile?.contactEvidence || report.evidence} sources={sources} /><h5>整理联系人画像：</h5>
 <Rows rows={[["联系人姓名", profile?.contactName], ["邮箱", contactEmail ? <span>{contactEmail}<Button variant="ghost" size="icon-xs" aria-label="复制联系人邮箱" onClick={async () => { try { await navigator.clipboard.writeText(contactEmail); setCopied(true); setCopyError(false); } catch { setCopyError(true); } }}><Copy /></Button>{copied ? <small role="status">已复制</small> : null}{copyError ? <small role="alert">复制失败，请手动复制</small> : null}</span> : "--"], ["电话", profile?.phone], ["职位", profile?.position], ["社媒主页", <Links links={profile?.contactSocials || []} />]]} />
 </section><section><h4>3. 挖掘公司相关信息：</h4><Evidence text={profile?.companyEvidence || report.evidence} sources={sources} /><h5>整理公司画像：</h5>
 <Rows rows={[["公司名称", profile?.companyName], ["所在国家", profile?.country], ["官网", websiteLink], ["社媒主页", <Links links={profile?.companySocials || []} />], ["简介", report.summary], ["主营产品", report.products], ["员工人数", profile?.employees], ["年销售额", profile?.annualSales], ["交易概况", profile?.trade], ["进口信息", profile?.imports], ["出口信息", profile?.exports], ["展会数据", profile?.exhibitions], ["关键联系人", profile?.keyContacts]]} />
 </section><aside><h5>核实情况与局限</h5><p>{report.evidence || "仅依据列出的公开来源整理；未公开的信息以 -- 显示。"}</p></aside><footer>内容由AI生成</footer></SheetBody>
 </SheetContent></Sheet></>;
}
