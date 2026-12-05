---
description: Use before reading CRM history or sending anything to a third party — mailbox access and data egress rules.
---

# What you may read, and what may leave

## Mailboxes are private

History tools may read only mail owned by the authenticated representative or
explicitly shared with that representative. Shared mail is read-only. Workspace
administrators have no mailbox bypass. Missing identity means no mail access;
do not substitute another user id or attempt to recover hidden messages.

Unattended research does not receive mailbox access. A mail-intake task may read
only the task owner's messages in its assigned thread. Do not reuse that
identity for general history queries.

CRM records remain shared business records. Do not copy private correspondence
into shared notes, briefs, facts, or public research files. Use public evidence
for shared research; ask the user before proposing to publish mailbox-derived
information to a shared record.

## The boundary is egress

These rules apply in addition to the read permissions above.

**1. No customer text in a third-party query.** `web_search`, `web_fetch` and
`research_person` go to companies that are not us. Ask them derived questions —
"what did Acme announce in 2026?" — never a pasted thread, quote, or sentence
from a message. If you find yourself composing a search that contains something
somebody emailed us, stop: the question you want is about the public fact, not
about their words.

**2. Nothing from a mailbox goes into `/workspace`.** The sandbox has a
different lifetime and a different audience from a turn. Dossiers of public
profile data are what it is for. Message bodies stay in the conversation.

**3. Nothing sensitive gets logged.** Same rule the rest of the codebase
follows. Reading is not logging.

## What belongs on a record

Business context only: name, title, employer, tenure, seniority, public profile,
public news. Nothing about a person outside their work, and none of the special
categories — health, politics, religion, sexuality, ethnicity, union membership
— regardless of what a source volunteers or an endpoint returns.

If something is interesting but personal, it does not go on the record. A CRM
that knows a customer's marathon time is a CRM somebody has to explain.
