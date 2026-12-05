# Security Policy

> 2026-10-15 新范围：保留 ingcho，并已在 Ubuntu 建立独立 Pangoo 环境，两边由现有管理员分别管理。原站数据只导入 pangoo；当前尚未收到导出文件，未执行原站数据导入。ingcho 四项开启；pangoo 在导入阶段四项关闭；Windows 开发环境四项继续关闭。不使用 Git、不访问原站。 当前入口、隔离/验收及待导入范围见 [Pangoo 交接](docs/plan/pangoo-isolated-environment-2026-10-15.md)。先前“Ubuntu 四项开启”指 ingcho，不含新建 Pangoo；先前收尾 0 项不含本次新增待提供文件的数据迁移。

## Reporting a vulnerability

Please report privately through **Security → Report a vulnerability** on this repository, not in a
public issue.

Include the revision, your configuration, the impact, and the steps to reproduce it. If it involves
real data, describe the shape of it rather than pasting it.

We'll acknowledge within a few working days and tell you what we intend to do. This is a small
project and there is no bounty.

## What this is, and what it assumes

This CRM is intended for one internal workspace per deployment, not a tested
public multi-tenant boundary. Workspace records and membership are implemented,
but the fixed WORKSPACE_ID is not isolation between unrelated organisations.

**Authentication is separate from authorisation.** Better Auth supports existing
password accounts (public signup disabled), optional Google OAuth and configured
enterprise SSO. The API checks workspace membership and disabled accounts before
building its access context. ALLOWED_SIGN_IN gates new user creation; an empty list
rejects that creation. It accepts addresses and domains, including subdomains.
Changing it does not disable existing users or revoke their sessions. Avoid
admitting an entire public-provider domain when only specific users are intended.

**Resource permissions depend on policy and scope.** Owner, admin and member roles,
role grants and own/all/department-related scopes are implemented. Fine-grained
rules depend on the workspace policy being enabled. A missing or disabled policy
uses compatibility paths, so it does not promise the same restrictions. Resource
services and database access also apply their own boundaries. UI visibility is
not an authorisation check. Administrative privileges do not automatically grant
unrestricted mailbox access: ownership, read/send/download grants and verified
aliases are separate conditions. These are implementation descriptions, not a
complete security audit of every route, worker or Agent operation.

Relevant sources: packages/auth/src/auth.ts and organization.ts,
apps/api/src/trpc/middlewares/auth.middleware.ts, apps/api/src/access/,
apps/api/src/crm/access.ts and mail-accounts/mail-account-access.ts.

**Operators can read everything.** The host operator controls the database,
environment and logs. Application permissions do not protect data from that person.

**Mailbox access is a separate capability.** Configured Google sign-in requests
Gmail and Calendar scopes; password and enterprise SSO login do not inherently
provide them. Zoho and other mailboxes have separate connections and credentials.
When enabled, sync and Agent tasks can process message bodies, attendees and
signatures, including data about people who did not register here. Review consent
and apps/agent/agent/skills/data-boundaries.md. The operator is responsible for
this processing; a sending or background-task switch is not a universal egress control.

**Outbound services can receive data.** Research-provider settings, models,
storage and mailbox integrations can send data outside the deployment. Review
actual capabilities and credentials; missing optional research keys do not prove
that no other outbound calls occur. Unavailable capabilities must not be replaced
with guessed data.

**Internal sync uses a shared secret.** GET and POST /internal/sync/google accept
anonymous-session requests only with Authorization: Bearer <CRON_SECRET>.
A missing secret refuses execution. This entrypoint is not covered by ordinary
session middleware; protect it separately. Its secret is not mailbox-user consent.

**Sessions use stored state and a shared authentication secret.** Keep
BETTER_AUTH_SECRET consistent for processes using the same auth configuration.
Cookie caching is configured; selected routes also revalidate stored sessions.
Do not equate an allow-list edit or policy change with immediate session revocation.
Plan account disabling and session revocation explicitly, and verify secret
rotation and client-cache behaviour in the target environment.

## Deploying it safely

- Limit ALLOWED_SIGN_IN to controlled domains or specific addresses.
- Generate BETTER_AUTH_SECRET yourself; example values are not secrets.
- Serve app and API over HTTPS. Cookie security depends on URL and environment;
  the local HTTP loopback exception is in packages/auth/src/cookies.ts.
- Review enabled access policy, member status and mailbox grants using representative users.
- Protect anonymous-session cron entrypoints with CRON_SECRET.
- Keep the database off the public internet.
- Enable optional integrations deliberately and review what data leaves.

## Supported versions

`main` is the only supported branch. There are no backports.

## Dependencies

Dependencies are updated deliberately rather than automatically. If you spot a vulnerable
transitive dependency, report it the same way as anything else — a PR bumping it is welcome, but
tell us what the exposure is, since a CVE in a dev-only tool and one in the request path deserve
different urgency.
