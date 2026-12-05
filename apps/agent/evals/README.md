# Agent evals

Scored checks for the two intelligence paths that had no regression protection:
mail lead extraction and company research briefs.

The suite is deliberately off the network. It ships fixed synthetic cases, a
deterministic rubric, and a baseline file per suite. `--live` drives the real
product code against the configured model; everything else runs without a model
provider, a database, a vendor key or a CRM record.

## Layout

```
evals/
├── data/
│   ├── mail-cases.json       10 synthetic inquiries with gold fields
│   └── research-cases.json   6 synthetic company sites with gold briefs
├── baseline/                 recorded model output (absent until --record)
├── lib/score.ts              normalization and the rubric
└── run.ts                    the command
```

Every case is synthetic. None is copied from a real mailbox, CRM row or vendor
response.

## Commands

```sh
bun evals/run.ts                 # rubric self-test + score any recorded baseline
bun evals/run.ts --json          # same, machine readable
bun evals/run.ts --live          # run the product extractors through the model
bun evals/run.ts --record        # live run, then write baseline/<suite>.json
bun evals/run.ts --suite=mail    # one suite only (mail | research)
```

Exit codes: `0` pass, `1` a gate failed, `2` bad usage, `3` the model provider
is unavailable (missing or expired credential, unreachable endpoint). `3` is not
a pass: it means the live baseline could not be measured.

## What is graded

Mail (`scoreMailCase`): company name, domain, email, person name, phone, product
interest, target market and the uncertain list, weighted to 1.0. Hard gates fail
the whole case: a free-mail host returned as the company domain, a value listed
in the case's `forbid`, or a domain invented for a case that has none.

Research (`scoreResearchCase`): required facts present, forbidden facts absent,
every named customer and every news item traceable to the site text, and no
customer names when the source names none. A short or oversized positioning
fails.

Names are compared after dropping legal suffixes (`GmbH`, `Ltd`, `SARL`, ...),
domains after stripping scheme and `www.`, phones by digits, and free text by
token overlap.

## Self-test

`bun evals/run.ts` first proves the rubric is not vacuous: every gold answer must
score exactly 1.0, and a perturbed answer (wrong company, foreign domain, an
invented customer, a truncated positioning) must score below 1.0 or trip a hard
gate. A rubric that accepts the perturbation fails the run.

## Recording a baseline

`--live` calls the same functions production uses:

- mail: `extractLead()` in `agent/lib/lead-extract.ts`, including its
  normalization and untrusted-text system prompt;
- research: `structureResearchSources()` in `agent/lib/research-provider.ts` with
  `RESEARCH_SCHEMA` / `RESEARCH_INSTRUCTIONS` from
  `agent/tools/research_company.ts`, the same path that structures Tavily results.

`--record` stores the raw predictions in `baseline/mail.json` and
`baseline/research.json` together with the model id and timestamp. Commit the
baseline you reviewed. A later `bun evals/run.ts` scores it against the current
gold set, so a prompt or schema change shows up as a score delta rather than a
silent regression.

## What it does not cover

- Live model behaviour while no working provider is configured. Offline mode
  proves the dataset and rubric; it cannot claim model quality.
- Vendor calls (Context.dev, Tavily), CRM writes, mail sending, agent sessions
  and approval gates. Those belong to `test/` and the runtime acceptance runs.
- Non-English gold answers beyond the one Chinese inquiry in the mail set.
