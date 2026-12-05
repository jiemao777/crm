# Strict rules - Always review before starting any work

You should always check and see if there are any relevant skill files you should review before starting a task e.g. if you're working on better-auth, always review the better auth best practice skill - if you're working on prisma, review your prisma-database-setup skill.

Please check below, if you're working on anything related review the rules and let the user know you've read them:

## Code Comments
Do not add code comments to the code you write, ever.

## Design
Read @docs/design.md

## API:
Read @docs/api.md

## The research agent (`apps/agent`):
Read @docs/agent.md

Every piece of intelligence in this repo lives there, not in the API. The
complete eve documentation ships in `apps/agent/node_modules/eve/docs` and
matches the installed version — read the relevant guide before writing eve code
rather than working from memory of the API.

ABSOLUTELY, no coauthoring commits.

## Environment / configuration:
Read @docs/environment.md

Pangoo Ubuntu replacement, deployment of local changes, or cutover verification: read [the deployment runbook](deploy/ubuntu/pangoo/部署操作手册.md).
For office Pangoo releases and diagnostics, use noninteractive SSH and the installed passwordless commands. Check the required permissions before a build or database backup. If a command needs a password, report the missing permission without opening a password window or requesting credentials.
For a new company with empty business data, use [the fresh installation](deploy/ubuntu/new-company/README.md).

On this Windows machine, “Pangoo” means `http://localhost:3300/pangoo` (API 3301) and “Ingcho” means `http://localhost:3201/ingcho` (API 3001). Use these defaults when a workspace is named without an explicit target. The separate Pangoo instance on 3310 has its own database.

There is **one `.env`, at the root of the repo**, and `.env.example` is its
documentation. If you add a variable, add it to `.env.example` with a note on
what it does — and if the API reads it, declare it in
`apps/api/src/config/env.validation.ts` too. Never add a per-package `.env`.

Anything a self-hoster might not have is optional, and the code must work
without it: a missing key removes a capability, it never throws. See
`apps/agent/agent/lib/capabilities.ts` for the pattern.
