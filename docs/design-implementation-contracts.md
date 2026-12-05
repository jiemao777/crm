# 已有实现与业务交互约束

本文件保留重整设计规范前的 `docs/design.md` 正文，供实现时核对业务、权限、国际化和交互合同。视觉方向、原站依据与本地适配的区分以 [design.md](design.md) 为准；下方涉及旧构建、待复验或当时状态的文字是历史记录，不能用作最新运行状态证明。最新本地验收见 [V5 交付](plan/ui-v5-local-closeout-2026-10-17.md)。

业务与安全约束仍须遵守；视觉约束如有冲突，优先采用主规范明确标注的本地规则。本文不是新增功能、启用能力或发布的授权。

邮件列表当前视觉合同以 [2026-10-22 验收](plan/mail-list-parity-closeout-2026-10-22.md)为准：桌面含分隔线行高 47px、列表目录 221px、主题与摘要连续横排、浅色未读蓝色 600 字重。下文早期邮件布局描述保留为历史。会话模型、权限、个人未读/星标和时区分组继续有效。

全邮箱搜索由顶部“邮件”分类进入，高级搜索采用 600px 弹窗、左标签右控件、内容区滚动及固定底部操作。“清空”只重置表单；收取类型启用阅读/回复条件并禁用发送情况。打钉使用个人 pinned 状态。邮件列表改用真实总数和页码；跨页全选须从本页全选提示显式进入，按同一权限与筛选条件取得匹配邮件，操作前重新验证访问权限。翻页、切换筛选或邮箱范围清空选择；跨页全选后取消一封退回本页其余邮件。往来邮件聚合、摘要、附件展示保存为个人偏好；关闭聚合后按单封邮件展示、选择和批量操作，附件卡片放在主题下方。待处理三个页签支持同样的跨页选择，完成及改期保留版本冲突保护。下属只读页面仍保留原有访问范围和游标加载。

## 保留正文

写信和顶部回复采用完整工作区，末尾回复保留就地编辑，草稿重开沿用完整工作区。两者共用 `mail-compose-surface`、`mail-compose.css` 和 MailEditor；其他业务入口的弹窗模式保留。工作区样式不修改全局 Field 默认方向；发件邮箱、回执分别显式采用横向 Field。草稿关闭与普通应用链接导航继续经过保存保护，预览经过输入校验和保存后使用现有邮件文档渲染、隔离 iframe 与草稿附件代理。不得因视觉对齐放开发信、队列、同步、后台 Agent，或复制缺少本地能力的原站云盘、AI 与业务入口。

邮件列表点击默认按既有阅读偏好右侧展开，保留导航、目录与分栏列表；不能因独立详情页对齐而自动全屏。分栏时客户资料默认收起，返回列表按钮始终可见，列表变窄后确保选中邮件可见。目录宽 221px、列表默认占剩余宽度的 30%，支持目录收起、分隔线拖动及键盘调整；操作栏高 48px，正文独立滚动、底部回复入口固定。上一封/下一封只遍历已加载列表，切换复用草稿保存保护；新标签以 `reading=expanded` 打开。主动展开阅读仍使用桌面客户侧栏 400px、主题 20px，保留切回分栏。邮件数组继续采用接口的最新优先顺序，历史正文只在展开后挂载；附件保持单封归属和原有下载权限。客户资料页签使用已有真实关联、跟进、历史和摘要能力。正文 iframe 的隔离、CID 解析、追踪图片过滤保持不变，高度包含根元素尺寸，避免段落外边距造成双滚动条。阅读与工作区用裁剪阻止内联回复的自动聚焦带走顶部导航。当前运行和验收见[邮件详情追加记录](plan/mail-list-parity-closeout-2026-10-22.md#邮件详情追加验收2026-10-22)。

Customer import mapping and export field selection append visible company custom fields using the existing shared controls. Prefix the fixed label with “Custom field” in the selected UI language and preserve the business field name literally. Import labels disclose required fields; preview reports typed row errors before confirmation. Export selection must reject a disappeared field rather than silently omit it. No new visual styles or layout variants are introduced.

# Design — Rules for AI Agents

An unavailable Agent shows a localized offline notice with an explicit reconnect action. Saved conversation history remains readable and unsent drafts remain editable, but sending, suggested questions and pending input responses are disabled. Failed reconnects preserve the draft; offline sessions do not automatically reconnect. This does not enable an intentionally stopped Agent or any background capability.

Public-pool lists use the shared cross-page selection confirmation. Selection survives pagination and sorting, but clears when filters or the permission identity/version changes. More than 200 selected customers disables bulk group movement while allowing deselection; cancelling cross-page selection retains the current page. Pending or obsolete selection requests must not restore selections after a scope change.

Customer Tips includes a saved company profile card for private and public-pool details. It displays existing permission-filtered customer fields only, explicitly names the local source boundary and leaves blank fields unfilled. It does not require mail access, query an external company source or turn saved website values into links. Fixed labels support zh, zh-Hant and en; business values stay literal.

Customer and mail Traditional Chinese UI uses the `zh-Hant` language and `zh-TW` display locale. Localize fixed labels before interpolating business values; never convert customer/contact names, mail subjects or bodies, template content or saved tag names. Keep mailbox time zones and calendar grouping independent of display language. Unknown server messages remain literal. The customer export dialog discloses that the existing zh/en export contract still uses Simplified Chinese column headings. Native verification exposed Chrome automatic translation overriding the selected language. The root translation opt-out and localized customer detail title are staged for re-verification; Chrome preferences remain untouched.

Quotation email prefill attaches a PDF when the existing converter is available. The actual saved quotation supplies the recipients, body and attachment; personal sender and signature settings still apply. While capability lookup or draft creation is pending the entry is disabled; lookup failures show an error. Without PDF capability the existing body-only compose flow remains. Opening or closing the compose window does not mark a quotation as sent.

- /packages/ui is the single source of truth for all UI.
- Always use shared shadcn components from /packages/ui.
- Do not override component styles with className.
- Do not introduce custom border radii, spacing, colours, shadows, or other visual deviations.
- Corners are rounded, from the scale only: text buttons are pills
  (`rounded-full`, as in OKKI; icon-only buttons use `rounded-control` (4px)),
  `rounded-xs` (2px) for checkboxes and pagination items, `rounded-sm` (4px) for
  inputs, selects, segments and rail items, `rounded-lg` (8px) for surfaces that
  contain controls — cards, popovers, dialogs, menus, table shells. Never a
  literal radius at the call site.
- `rounded-none` is still correct in one case: an element that must join its
  neighbour edge to edge. The input inside an input group, the middle cells of
  a selected date range, and the drawer handle are the existing examples.
- If a component needs a new variant or style, implement it in /packages/ui so the entire application stays consistent.

## Type and frame

Text uses the system Chinese stack in `--font-sans` (-apple-system, Segoe UI,
PingFang SC, Hiragino Sans GB, Microsoft YaHei, then Latin fallbacks), sampled
from OKKI. No web font is loaded for body text; Geist Mono remains the monospace
face. Body text is 14px (`text-sm`); page titles are 18px semibold (`text-lg
font-semibold`). Do not raise a page's base size with a literal at the call site.
Controls match OKKI's 14px regular text: buttons, inputs, textareas, selects,
tabs, dropdown and command items, and popovers use `text-sm font-normal` in
`packages/ui`; only the `xs` sizes stay at 12px. Controls are 32px high with a
22px line height and 1px `#D9D9D9` borders (`--control-border`,
`--control-line-height`). Secondary text is `#666666`. Placeholders are
`rgba(71, 80, 99, 0.52)` in the top search and `#333333` in list inputs.
Table headers use `#FAFAFA` with `#2A2A2A` text at 700, row dividers
`#EBEEF5`, and row hover `#F5F5F5` (`--table-header-bg`,
`--table-header-foreground`, `--table-divider`, `--table-row-hover`).

The frame matches OKKI's measured geometry at a 1408 × 590 viewport. The top bar
(`WorkspaceHeader`) is 56px high with a centred global search
(`GlobalSearchBar`, 480px, category plus keyword) that opens the existing quick
switcher; its right side shows only actions the CRM can perform (quick create
for permitted records, mail work count, appearance, language, account). OKKI's
TM, support and help entries have no local equivalent and are not shown as
empty buttons. The primary rail (`WorkspaceRail`) is 72px wide with 56 × 56
items, `rounded-sm`, filled icons from `rail-icons.tsx` and a semibold active
label. It carries five entries in OKKI's order: workbench, mail, customers,
deals and administration; customers, deals and administration open submenus on
hover or ArrowRight/ArrowDown. Customers lists customer list, public pool,
filing suggestions, duplicate search and customer settings. Deals lists products
and opportunities; administration lists roles and permissions (owner/admin
only), custom fields, customer settings, source settings, duplicate rules,
product settings, task settings, then a data management group holding customer
exports. The four settings entries link to `/companies/settings?tab=…` and mark
administration while that tab is active. Contacts and follow-up tasks stay
reachable from their pages, the customer record and the workbench task cards but
not from the rail. A path belongs to one rail entry only: `/companies/settings`
marks customers unless its tab is one of the four administration tabs, while
`/settings`, `/companies/export` and `/products/settings` mark administration.
`PageShell` pages run full width with a 16px gutter.

Customer, contact and inquiry lists sit in one card: the segment list and the
dimension rows on the left, separated by a border from the table area on the
right, on a borderless white card. Dimension rows expand to their options;
choosing the selected option again clears it. Tables inside the card use the
DataTable `plain` surface. In OKKI blue, customer table cells use
`--customer-table-foreground` (`#1E2126`); other palettes and dark mode use the
foreground. The customer list name column shows the name only, as OKKI does;
logos stay on the record. Pagination numbers use the foreground colour, with
the current page on the selection surface.

Customer records open as a full page from the customer list (the record sheet
remains for quick switcher and cross-record links). The page follows OKKI's card
layout: a `客户详情` title row with the primary 写邮件 pill, 跟进人 and 移入公海,
and a ⋮ popover for the remaining actions; a 424px left column of white cards
(profile card with follow heart, a meta row of customer number, flag and
country, local time with UTC offset and domain, a tags row of `tag` badges
with an add button, then stage, groups, rating and owner; summary; contacts
with an icon-only write-mail button; AI insight) and a right column with the
planned-schedules card above the tabs card, as on OKKI; the stats row opens the
overview tab. Card actions sit in
the card title row as `link` buttons (`CustomerSummary` and `RecordInsight`
`action`), never as full-width pills. Cards inside the page columns carry no
inner border. Line tabs mark the active tab with primary text and underline.
Summary fields are label/value rows and empty values are omitted. Timeline
types use the round `TimelineMarker` (accent fill, primary icon).

## Colour

The default is OKKI blue, sampled from the logged-in OKKI interface: primary
actions `#0A6AFF`, primary rail `#0C163D`, active rail `#004FD9`, rail text
`#B4B8CC`, canvas `#EFF0F3`, secondary navigation `#F6F8F9`, white surfaces,
and borders `#DFE1E5`. Users can also choose green, blue, violet, orange, rose,
or graphite from the header appearance menu. Theme palettes live in
`packages/ui/src/styles/globals.css`, and theme identifiers live in
`packages/ui/src/lib/color-theme.ts`. The choice applies to the entire app,
is saved locally in the browser, and is independent of light, dark, or system
mode. Primary actions, sidebar accents, focus rings, and the first chart series
use the selected palette. Status and destructive colours retain their meaning.

OKKI blue uses cool greys to distinguish the canvas from cards and the header.
Its dark mode is a local adaptation with navy surfaces and lighter text, not
a colour sample from OKKI. Other palettes retain their neutral surfaces.
Existing saved palette choices are preserved; new browsers default to OKKI blue.

**Action fills**: `primary` for the action you want, `destructive`
for the one you cannot undo. Everything else — secondary, outline, ghost — is a
white chip in light and a dark chip in dark. That is what keeps a rep's eye
landing on *go* or *stop* and skimming past the rest.

`--primary` and `--destructive` hold the **same value in both themes**. A brand
colour that changes per theme is not one colour, it is two, and both then need
maintaining. The single exception is `--ring`, which lightens in dark: a fill
carries the brand, but a ring only has to be seen, and `#006B4F` is too close to
the dark background to register. The primary rail has separate shared `rail`
tokens so its dark background never turns secondary navigation dark.

## List workspaces and assistant entry

Task and product lists use the shared `ListWorkspace`, `ListToolbar`, `ListSearch`, `ListFilter`, `ListFooter` and `ListEmpty` primitives. Search is bounded on desktop and wraps on narrow screens; pagination shares one footer row. `SimpleTable` has an opt-in `list` variant with 14px text and a 40px header. Embedded tables retain their existing density. `FieldGroup` remains vertical for editing forms; never change its default to repair a list toolbar. Product type choices use the shared wrapping ToggleGroup.

Workbench queue cards are merged into one tabbed card on Card's `workbench` surface: mail replies, customer follow-ups, tasks and schedules each keep their own tab and count, and all zero counts collapse to a single empty state. Notification preferences remain available from the schedule tab's popover rather than occupying its main empty state. No new metrics or background work are implied by these layouts.

The global assistant entry lives in the top bar, not over pagination. Its panel is mounted through the shared `AssistantPortal` outside the header's view-transition stacking context. It stays within narrow viewports, preserves drafts when hidden, and retains explicit offline reconnect semantics. Verify pointer expansion as well as keyboard activation; viewport bounds alone do not detect a covered panel header. The header uses the saved workspace name as a text wordmark (compact CRM label on narrow screens), without inventing or copying a brand asset.

## Customer workspace

The labeled primary rail and customer workspace primitives live in
`packages/ui/src/components/customer-workspace.tsx`. Company and contact lists
share a collapsible facet sidebar, module links, and the DataTable `compact`
density. Sidebar selections use the same URL filters as the table toolbar;
counts come from the existing permission-scoped list response.

Company and contact records use the Sheet `workspace` size. Desktop records
keep a summary beside the existing detail tabs and open on activity by default.
On smaller screens, the summary is an expandable region above the detail tabs.
Explicit record tab links continue to work. Inquiry records use the same workspace
drawer and summary layout. Detail tabs scroll horizontally on narrow screens.
Primary rail selections use a blue fill and white text in OKKI blue; other
palettes use their chosen accent. Secondary navigation uses a soft selected
surface and readable foreground in both display modes.

## Mail and workbench

Mail interaction surfaces derive from the selected theme tokens in
`packages/ui/src/components/mail-workspace.css`. Mail must not override the
global primary, ring, or accent palette. Desktop list-mode thread lists align sender, subject, preview and time in a compact row. Split reading mode and narrow screens retain stacked sender, subject and preview lines. Thread semantics, permissions, unread state and grouping do not change with density. Escaped line breaks are normalized only in the displayed snippet, never in saved mail. Unread subjects use a readable foreground and the theme accent marks unread and selected rows. Thread lists are
grouped under today, yesterday, this month and then calendar months, each
heading showing its conversation count. Mail times, groups and search dates use
the reader's personal mail time zone from Settings → Mail (default
`Asia/Shanghai`, UTC+8, as on the original site), not the browser time zone. Mail state actions appear only with the
permission the API checks: read toggles, bulk stars and archive need
`mail.update`; CRM trash, restore and undo need `mail.delete`.

The workbench puts personal mail queues and overdue tasks before sales charts.
Mail counts come from `mailWork.summary` and retain their personal scope when
the sales scope changes. `queue=reply`, `queue=due`, and `queue=all` open the
existing mail processing dialog; closing it clears the parameter. Loading and
failed requests must not display invented zero counts. Shared workbench layout
primitives live in `packages/ui/src/components/dashboard.tsx` (`WorkbenchColumns`)
and the workbench card variant in `packages/ui/src/components/card.tsx`; compact
task panels use the shared CardPanel `compact` size.

Customer local time uses the saved time zone; when none is saved and the
country has a single time zone, it is estimated from the country and labeled as
estimated. Countries with several time zones show no estimate.

Company lists show visible open inquiry stages and actual last contact time.
Contact time comes from readable email message timestamps or recorded calls,
emails, and meetings; unrelated activity creation and future meetings do not
count as contact. Record and mail summaries reuse saved Agent conversation
replies and available contact briefs, with an explicit action to open the
record's assistant.

The workbench separates overdue tasks from today's remaining tasks in the
reader's browser time zone. Task counts include all matches while the lists
show the first ten. Priority customers are visible customers associated with
the reader's tasks or open inquiries, ordered by task deadline before expected
order date. Expected order dates retain their business calendar date.

Settings use grouped secondary navigation, a collapsible mobile navigation,
and section links. Clickable shared table rows support Enter and Space without
intercepting events from nested controls. Inline edits and Agent input preserve
Chinese composition input before treating Enter as submission.


## Known server messages and meeting times

Known draft-service conflict and lock messages are mapped by exact text to zh, zh-Hant and en labels in `apps/app/lib/mail-draft-errors.ts`; any other server message stays literal. When public-pool contact display is off, both customer Tips cards state that reason instead of the generic refresh error, because refreshing cannot change it. Timeline meetings use the reader's locale; all-day events render their stored UTC calendar date, so a reader west of UTC sees the same day, and a multi-day all-day event ends on its last day rather than Google's exclusive end date. Timeline day groups place an all-day event under that same calendar date. Customer summary schedules and AI summary labels support zh, zh-Hant and en. Settings → Access and the access hierarchy are listed only for owners and admins; a member who opens the access page directly sees a localized owners-and-admins notice without retrying the forbidden read.

## Independent contacts after access changes

The contacts list and contact detail stop displaying cached record data when the read fails or refreshed access no longer permits reading. Search state is retained. Retry refreshes both access and record queries. Successful deletion closes the selected record and invalidates lists; an old selected-record URL displays a missing-record error. These behaviors have isolated component-browser and SQL evidence and are deployed in the preview since `.next-claude-contacts-fix-20261014`; they have not been browser-verified on the preview itself.

## Mail recipient address books and customer filters (2026-10-23)

The recipient drawer keeps separate customer, lead, colleague, personal address book and company address book sources. Changing sources and applying or resetting filters preserves selected addresses; Save applies the selection to the active recipient field and Cancel leaves it unchanged. The desktop drawer uses three filter columns and separate results and selected-address panes; narrow screens stack the panes and scroll source tabs. Recent correspondents remain available as a local additional source.

Personal address book records belong to their creator. Workspace members can select company entries; only workspace administrators maintain them. These entries are independent of CRM customer contacts. Search and group filters apply explicitly. Address edits use optimistic versions and removals are soft deletions.

Advanced filters use local customer stages, tags, groups, country, rating, followers, activity, schedules, creation source, purchase fields, products and visible custom fields. Date ranges currently use UTC calendar boundaries. Customer and lead tabs follow the local customerType classification.

The source site's 来源详情 control is a searchable account/store multi-select, including inactive stores. It is independent of 客户来源 and 创建方式. Local options come from CustomerSourceDetail, identified by provider and externalId; Company.sourceDetailId associates a customer with its source account. Selected account IDs match any selected account, and combine with other filters using AND. Inactive accounts remain selectable. No source account is invented when the local integration/import has supplied none; this change does not connect an Alibaba account or import another workspace's account list.

The original recipient picker returned 37 contacts without the duplicate filter, 1 for 是 and 36 for 否. The flagged customer's current global email search returned only itself. The new-customer policy page explicitly says its rules apply to customers created after enabling the feature. These observations do not establish the source's internal historical flagging algorithm. Company.sourceDuplicateFlag therefore supports authoritative imported true/false states; null falls back to the local configured duplicate policy rather than pretending to reproduce undisclosed historical decisions. Existing imports do not automatically populate this new optional metadata.

The local fallback shares customerDuplicatePolicy normalization and enabled fields, including full-email/suffix mode. It compares distinct active customers within readable company/contact scope, respects configured pool-group boundaries, ignores empty values and recycled records, and does not classify contacts in the same company as duplicate companies. Lead candidates compare against filed customers using the lead policy. Recipient results remain private-pool contacts and ordinary filters do not narrow the comparison universe. Yes and No are complementary. Changes to matching settings affect the fallback; imported flags remain authoritative until their owning integration refreshes them.

## Mail pin, member distribution and pending shortcuts (2026-10-23)

The detail pin is a per-reader, per-message flag independent of stars, read state and trash. A blue pin also appears beside the latest message in the conversation list. Unpinning works from either location. The source observation did not show list reordering after pinning, so chronology is preserved.

Distribution uses a searchable department hierarchy with independent expand controls, member checkboxes, group selection, mixed states and persistent selection across searches. Only enabled workspace members with an enabled mailbox appear. Cancel discards the pending selection. Confirm distributes the current message and its attachments into selected members' local inboxes, with unread personal state and idempotent receipts; no sibling message or whole-mailbox grant is created. Already delivered recipients are labeled and disabled. The source site's transport behavior was not verified by sending to real colleagues; local inbox delivery is explicitly identified in the dialog.

Pending shortcuts are today at 16:00, tomorrow at 08:00, Friday at 08:00, Saturday at 08:00 and next Monday at 08:00 in the reader's mail time zone. Elapsed choices are disabled. Custom date and time fields submit their actual form values, reject past/nonexistent times, survive refresh and can be cleared. The popover aligns its right edge to the clock control; the detail header displays an orange time indicator. Existing thread-level MailWork ownership, optimistic version checks and follow-up dates remain in force.

The pending mailbox is inline in the mail workspace, with Needs processing, Not yet due and Completed tabs. The effective deadline is snoozedUntil, falling back to followUpAt; unfinished work with no deadline is due immediately. Only the future tab displays its unfiltered count. Customer-only filtering requires a linked company and does not change tab counts. Completed rows group by the original mail date and display completion time; unfinished rows display reminder time without date groups. The list refreshes every 15 seconds to move elapsed reminders into Needs processing.

Search, customer filtering, tab and page use URL state. Each page contains up to 50 readable active conversations owned by the current processing user. Selection is limited to the current page and resets on filter or tab changes. Bulk completion and scheduling are atomic, use expected versions and clear selection on success. Row controls preserve pinning and scheduling, while opening mail retains the existing detail drawer and its previous/next navigation. Returning from the drawer retains list filters. The older reply and follow-up queue shortcuts remain available.
