# OKKI UI reference: phase one

The user approved a staged UI upgrade after reviewing OKKI through Tencent
BrowserSkill. This first delivery covers the navigation foundation, company and
contact lists, and their record detail views. Mail and dashboard changes follow
the user's review of this delivery.

## Delivered

- Primary navigation retains the existing destinations and adds visible labels.
- Company and contact lists share module navigation, collapsible facet groups,
  server-provided counts and compact rows. Existing search, filter, sort, column
  visibility and pagination state stay in the URL.
- Company and contact records open on activity by default. Desktop detail views
  retain a summary beside the timeline and existing tabs. Company summaries
  include links to contacts, preserving the record stack and back navigation.
- Mobile details present the summary in an expandable region to preserve space
  for the active tab. Explicit tab URLs and inline editing remain available.
- Shared visual primitives live in packages/ui and use semantic theme tokens.
  New labels support Chinese and English.
- The running staged frontend at localhost:3200 received these exact UI changes.
  No database migration, permission change or email delivery was involved.

## Validation

App and UI TypeScript checks passed. App changes passed Biome checks; the new
shared UI component passed a separate Biome configuration because the repository
configuration excludes the generated UI component directory.

BrowserSkill inspection confirmed company list rendering, owner filtering from
27 records to 10, company-to-contact navigation and the company activity layout.
Desktop light and dark views and the blue palette were visually inspected.
Mobile inspection prompted the expandable-summary adjustment, and the final
390px-wide contact detail was visually checked with its summary collapsed.
The contact list rendered its owner and company groups correctly. Page two of
the company list displayed records 26–27 of 27. Group collapse was exercised.

## Next review

Review navigation labels, table density, facet sidebar and record summary layout
before applying the same conventions to mail and the dashboard. UI organization
alone does not introduce customer ratings, saved audiences or new AI analyses;
those require separately defined business behavior and data support.
