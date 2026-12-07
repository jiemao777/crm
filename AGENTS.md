# AIcrm

Before you finish, run `bun run check:rules`, then `check-types` and `test:unit` for every package you touched (`bun run --filter=<api|app|agent|db> check-types`). These encode the mechanical repo rules; fix whatever they report.

- Intelligence (model calls, research, enrichment, scoring, identity matching) lives in `apps/agent`. The API only records that something happened, as an `AgentTask` row. Read `apps/agent/node_modules/eve/docs` before writing eve code.
- Optional configuration removes a capability when it is missing; it never throws (pattern: `apps/agent/agent/lib/capabilities.ts`). Every new env var goes in the root `.env.example` with a note on what it does.
- Authorization is rechecked server-side, inside the write transaction, against current grants. Mail is private per message (`@crm/db/mail-access`); workspace admins have no mailbox bypass.
- New UI text is Simplified Chinese. Style through `packages/ui` components and variants, not call-site overrides; never show a status by colour alone.
- Never add a `Co-Authored-By` trailer to a commit.

On this Windows machine "Pangoo" is `http://localhost:3300/pangoo` (API 3301) and "Ingcho" is `http://localhost:3201/ingcho` (API 3001); the Pangoo on 3310 has its own database. Leave mail sending, send queue, auto-sync and background-Agent flags as configured unless the user explicitly authorizes a change. Office Pangoo releases: [deployment runbook](deploy/ubuntu/pangoo/部署操作手册.md), noninteractive SSH only; if a command needs a password, report the missing permission instead of asking for credentials. New company: [fresh installation](deploy/ubuntu/new-company/README.md).
