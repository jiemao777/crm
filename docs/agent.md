> 已验收版本现已发布 Ubuntu 两套，运行与回滚见 [最新发布交接](plan/ubuntu-dual-verified-release-2026-10-15.md)。ingcho 四项 true，pangoo / Windows 四项 false，ingcho 仅补齐后台客户导出目录，其余配置与四项开关保持，原站数据未导入。下方各历史发布记录按当时阶段读取。

# Agent — Rules for working on `apps/agent`

2026-12-02 起 `apps/agent` 与 `apps/app` 使用 eve 1.6.1（会话事件格式 v27）。会话前言在动态指令中用 `ctx.memo` 生成，聚焦记录和调研预算由 `hooks/session-preamble.ts` 在每次模型调用前补齐，进程重启后仍保留客户上下文。后台任务只在 `turn.settled` 为 `completed` 时完成，轮次或会话失败记为 FAILED。审计存档以 `${sessionId}:${line}:${index}` 为行 ID、`{ v: 27, data, scope }` 为内容；会话 API 按位置排序并补回 `meta.endOfLine`，0.29.4 旧存档由前端用 `convertLegacyEvents` 转换后只读显示。沙箱需要 Docker 才能使用 `deny-all`，Docker 不可用时附件和文件工具不可用。`scripts/patch-eve-local-recovery.mjs` 只作用于 0.29.4。

M4 的邮件附件沿用 Excel 和 Word 解析器。用户从邮件侧栏查价、改价并创建回复草稿时，API 根据已保存的报价版本生成正文表和附件；这些操作在工作区 AI 关闭时也可使用。邮件正文提取与人工请求的列映射建议继续使用下方频道。

报价提取频道 `POST /internal/crm/extract-quotation` 复用 `aiPost` 的桥接密钥鉴权和工作区 AI 开关。`email_body` 从邮件原文提取逐行引文及报价字段，`table_mapping` 从表格前 20 行提出列映射建议。每次提取调用一次结构化模型，无 CRM 写工具。API 校验结果并向用户区分密钥缺失、401、412 和上游不可用。

> 2026-10-15 新范围：保留 ingcho，并已在 Ubuntu 建立独立 Pangoo 环境，两边由现有管理员分别管理。原站数据只导入 pangoo；当前尚未收到导出文件，未执行原站数据导入。ingcho 四项开启；pangoo 在导入阶段四项关闭；Windows 开发环境四项继续关闭。不使用 Git、不访问原站。 当前入口、隔离/验收及待导入范围见 [Pangoo 交接](plan/pangoo-isolated-environment-2026-10-15.md)。先前“Ubuntu 四项开启”指 ingcho，不含新建 Pangoo；先前收尾 0 项不含本次新增待提供文件的数据迁移。

> 2026-10-15 正式环境复查通过：立即发送和定时队列邮件各一封，SMTP 接受、真实 INBOX 收件、默认定时自动同步回 CRM 均已核实，每封只提交一次；后台 73 条实际任务 outcome=ran，过期租约 0；连续 270 秒健康 402/0，进程未重启。本机四项继续关闭，无根配置或产品代码变更。 详见[真实收发复查记录](plan/ubuntu-daily-live-check-2026-10-15.md)；下方首次启用时“未实投测试邮件”等记录保留为历史。

> 最新日常状态：2026-10-15 用户明确授权 Ubuntu 正式日常运行：发信、发送队列、邮件自动同步、后台 Agent 四项已开启。此前关于 Ubuntu 四项关闭的限制已被本次授权替代；Windows 开发环境仍全部关闭。不使用 Git、不访问原站；Google、阿里、公网追踪及此前暂缓的外部补验继续暂缓。 Ubuntu 四服务 active/enabled，API/App/Agent 实际进程四个环境开关均为 true；修复后 65 秒健康 369 次、0 失败，三个应用 NRestarts=0，局域网 HTTPS 登录、会话和 SSO 选项检查均 200 且证书校验通过。Windows 根配置哈希不变，健康 232/0，四项有效开关仍为 false。 具体启动修复、备份及回退见 [正式启用记录](plan/ubuntu-daily-activation-2026-10-15.md)。自动收信的下一轮定时重试已完成，Zoho 返回 IDLE，最后同步 2026-10-15T08:09:04.108 UTC，错误与重试标记清空；API 修复后持续 NRestarts=0。以下旧关闭状态均为历史记录。

The research agent works out who the people in the CRM are. It is an
[eve](https://eve.dev/docs) app, it is **its own deployment**, and it owns every
piece of intelligence in this repo.

Read this with [`api.md`](./api.md) — whose first rule is that none of this may
move into the API — and
[`plan/contact-intelligence-agent.md`](./plan/contact-intelligence-agent.md),
which is why it is shaped this way.

## The framework is the source of truth

The complete eve documentation ships inside the package, matching the installed
version exactly:

```
apps/agent/node_modules/eve/docs/README.md
```

Read the relevant guide there before writing eve code and then check your eve skill knowledge-base shipped in .agents/skills/eve. Guessing at this API is expensive in a specific way: it typechecks, builds, and then behaves differently
from what you assumed — see the note on principal mapping under [the
bridge](#the-bridge).

## The model provider is a setting, not a deploy

Settings → General manages named provider configurations for OpenAI, Anthropic,
Google Gemini, xAI, DeepSeek, OpenRouter, Vercel AI Gateway, ZAI, OpenCode,
Qwen, Moonshot, MiniMax, and custom endpoints using OpenAI Chat Completions,
OpenAI Responses, Anthropic Messages, or Google Generative AI.

`packages/db/src/agent-provider.ts` is the provider registry and persisted
interface. `apps/agent/agent/lib/model-provider.ts` is the deep runtime module:
callers hand it one normalized configuration and receive an AI SDK
`LanguageModel`; provider SDKs, base URLs, credential rules and protocol choice
stay behind that seam.

- **The configuration is a row.** `AgentModelProvider` stores the provider kind,
  protocol, base URL, native model id and context window.
  `AppSetting.agentProviderId` selects one. The legacy `agentModelId` and
  `ZAI_*`/Gateway environment paths remain only as a compiled fallback while an
  install migrates.
- **Credentials are encrypted and never read back.** The API encrypts a key with
  `CREDENTIALS_ENCRYPTION_KEY`, returns only its final four characters, and
  restricts every write and connection test to owners and admins. The Agent
  shares the encryption key because it alone turns the row into a provider
  adapter. Neither process logs the credential.
- **The API never calls the model.** `POST /internal/crm/verify-model-provider`
  accepts a transient candidate over the authenticated Agent bridge and runs a
  tiny required-tool-call generation in the Agent. The API only validates, authorizes,
  encrypts and persists.
- **Direct models resolve at `step.started`.** Eve requires live
  `LanguageModel` objects to be returned from that scope; gateway model ids may
  still resolve at `session.started`. `modelContextWindowTokens` travels with
  every direct selection because Eve never inherits the selected model's window
  from the compiled fallback.
- **Failures degrade to the compiled fallback.** A missing row, an unreadable
  credential, an invalid adapter or a database failure is logged without the
  secret and leaves the old fallback in force. Provider quota and availability
  errors remain ordinary model-call failures rather than moving intelligence
  into Nest.
- **Custom does not mean executable configuration.** The web form accepts a
  protocol, HTTP(S) base URL, model id, context window and optional key. It does
  not accept Pi-style `!command` resolution or arbitrary executable auth hooks;
  those are suitable for a local CLI and would be remote command execution in a
  web application. Provider credentials are API keys in this release; Pi-style
  ChatGPT, Claude and other subscription OAuth flows are deliberately out of
  scope.

## Pictures are copied, never linked

A logo and a profile photograph both arrive as somebody else's URL, and neither
may be stored as one. LinkedIn signs its CDN URLs with an expiry roughly three
weeks out; a brand's own CDN is fine until it is a rate limit on a page drawing
forty logos. Either way the failure is the same and it is the worst shape a
failure can take here — a picture that works today and is a broken image next
month, with nothing to connect the two.

So `mirror()` copies the bytes into Vercel Blob and the record points at our
copy.

**It lives in [`@crm/db/blob`](../packages/db/src/blob.ts), not in the agent.**
It started here, on the reasoning that whoever writes the URL onto the record
should own fetching the bytes — which is still right, and is exactly why it had
to move once more than one thing wrote one. There are four writers now, in three
processes:

| Writer | What it copies |
| --- | --- |
| `lib/brand-images.ts` (agent) | The four artwork columns on a company |
| `lib/portrait.ts` (agent) | A contact's photograph |
| `FaviconService` (API) | The icon a domain's own site serves |
| `ImageMirrorService` (API) | Anything on an existing row still pointing off-site, including a signed-in user's Google avatar |

`packages/db/prisma/seed.ts` is the fifth, and it matters more than it sounds:
demo rows outlive their sources, and a clone seeded today is still open in six
months.

- **The key carries a hash of the bytes.** That is what makes re-running both
  idempotent and correct: unchanged artwork lands on the same URL and the record
  does not move, while a brand that redesigns its mark gets a *new* URL rather
  than the same one behind a month of CDN cache.
- **One list of the columns that hold a picture**, `COMPANY_IMAGE_FIELDS` in
  [`@crm/db/images`](../packages/db/src/images.ts). Four things read it and a
  column missing from one of them is a picture that is never brought in-house,
  with nothing anywhere to say so.
- **It fetches through `@crm/db/safe-fetch`**, which is the favicon resolver's
  own guard, exported rather than copied. The URL came from a vendor's answer
  about a domain a rep typed, so a logo link pointing at `169.254.169.254` is a
  request forgery from inside our network. One copy of that rule, several
  callers.
- **No `BLOB_READ_WRITE_TOKEN` means no photographs**, and everything else keeps
  the origin's URL. The distinction is deliberate: a face comes from a signed
  CDN link that expires, so storing one would promise a picture that breaks in
  three weeks, while a logo or a favicon merely stays somebody else's to serve.
  It is an optional capability like every other, and it is in
  `lib/capabilities.ts` so the agent is told before it plans.
- **A mirrored URL is what lets the browser optimize it.** `isOptimizable` in
  `@crm/db/images` is the whole of that decision and both halves are load
  bearing: `next.config.ts` allow-lists our Blob host and nothing else, because
  a wildcard would make the deployment an open image proxy — and a mirrored
  *SVG* is still refused, because Blob's separate origin is the only reason we
  store SVG at all, and `/_next/image` would re-serve those bytes from ours.
  Everything that fails the check renders as the plain `<img>` it always was.
- **Faces are not optimized, and that is not an oversight.** `EntityLogo` uses
  `<Image>`; `AvatarImage` deliberately does not. Radix establishes an avatar's
  load state by probing the URL with its own `new window.Image()`, so an
  optimized child would request a second, different URL — two fetches per face
  on a table drawing forty. There is nothing to win for the second one either:
  every photograph we store arrives pre-thumbnailed by its source
  (`shrink_100_100`, `=s96-c`), while brand artwork arrives at whatever size the
  brand publishes.
- **A photograph is only ever taken from a source already tied to this person.**
  `lib/portrait.ts` holds the write and `lib/portrait-sources.ts` holds the
  chain, in order of certainty: their LinkedIn profile, their GitHub account,
  their employer's own team page. Every one is keyed on an identifier already on
  the record, so each asks *what does this account look like* rather than *who
  is this name*.
- **There is no image search by name, and there must never be.** It is the
  obvious fourth step and the one that breaks everything else. A search for
  "Paula Marchetti" returned Brightwater's CEO, an HR lead at Reply and a data
  engineer in Seattle, all confidently — and those were names, which a rep can
  read and smell. Nobody audits a face. Guess where to look, never what you will
  find: a team page is a guess about a URL, and the name printed beside the
  photograph is the answer.
- **`get_linkedin_profile` stores the picture itself** the moment it computes
  `isSamePerson`, in code, rather than asking the model to remember a follow-up
  call.

### Two lanes: what a rep sees, and what a rep asks for

`schedules/dispatch.ts` drains the queue in **two independent lanes**, and which
lane a row lands in is decided by one list — `DIRECT_KINDS` in
[`@crm/db/agent-tasks`](../packages/db/src/agent-tasks.ts).

| | Kinds | How it runs | Per tick |
| --- | --- | --- | --- |
| **Visible** | `brand`, `portrait` | Directly, no `receive`, no model | 60, six at a time |
| **Research** | everything else | One eve session per row | 12 |

**Neither kind in the visible lane has anything in it to decide.** A portrait is
three reads keyed on identifiers already on the record and a byte copy. A brand
is a domain in, the active research adapter out, map, mirror, write —
`lib/brand.ts`, and there is not one judgement in the whole path. Context
returns rich structured brand data; Tavily deterministically supplies the
homepage title, description and favicon from ranked results. Routing either
through a session buys a context window in order to make no decisions with it.

Routed through a session it also did not work, twice, the same way. Seven queued
faces sat behind sixty LLM sessions at five a minute and had not landed twenty
five minutes later. Then `company-profile` — which is how a logo used to get
fetched — sat at the *bottom* of one shared queue at priority 10, behind every
contact task, so `stripe.com` showed as `stripe.com` in a grey square while the
agent wrote paragraphs about people who worked there.

Lanes are why that cannot recur. A logo does not queue behind research, because
it is not in that queue. `test/lanes.integration.spec.ts` pins it: thirty
`identify` rows do not delay one `brand` row.

The schedule still decides nothing, which is the rule it has to keep. The row
says what the work is; the lane only says whether it needs a conversation.

### Priority is what a rep sees first

One table, in `@crm/db/agent-tasks` because the API writes these and the agent
reads them, and two copies of an ordering is two orderings.

| | | |
| --- | --- | --- |
| `brand` | 900 | the logo and the real name, on every row of the list |
| `portrait` | 800 | the face |
| `workspace` | 500 | who *we* are — every later session opens with it |
| `requested` | 300 | a rep pressed Research |
| `mail-intake` | 250 | an unlinked email needs classification and filing |
| `meeting` | 200 | a meeting is coming |
| `identify` | 100 | a new contact |
| `sweep` | 50 | the sign-in backfill |
| `companyProfile` | 40 | the written brief |
| `recheck` | 0 | come back in ninety days |

The top two are the highest on purpose: they are what a rep reads *before*
deciding whether to open anything, they cost one vendor call each, and they
finish in seconds. Everything below is worth a wait; a grey square with initials
in it is not.

`claimDue` sorts what it claims. Postgres does **not** order an `UPDATE …
RETURNING` by the `ORDER BY` of its own sub-select — it returns rows in whatever
order it touched them — so the priority that chose the batch would otherwise be
thrown away at the point the batch is handed to a concurrency-limited pool.

### Starting now instead of on the minute

`POST /internal/crm/dispatch` on the crm channel drains **both lanes** on demand,
and `AgentTriggerService.poke()` calls it after writing *any* `AgentTask` row.
Add a company and its logo appears; add a contact and the research starts. You do
not wait out the cron.

The poke is **fire-and-forget and never awaited**: the `AgentTask` row is still
the message, exactly as [`api.md`](./api.md) requires, and the cron still claims
anything the poke missed. An agent that is down, redeploying or unreachable costs
sixty seconds, not the work.

It used to run the visible lane only, on the reasoning that a lane needing no
`receive` and no session auth keeps eve's principal plumbing out of the route.
That was true and it cost more than it saved, because it made the two lanes
behave differently in the one environment where the cron does not exist. Under
`eve dev` the visible lane ran on every poke and the research lane ran *never* —
so a fresh clone showed every logo resolving within seconds while twenty
`identify` rows sat at `attempts = 0` and `AgentEvent` stayed empty. Nothing
errored. A dead lane is very hard to tell from a slow one when the lane beside it
is visibly working.

So the route starts sessions too. It calls the channel's own `send` rather than
`receive`, since it is already *on* the crm channel — `receive` is for handing
work to a different one. The principal comes from `APP_AUTH` in
[`lib/app-auth.ts`](../apps/agent/agent/lib/app-auth.ts), which is the one copy of
eve's app principal in this repo: `lib/approval.ts` already hard-coded those three
strings to decide whether a turn may write unattended, and eve does not export
`SCHEDULE_APP_AUTH` publicly. `taskAuth()` builds the attributes both callers
need, so the schedule and the route cannot drift on what a session is told about
its task. The schedule still passes eve's own `appAuth` where it has it.

**Both callers go through `drainAll`, and it collapses.** The cron ran alone once
a minute, so overlap was never a question it had to answer; the poke fires per
enqueued row, and a sync creating forty contacts calls it forty times in a few
seconds. `claimDue` hands each caller a *disjoint* batch, so without a guard that
is forty research sessions at once instead of the twelve a minute the cron
allows — a cost and rate-limit spike triggered by nothing more than a busy inbox.
`collapsing()` in [`lib/pool.ts`](../apps/agent/agent/lib/pool.ts) keeps one drain
in flight and folds everything that arrives during it into a single trailing run,
so work queued mid-drain is still picked up immediately rather than waiting out
the next tick. It is per-process: cross-process overlap stays the job of leases
and `FOR UPDATE SKIP LOCKED`, which already handle it.

`AGENT_BRIDGE_SECRET` authorises it, and **unset means the route refuses rather
than opens**, the same rule the rep bridge follows.

### Checking a provider belongs to the Agent

`POST /internal/crm/verify-research-provider` is the crm channel's second
internal route. It takes a transient provider kind and optional candidate key,
then answers `valid`, `invalid` or `unknown` — no session, model or task row.

- **Tavily keyless is already valid configuration.** It is an official API mode
  and stores no secret. A keyed Tavily configuration authenticates through the
  free `/usage` endpoint, so checking it spends no search credits.
- **Context keeps its non-billing probe.** A free-provider address is refused
  with a documented `422` before brand resolution, so
  `key-check@gmail.com` proves authentication without spending ten credits.
- **Only `401` rejects a key.** A quota, plan, rate-limit or vendor failure says
  nothing reliable about the credential. Those are `unknown`, and an unknown
  answer is saved so onboarding does not depend on the Agent being online.
- **The candidate is never persisted by the bridge.** The API encrypts it only
  after the Agent returns.

The API's half is `ResearchProviderVerificationService`; see
[the environment rules](./environment.md#the-research-provider-is-saved-not-deployed).

### Parsing lead text

`POST /internal/crm/extract-lead` handles the company form's pasted text and the
Mail Center's explicit **Create customer** action. The API sends either the
pasted text or the selected thread transcript with `AGENT_BRIDGE_SECRET`; the
route performs one `generateText` call with a structured output schema and
returns no session id or conversational history. It has no CRM tools, sandbox,
connections or write capability.

The API validates the response at the bridge boundary. `MailLeadIntakeService`
files a valid result only after the rep pressed **Create customer**. An absent,
invalid or unavailable Agent leaves the thread unchanged. The company form can
still use `apps/app/lib/parse-lead.ts` to fill a form that the rep must review;
that browser fallback never writes a record.

### Filing incoming mail

`MailIngestionService` stores every normalized Gmail and Zoho message before it
asks what the message means. An unlinked thread creates a durable `mail-intake`
`AgentTask` with the thread id, mailbox owner and the mailbox's customer-creation
setting. No email classifier or lead parser runs in Nest.

The task preamble includes up to twenty messages from the thread. The agent
checks exact email addresses and domains with `search_crm`, then calls
`file_mail_thread` once. That tool writes the category and any proven existing
record ids. It leaves uncertain threads unlinked. Customer creation is accepted
only when the mailbox owner enabled it and the task was dispatched for that
same thread; the approval policy denies every other unattended creation.

If the Agent deployment or bridge is absent, ingestion still stores the thread.
The task remains available for a later dispatcher run and Mail Center can still
show, search and manually file the messages.

### Catching up what was missed

Enrichment is queued when a record is created, so anything created before a
capability existed never gets it. Two routes, and picking the wrong one is
expensive:

| | Covers | Cost |
| --- | --- | --- |
| Automatic sweep, on sign-in | Records never successfully looked up | Ten credits per company |
| `ImageMirrorService`, in the same sweep | Rows whose picture is still served from somebody else's origin | Nothing |
| `bun run --filter=agent backfill:images` | Records already enriched, missing only the *pictures* | Nothing |

The middle row is the one that keeps "every picture is ours" true rather than
true-since-Tuesday. Every writer copies as it writes, but that says nothing
about rows written before it did, or rows whose copy failed at the time because
the origin was down. Left alone those never resolve, and nothing looks broken —
the pictures render perfectly, off someone else's server, forever. It is capped
at twenty five rows per table per sweep, so a backlog drains over several
sign-ins instead of in one burst that looks like a scrape.

**A photo sweep queues anyone with a LinkedIn URL, a GitHub URL, or an employer
with a website — the three doors the chain knows. The third reads the company's
team page and costs Context.dev credits, which is why a **finished `portrait`
task stands that contact down for thirty days**. Most people are not on their
employer's team page and never will be; without the stand-down every sweep would
pay to re-read the same sites and find the same nothing, forever. The task's
`outcome` carries what was actually tried, so a month of paid lookups leaves
something readable behind.

The sweep has no button, deliberately.** It had one on each list page, and a
control whose correct usage is "press it whenever you notice blanks" is a chore
dressed as a feature — a rep has no way of knowing which records predate the
favicon resolver, and no business fixing that by hand.

The trigger is **signing in**, which is the one moment nothing else in the app
can see. `packages/auth` owns it, through a Better Auth
`databaseHooks.session.create.after`; `BackfillService.onModuleInit` subscribes
via `onSignedIn`. The registry exists because the arrow cannot point the other
way — `@crm/auth` is a dependency of the API, so it must not import a Nest
provider — and it means the Next.js app, which imports the package only to read
sessions, runs none of this.

`BackfillService` has no router at all as a result. Nothing calls it; it is
subscribed. A five-minute stand-down collapses a burst — a team arriving at
nine, or Google linking an account mid-sign-in — and `auto()` returns before any
work starts, so nothing is between a person and their CRM.

It writes `AgentTask` rows and decides nothing, which is what keeps it on the
API's side of the line in [`api.md`](./api.md); whether a given company is worth
the credits stays the agent's call. Each pass is capped at 500 rows and the
leftover is logged rather than rounded away.

**The cap is on the pass, not on each query inside it.** A company sweep has two
sets of candidates — never successfully looked up, and still missing its
artwork — and it used to take 500 of each and hand the union to `backfill`, so
one sign-in could enqueue a thousand `brand` rows at priority 900 and fill the
[direct lane](#two-lanes-what-a-rep-sees-and-what-a-rep-asks-for) with twice the
declared budget. The union is deduplicated and cut to 500 before it is queued,
and `remaining` is counted against the union in one query — the two sets overlap
heavily, since a company that was never looked up rarely has a logo — so the
figure the log prints is the work actually left rather than the leftover of one
of the two halves.

The script is the cheap half: it re-derives from the `CompanyEnrichment.raw`
payloads already on disk, which is what keeping them was for. Reach for it when
the records are fine and only the images are missing.

## Evidence, not confidence

**No tool accepts a confidence, a score, or a `sourceUrl` offered as proof.** A
tool reports what it *observed* — `crm.signature-block`, `github.account-identity`
— and `lib/evidence.ts` prices it. This is the rule the whole design rests on:
a model asked to grade its own certainty will, and it will be wrong in the
direction that makes it look useful.

- `lib/evidence.ts` — the weights, the combination rule, the bands.
- `recordFact` runs Serializable and retries a write conflict twice. The retry
  re-runs the task-access check, so a fact written while its task is being
  cancelled is refused with the permission message rather than a raw 40001.
- `lib/facts.ts` — the only write path to a contact's fields. Applies at
  `VERIFIED`, stores a proposal below it, and enforces three things a prompt
  cannot: never overwrite a human, never re-offer a dismissal, never write
  without a primary source.
- The bands are behaviour, not labels. `PROBABLE` means *a rep decides*, and
  that is a correct outcome — four Marchettis work at Fernhill.

Adding a fact field means adding it to `FIELDS` in `lib/facts.ts` **and** to
`FACT_COLUMNS` in `apps/api/src/contacts/contacts.service.ts`, which is where an
accepted proposal writes through.

## Optional by default

Every outside source is optional and the agent is designed to run with none.
`lib/capabilities.ts` is the single place that knows what is set: it prints the
list at boot, states it in the session instructions so the agent plans around
what it has, and gives tools a shared "not configured, and retrying will not
help" result — checked **before** the research budget is charged.

A missing key removes a place to look. It is never an error, and it must never
throw.

**Not all of them are environment variables, which is why `capabilities()` is
async.** The active research provider is a row set on Settings → General — see
[the environment rules](./environment.md#the-research-provider-is-saved-not-deployed)
— so the answer to *what can I use here* includes a database read.
`capabilitiesFrom()` and `markdownFor()` remain the pure halves used by tests.

`lib/research-provider.ts` is the deep module. It resolves the stored provider
live, decrypts a key only in the Agent, and exposes brand lookup and typed site
extraction. `lib/context-dev.ts` and `lib/tavily.ts` are adapters
behind it. There is no cache in front of the setting: a browser change applies
to the next vendor call, not the next deployment.

## Budget, and deciding what to do next

- `lib/focus.ts` holds the per-session budget in `defineState`. Every vendor
  call charges it. Running out is a normal ending.
- `lib/tasks.ts` is the work queue. `claimDue` leases rows with
  `FOR UPDATE SKIP LOCKED`, so two dispatchers take disjoint work and a run that
  dies frees its row when the lease expires.
- Pending-task writes use `withTaskKindLock` in `@crm/db/agent-tasks`. It takes
  a transaction-scoped Postgres advisory lock per kind before checking for
  existing work. Agent scheduling, API enqueue and API backfill share this lock.
  Subject ids match exactly, including nulls; a global task is not a wildcard
  for contact or company tasks. Different kinds can enqueue concurrently.
- `schedules/dispatch.ts` is the **only** schedule. It decides nothing: it
  leases what is due and starts a session per row. Anything that looks like
  "every N minutes, the oldest ten contacts" belongs in a task's `dueAt`, not in
  a cron expression.
- `tools/schedule_recheck.ts` is how the agent books its own next look, and its
  `reason` is shown to the rep. An agent that cannot say why it will be back in
  fourteen days does not have a reason, it has a default.

## Three records, and no dead ends between them

The CRM has contacts, companies and deals, and the agent is opened on any of
them. Every read hands back the **ids** of the neighbouring records, and that
rule is not decoration — the two worst answers this agent has given both came
from breaking it:

> I don't have a tool that lists contacts by company, only ones that look up a
> specific contact by ID or email. Could you paste the contact's name or email
> address?

Said to a rep who had the company open, with the contacts on screen. The
company preamble reported a *count* of contacts, the only read took a
`contactId`, and the agent correctly concluded it had nowhere to go. And, on a
contact who plainly worked somewhere, that no company was available: the
history returned `companyName`, a display string, while every company tool
takes an id.

So:

| Read | Free | Hands back |
| --- | --- | --- |
| `read_crm_history` | yes | the contact's **company id**, the deals they are on, their colleagues |
| `read_company_history` | yes | **every contact with their id**, every deal, the account's threads and meetings, the notes |
| `read_deal_history` | yes | the stage clock, every stage it moved through, the people on it with ids, the last reply |
| `search_crm` | yes | contacts, companies and deals matching what a person would type |

**A preamble or a tool result that names a record without its id is a bug**,
because the only recovery available to the agent is to ask the human — which is
the CRM handing its own join back to the person using it. Ambiguity is
different, and fine: four Marchettis come back as four rows with their titles,
and asking which one is a question rather than a chore.

`search_crm` deliberately does no fuzzy matching. "Northwind" reaching
"Northwind Savings Group" is useful; "Marchetti" reaching "Marchetta" is a
wrong record in a CRM, and a wrong record about a real person is the one
failure this whole design exists to prevent.

### A session is a conversation, and they are not all the same one

`lib/preamble.ts` builds what a session is told before it speaks, and it varies
on two axes:

- **Which record.** A person is asked who they are, a company what it does and
  who we know there, a deal where it stands. Each preamble names that record's
  neighbours, with ids, and points at the read to start from.
- **Who opened it.** A dispatched task is a research pass with a budget; a rep
  in the sheet is a conversation. Told neither, the agent assumed the first,
  which is how a question got a work plan back. `taskKind` is the tell — the
  dispatcher sets it and the panel never does.

The prose lives in `lib/preamble.ts` rather than in `instructions/task.ts` so
that `test/preamble.integration.spec.ts` can assert the thing that actually
matters: that a company session can name its own contacts. `task.ts` is the
resolver, and it owns the one side effect — seeding `lib/focus.ts`, without
which the audit hook files a session's events against nothing.

Adding a fourth record kind is an entry in `sessionPreamble`, a read beside the
other three, and a line in `TOOL_VERBS` (`apps/app/lib/agent-transcript.ts`),
which a test enforces so no tool ever shows a rep a bare slug.

### Every session also knows who *we* are

A research agent that knows everything about the person and nothing about the
company employing it writes a dossier, not a briefing. Asked about a contact
before a call it returned six accurate paragraphs on him and could not say what
any of it meant for us, because nothing had ever told it what we sell.

So `composeClosing()` puts a **Who we are** block in front of the capabilities
in *every* preamble — contact, company, deal, and the record-less one — and
`lib/workspace.ts` is the only thing that renders it.

- **It is deliberately tiny**, and the write path enforces that rather than the
  prompt asking nicely: 320 characters of narrative and one short line each for
  what we sell, who we sell to, and what we are picked over (`MAX_NARRATIVE` and
  `MAX_LINE` in [`@crm/db/workspace`](../packages/db/src/workspace.ts)). It rides
  in front of every question a rep asks, so a page of it would crowd out the
  record they are actually asking about — and it is prompt-cached, so it is paid
  for once and then read on every turn forever.
- **It says what the context is for.** "Say what this record means for us — a
  fit, a competitor, a partner, or nothing worth saying — and never write a
  pitch: the rep already knows what we sell." Without that line the model has
  the facts and no instruction, and starts selling our own product back to us.
- **A workspace with no profile still gets the name line**, followed by *do not
  guess at what we sell*. The failure mode of the alternative is a confident
  invention drawn from our customers' industries.
- **The profile belongs to a website, and dies with it.**
  `readWorkspaceIdentity` returns the profile only when its `website` still
  matches the workspace's. Change the website and the block silently drops to
  the name line until the new one is researched, rather than describing the
  company we used to be.
- **It is not a `Company` row.** A self company would need excluding from every
  list, facet, sweep and join in the app — the always-the-same-`organizationId`
  trap from [`api.md`](./api.md) wearing a different hat. It is one row in
  `WorkspaceProfile`, keyed on `WORKSPACE_ID`, which is why that constant now
  lives in `@crm/db` and `@crm/auth` re-exports it: the agent has no dependency
  on the auth package and there must not be a second copy of the string.

The research pass is a `workspace-profile` task with no `contactId` and no
`companyId`, dispatched like everything else. Its preamble sends the session to
our own site with `web_fetch` — no vendor credits — and `write_workspace_profile`
is the only way to file the result. `WorkspaceService.update` queues it when the
website changes, and the sign-in sweep queues it when a website has no profile
behind it, which covers the install that filled the settings page in before any
of this existed and the one whose first attempt failed.

**A finished attempt stands the sweep down for seven days**, the same shape as
the portrait stand-down above and for the same reason. There is one workspace,
so a website that cannot be read into a profile — a holding page, a site that
blocks the fetch — was a `workspace-profile` session queued on *every* sign-in
sweep for the life of the install, at the highest research priority there is,
never getting a different answer. Changing the website still queues one
immediately through `WorkspaceService.update`, so the stand-down only paces the
retry of a failure, and it is shorter than a contact's thirty days because this
one row rides in front of every question a rep asks.

## What the agent may read, and what may leave

Mailbox reading follows the authenticated representative: owned messages and
explicit read-only shares only, without an administrator bypass. An absent
identity gives no mailbox access. General unattended research cannot read mail;
a mail-intake task receives only its owner's messages in the assigned thread.
Shared CRM research must not publish private correspondence as shared notes,
briefs or facts. Existing shared artifacts and previously downloaded content
are not retroactively recalled by revoking a mailbox share.

Egress has three additional rules:

1. No customer text in a third-party query. Derived questions only.
2. Nothing from a mailbox into `/workspace`. The sandbox has a different
   lifetime.
3. Nothing sensitive logged. Reading is not logging.

`skills/data-boundaries.md` is the agent's copy of this. Keep them in step.

## The sandbox

`agent/sandbox/sandbox.ts` turns on `bash`, the file tools, and a `/workspace`,
with **`deny-all` egress** set on the backend factory so it cannot be forgotten
per session. That costs nothing: `web_fetch` runs in the app runtime and
`web_search` at the model provider, so retrieval is unaffected.

**Never give the sandbox `DATABASE_URL`.** CRM access is authored tools in the
app runtime. A shell with credentials and network is exfiltration-shaped even in
an internal tool; a shell with neither is a text processor.

## The bridge

The contact sheet's **Agent** tab talks to a running agent. The path:

```
browser  →  /eve/v1/*  (same origin, session cookie)
              + x-crm-contact: the record the rep has open
         →  apps/app/app/eve/v1/[...path]/route.ts
              checks the Better Auth session
              strips the cookie
              mints a 2-minute HS256 token naming the rep
              and carrying the contact id
         →  AGENT_URL/eve/v1/*
              agent/channels/eve.ts → repFromCrm() verifies it
              instructions/task.ts reads attributes.contactId
```

**The record travels in the token, never in the message.** The panel used to
prefix everything a rep typed with `About contact <cuid> (Name):` so the agent
knew what it was looking at, which meant the rep read their own question back
with plumbing bolted to the front. The claim reaches the agent through the same
`session.auth.attributes` path the dispatcher uses, so the message stays theirs.

Mounted at `/eve/v1/*` deliberately: that is where `useEveAgent()` looks by
default, so the hook needs no `host` and there is no CORS and no cross-site
cookie anywhere in it. It is the same trade the app already makes for the API.

Three things worth knowing before you touch it:

- **The proxy is an enforcement point, not a passthrough.** The agent never sees
  the session cookie, so if that route did not check the session, nothing
  downstream would.
- **eve's `jwtHmac()` helper resolves an HMAC token to
  `principalType: "service"`** with a namespaced `principalId`. Correct for a
  machine credential, wrong for a person — and `lib/approval.ts` decides whether
  to pause for a human by reading exactly those fields, so a rep would have been
  refused a sensitive write while sitting there watching. `repFromCrm` wraps
  `verifyJwtHmac` and maps the subject to a real user principal.
  `test/channel-auth.spec.ts` pins it.
- **`AGENT_BRIDGE_SECRET` unset skips the auth entry rather than opening it.**
  The panel stops working; the agent keeps running its own schedule. An
  optional capability's absence must never widen access.

### The panel knows which record it is on

`lib/agent-record.ts` is the single place that maps a record kind to everything
downstream: the header the panel sends, the claim the proxy mints, the field a
conversation is filed under, and the questions offered on an empty thread. A
contact is asked "Who is this person?", a company "What do they do?", a deal
"Where does this stand?" — offering the first of those on a company is the tell
that a chat box was bolted on rather than built into the record.

The agent gets the same context: `instructions/task.ts` opens a session with a
preamble built from the record, so a deal session starts knowing the stage, the
amount, the close date and who is on it, rather than spending its first two tool
calls finding out.

Adding a fourth kind is one entry in `COPY` plus a branch in the agent's
preamble — not four edits in four layers.

### Conversations are kept

A record accumulates conversations, and they survive a reload. `AgentConversation`
holds the *handle* — the durable eve session id plus its cursor — while the
transcript itself is already in `AgentEvent`, written by the audit hook. Nothing
is stored twice.

- **Resuming.** The panel passes the saved cursor as `initialSession`, so
  reopening a contact continues last week's thread rather than starting another.
  eve keeps sessions for 30 days.
- **Replay from the start.** `streamIndex: 0` on resume, deliberately — the
  saved index is where the *last reader* stopped, and a reopened thread should
  show what was said in it, not only what has happened since.
- **Which thread is open lives in the URL** (`?thread=`), like every other view
  state in the sheet, so a refresh keeps your place and a conversation is a link.
  It is cleared when the record or the tab changes, by the same rule that drops
  a half-typed quick-add form.
- **Nothing mounts until the list has loaded.** Rendering a thread while the
  history is still in flight starts a *new* eve session and then remounts onto
  the real one — which presents as "the history only appears if I refresh".
- **The thread the panel landed on is captured once.** Re-deriving "the latest"
  as the list changes would swap the open conversation out from under a live
  answer the moment the first save adds a row. `resolveThread` in
  `lib/agent-transcript.ts` holds the rule, and it is tested.
- **The panel is not unmounted when you switch tabs.** It holds a live stream,
  and Radix drops an inactive tab by default — which aborts the stream
  mid-answer, so the reply landed in the durable session with nothing attached
  to receive it. That is the "I went to another tab and the answer never came
  back" bug, and no amount of re-reading state on the way in could fix it,
  because the events had been dropped. `keepMounted` on the tab descriptor
  (`detail-sheet.tsx`) keeps it alive; it renders nothing until the tab is
  opened once, so flicking through records costs nothing.
- **A thread uses the SDK's bounded stream, not a hand-written protocol.**
  `lib/agent-session.ts` checks authenticated App-side Agent availability before
  reading. Known-offline reads use the permission-filtered archive without a
  stream request. Online reads use `session.stream({ follow: false,
  streamReconnectPolicy: { reconnect: false } })` and the SDK's resulting cursor.
  The installed `snapshot()` API does not expose a reconnect policy; its default
  retry behavior caused repeated 502s against a stopped Agent. The bounded
  stream keeps SDK event parsing and continuation handling while limiting this
  read to one connection. Complete-prefix and continuation behavior are tested.

  What it replaced is worth remembering, because every panel bug of the last
  day came out of it: a raw `fetch` of `…/stream?startIndex=-1`, parsing the
  last line into a state machine. The endpoint *follows*, so awaiting the body
  never returned. The stream opens with a bare newline, so "the first line" was
  empty — which failed closed to "busy" and locked **every** reopened
  conversation with "still working on the last question", including ones parked
  with a perfectly good token. And a read that failed reported the *session* as
  working rather than reporting itself as broken, so it could never recover.
  The framework had a documented answer to the exact question that code was
  asking. Read the guide before hand-rolling the protocol.
- **The token is the authority on whether a message can be sent**, not our
  reading of the events. eve returns one only when the captured prefix ends
  parked, which is precisely the condition under which the next send lands.
- **A turn that has gone quiet for 90 seconds is over, not working.** A
  restarted agent leaves sessions with no closing boundary; they never park, and
  treating them as in-flight locks that thread forever.
- **An unreachable agent is `offline`, not `working`.** One is a fact about us
  and the other a claim about the session; stated as the latter it is both
  untrue and unrecoverable, since the read fails identically next time. The
  transcript then comes from our own `AgentEvent` archive — which is also what
  makes a thread older than eve's 30-day retention still readable. Draft input
  remains editable, but sending, suggestions and input responses are disabled
  while offline. A localized notice offers an explicit reconnect; a failed
  reconnect preserves the unsent draft. Offline queries do not poll or retry
  automatically. Each send also opts out of automatic stream reconnection.
  App-side `GET /api/agent/health` checks the signed-in rep, uses a short-lived
  bridge token server-side and returns only availability, with no-store and a
  bounded upstream timeout. Existing eve proxy error statuses are unchanged.
  Acceptance and online-runtime limits are recorded in
  [the UI-B offline closeout](plan/ui-b-agent-offline-2026-10-17.md).
- **An ended thread gets a button, not a locked box.** Ended and working both
  disable the composer and mean completely different things: one is a wait of
  seconds, the other is permanent. `composerState()` keeps them apart, and an
  ended thread offers **Start a new conversation**, which moves the picker to a
  new thread. The transcript stays on screen throughout, and the save hook
  treats the fresh session as a new conversation by comparing session ids
  rather than by whether the panel started empty.
- **`autoScroll` and nothing else.** The scroller is a state machine
  (`following-bottom`, `free-scrolling`, `anchored-to-message`) and
  `scrollAnchor` selects the third, which *stops it following the bottom* — the
  answer then streams below the fold while the modes fight over each new row.
  Left alone, `autoScroll` follows the tail while the reader is at the bottom
  and releases the moment they scroll away, which lights the jump-to-end button.
- **One `MessageScrollerItem` per message, not per part.** The row is what the
  scroller measures; a row per tool call adds a boundary every few hundred
  milliseconds during an answer. Part ids prefer `toolCallId`, which is stable
  across a call's streaming states.
- **A thread nobody has spoken in is loaded from nothing.** The snapshot query
  is disabled without a conversation; a brand-new thread mounts with no session
  and no events, and its first message creates both.
- **Scoped to the rep.** Two people asking about the same contact are having two
  conversations. `ConversationsService` filters on the caller, and a session id
  in a request body decides which row, never whose.
- **Cached the way `api.md` prescribes**: read through
  `cache-manager` (Redis when `REDIS_URL` is set), write on miss, explicit
  invalidation on every save. The list is read on every sheet open and changes
  only when somebody sends a message, which is the shape a cache is for.

This lives in the API rather than the agent, and that is not a breach of rule
one: listing a record's history researches nothing, scores nothing and decides
nothing. The agent owns judgement; the data surface owns filing.

### Turning it on

Same value in both processes, from the one root `.env`:

```sh
AGENT_URL="http://127.0.0.1:2000"        # the default
AGENT_BRIDGE_SECRET="$(openssl rand -base64 32)"
```

Then `bun run dev` (the agent serves on `:2000`) and open any contact.

**If the Agent tab errors:**

| Symptom | Cause |
| --- | --- |
| `503`, "not configured for this install" | `AGENT_BRIDGE_SECRET` is unset in the app's process |
| `401` | The two processes hold *different* secrets |
| `502`, "not reachable" | The agent is not running, or `AGENT_URL` is wrong |

`eve dev` takes about five seconds to bind, and it listens on **IPv4 only**.
That is why `AGENT_URL` defaults to `http://127.0.0.1:2000` rather than
`http://localhost:2000`: Node resolves `localhost` to `::1` first, so the
`localhost` form fails to connect on a machine where the agent is plainly
running — and reports itself as "not reachable", which sends you looking in the
wrong place.

A variable in `.env` is not enough on its own: Turbo runs in strict env mode, so
`apps/app/turbo.json` and `apps/agent/turbo.json` both declare the pair in
`passThroughEnv`. Adding a variable and not declaring it produces exactly the
`401` above.

### Checking it without a browser

`localDev()` accepts anything on loopback, so a bare `curl` to `127.0.0.1`
proves nothing about the bridge. Send a non-loopback `Host` to make that entry
skip:

```sh
curl -s -o /dev/null -w '%{http_code}\n' \
  -H 'Host: agent.example.com' \
  http://127.0.0.1:2000/eve/v1/info                      # 401

curl -s -H 'Host: agent.example.com' \
  -H "authorization: Bearer $TOKEN" \
  http://127.0.0.1:2000/eve/v1/info | jq '.tools.available | length'
```

`GET /eve/v1/info` is the whole inventory — tools, skills, schedules, channels,
sandbox, and a `diagnostics` count that is the fastest way to find a file eve
silently ignored.

## Watching it work

`eve dev` shows every tool call, every result and every token — but only in its
interactive TUI, and under `bun run dev` that TUI is unreadable. Turbo gives each
task a pty, so eve believes it owns a terminal and paints a full-screen UI into a
pane that turbo is also drawing; the two redraws interleave and what a rep of the
agent's work actually looks like is `Building your agent compiling
agent[agent] on  LinkedIn (RAPIDAPI_KEY)`. The prompt at the bottom is real and
you cannot type at it usefully either.

So **`dev` is `eve dev --no-ui`**, and `dev:tui` keeps the interactive one for
when you run the agent on its own and want to talk to it. `--no-ui` changes
nothing about the server — same port, same routes, same watcher — it only stops
eve taking over the terminal, which is the whole of the problem.

That leaves nothing narrating the session, and `hooks/activity.ts` is that
narration: a line per tool call with its arguments, a line per result with how
long it took, the finish reason and token spend of each step, and any failure
with its code.

- **The lines go to stderr, not stdout.** The TUI's default log mode is `stderr`
  and it keeps stdout buffered and hidden, so a `console.log` here would be
  invisible in the mode it exists to serve. Written to stderr the same lines show
  under `--no-ui`, under the TUI, and in `eve logs`.
- **Contents print outside production; the shape prints everywhere.** Which tool
  ran, whether it worked, what it cost — none of that is anybody's data, so it
  logs wherever the agent runs. Arguments and replies carry names, addresses and
  whatever a rep typed, which is the "nothing sensitive logged" rule above, so
  they are gated on `NODE_ENV`. In production the durable record is an
  `AgentEvent` row, not a log drain.
- **It is not the audit trail.** `hooks/audit.ts` writes every event to
  `AgentEvent` whatever this prints, and the panel's transcript is read back from
  there. A change to one is not a change to the other.
- **A call is timed by remembering it, because the result event does not carry
  the tool name or a duration.** The map of in-flight calls is bounded rather
  than trusted: a turn that dies between request and result would otherwise leak
  an entry per call, forever, in a process that stays up for days.

`eve logs` reads the full record back, but only for an **interactive** `eve dev`
— that is the process that writes `.eve/logs/`. Under `--no-ui` the pane is the
record, so keep the turbo scrollback rather than going looking for a file that
was never written.

Two consequences of running headless, both worth recognising rather than
debugging:

- **A second `bun run dev` fails the whole turbo run.** An interactive `eve dev`
  reconnects to a local server that is already up; a headless one rejects it and
  exits non-zero, and turbo then tears down the other tasks in *that*
  invocation — the first one keeps running untouched. `A dev server is already
  running for this eve agent` means exactly what it says: you already have one.
  Use the terminal it is in, or stop it before starting another.
- **An orphaned agent holds the port.** If turbo dies without reaping its child,
  nothing on screen says so and every later `bun run dev` fails the same way.
  `lsof -nP -iTCP:2000 -sTCP:LISTEN` names the process to kill.

### Nothing is researching, and the queue only grows

**`eve dev` never fires schedules on their cron cadence.** It is one line in
eve's own [schedules guide](../apps/agent/node_modules/eve/docs/schedules.mdx),
and it used to be the single most confusing thing about working on this agent,
because every visible part of the loop worked: the Research button wrote its
`AgentTask` row, the sheet said *Queued*, the toast promised the page would
update — and `schedules/dispatch.ts`, the only thing that turns a row into a
session, was never called. Twenty rows sat with `attempts = 0` and `AgentEvent`
was empty. Nothing was broken and nothing reported a problem, because nothing
ran.

**The poke is what makes dev behave like production now**, which is most of why
it was widened to both lanes — see [starting now](#starting-now-instead-of-on-the-minute).
A row written by the API is dispatched immediately whatever the clock is doing,
so the schedule is a backstop rather than the only door.

**It only does that when `AGENT_BRIDGE_SECRET` is set**, and that variable is
optional: `poke()` reads it first and returns without sending anything when it is
unset. So an install that has not set it is back at the paragraph above with no
cron behind it either — rows queue, nothing dispatches, and the queue looks
exactly like a slow agent. Set it, or run the dispatch below by hand.

That leaves two cases where the clock's absence bites even with the poke
working, and both look identical to the above: **a task the API did not
write** — `schedule_recheck`,
which books its own `dueAt` weeks out — and **anything queued while the agent was
down**, since a missed poke is not retried. For those, the dev server mounts a
one-shot route that runs the exact dispatch path production cron uses:

```sh
bun run --filter=agent dispatch
# {"scheduleId":"dispatch","sessionIds":["wrun_01KZ…", …]}
```

It drains **both lanes**, exactly as the cron does: up to `VISIBLE_BATCH` (60)
`brand` and `portrait` rows six at a time, handled in the process with no session
at all, and `RESEARCH_BATCH` (12) research rows, one session each. So the
`sessionIds` it prints are the research rows only — a run that resolved forty
logos prints an empty list and was not idle. Either way it spends real credits, a
vendor call per visible row and a model session per research one; that is the
point of it, and the reason it is a command you run rather than a ticker somebody
leaves on. Watch the agent pane; the session ids it returns are also streamable at
`GET /eve/v1/session/:id/stream`.

`eve start` on a built app *does* run the schedule, and so does Vercel, where
each `defineSchedule` becomes a Cron Job. Dev is the only place the clock is
missing.

### The continuation token you write is not the one you read

**eve namespaces a continuation token with the channel's name.** `channels/crm.ts`
mints `task:<id>`; by the time `session.waiting` hands it back on the channel
context it is `crm:task:<id>`. The `eve` channel's own sessions read back as
`eve:<uuid>` for the same reason.

This is worth stating because of how it failed, which was silently and
completely. `taskToken()` used to mint `crm:task:<id>` itself, so the handler was
matching `startsWith("crm:task:")` against `crm:crm:task:<id>`, getting `null`,
and returning before `completeTask`. Nothing errored. The research ran, facts
were written, briefs were saved, and the agent pane showed a clean session — but
**no task ever reached `finishedAt`**, so every contact sat on "Researching"
forever and the sweep re-queued work that had already been done. Twenty-eight
tasks, zero finished.

Two things made it survive a reading:

- **The event data and the channel accessor disagree.** `session.waiting`'s
  `data.continuationToken` carries the token *as stored* — un-namespaced — while
  `channel.continuationToken` carries it namespaced. Debugging from the archived
  event says the token is fine, because from that angle it is.
- **Nothing downstream depends on settling.** The record's status is the only
  thing that notices, and "still researching" is indistinguishable from
  "researching slowly" until you look at `attempts` in the table.

So `taskFromToken` keys on the `task:` marker rather than a fixed prefix, which
reads correctly whoever namespaced it and still settles sessions parked before
the fix. `test/crm-token.spec.ts` pins all three forms.

The general rule: **a channel handler must not assume the token it receives is
byte-identical to the one it sent.** Parse for your own marker.

## Tests

`bun run --filter=agent test`. The integration specs need `DATABASE_URL` and run
against a real Postgres, which is the point — "never overwrite a human" is only
true if the transaction says so.

Name database and end-to-end specs `*.integration.spec.ts` or `*.e2e.spec.ts`.
Other `*.spec.ts` files are unit tests. The runner uses filenames, not imports:
Prisma types, enums and mocked database clients do not make a test integration.
`test:unit` does not probe Postgres; `test:integration` requires it.
