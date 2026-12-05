import { createHash } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";
import { lstat, readFile, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { PrismaPg } from "@prisma/adapter-pg";
import {
	customerDocumentStorageRoot,
	deleteCustomerDocumentStorage,
	readCustomerDocument,
	writeCustomerDocument,
} from "../../../../apps/api/src/companies/customer-document-storage";
import { Prisma, PrismaClient } from "../../src/generated/prisma/client";

const stage = fileURLToPath(
	new URL("../../../../.scratch/fumeng-merge/", import.meta.url),
);
const snapshot = "/fumeng_snapshot_20261121";
const previewDatabase = "/crm_pangoo_fumeng_20261121";
const productionDatabase = "/crm_pangoo_dealb_20261110";
const approvedSnapshot =
	"6317729de333f24a2f2b15d44df2114f23f7ff622561c536b7506252f743e52d";
const approvedReport =
	"ca6368a5935d71632bab12344ebc505d5a689e2acb90a0534ba5294036e3da6f";
const approvedSalesOrders =
	"795e795e079cbc20cc75d543f71bd64932f239274f677ee0fc353a2f20b43236";
const productionStorageRoot = fileURLToPath(
	new URL(
		"../../../../.scratch/ui-polish-20261111/dealb/customer-documents",
		import.meta.url,
	),
);
const archiveSource = "FUMENG";
const maxBytes = 64 * 1024 * 1024;
const hashPattern = /^[0-9a-f]{64}$/;
const approvedCounts = {
	logistics: 198,
	contacts: 94,
	shipments: 0,
	salesAttachments: 60,
	logisticsAttachments: 16,
};
const { values } = parseArgs({
	options: {
		target: { type: "string" },
		report: { type: "string" },
		apply: { type: "boolean" },
		approval: { type: "string" },
		reviewed: { type: "string" },
		expanded: { type: "string" },
	},
});

type SourceRow = Prisma.InputJsonObject & {
	id: string;
	organization_id: string;
};
type Attachment = SourceRow & {
	sales_order_id: string | null;
	logistics_company_id: string | null;
	shipment_id: string | null;
	file_name: string;
	file_size: number;
	mime_type: string;
	created_at: string;
};
type DocumentProof = {
	documentId: string;
	sha256: string | null;
	bytes: number;
	history: boolean;
	matchedStorage: boolean;
	result: string;
};
type PlannedDocument = Omit<
	Prisma.FumengTradeAttachmentCreateManyInput,
	"storageKey"
> & { id: string };
type PlannedCompany = Prisma.LogisticsCompanyCreateManyInput & { id: string };
type PlannedContact = Prisma.LogisticsContactCreateManyInput & { id: string };
type Difference = { table: string; ref: string; reason: string };
type ApprovalPlanIdentity = {
	logisticsIdsSha256: string;
	contactParentsSha256: string;
	attachmentParentsAndContentSha256: string;
};
type ApprovalPlanContent = {
	logisticsContentMd5: string;
	contactContentMd5: string;
	attachmentMetadataMd5: string;
};
type ApprovalPlan = ApprovalPlanIdentity & ApprovalPlanContent;
type Approval = {
	snapshotSha256: string;
	planned: typeof approvedCounts;
	differences: Difference[];
	approvalPlan: ApprovalPlan;
};
const acceptedPlan: ApprovalPlan = {
	logisticsIdsSha256:
		"73f11cef326ec0de04264e76e714a3e11ddc84428226f5b900a8764bd3bd1dea",
	contactParentsSha256:
		"3e90c30c839d2db7e5521de746c8ad04b27b1ebee412e420ecc2d14516648e90",
	attachmentParentsAndContentSha256:
		"24553f919dc79cb02711a00e58d1c3160513ed8af4ba23713f56ff119ffe27c4",
	logisticsContentMd5: "cfdc1969a2d0d271fafb2601ac77bf20",
	contactContentMd5: "671f915f644492b73d007ca010bf7088",
	attachmentMetadataMd5: "9acd0d6d545f7f253f743c5f397676ca",
};

const text = (value: unknown) =>
	typeof value === "string" && value.trim() ? value : null;
const digest = (value: string | Buffer) =>
	createHash("sha256").update(value).digest("hex");
const ref = (value: string) => digest(value).slice(0, 12);
const readJson = async <T>(name: string): Promise<T> =>
	JSON.parse(await readFile(join(stage, name), "utf8"));

async function readApproval(file: string) {
	const raw = await readFile(join(stage, "M4/import-apply.json"));
	if (digest(raw) !== approvedReport)
		throw new Error("M4 import staged approval evidence differs");
	const staged: Pick<Approval, "snapshotSha256" | "planned" | "differences"> =
		JSON.parse(raw.toString("utf8"));
	const approved: Approval = JSON.parse(await readFile(file, "utf8"));
	const plan = approved.approvalPlan;
	if (
		approved.snapshotSha256 !== approvedSnapshot ||
		!isDeepStrictEqual(approved.planned, approvedCounts) ||
		!isDeepStrictEqual(staged.planned, approved.planned) ||
		!isDeepStrictEqual(staged.differences, approved.differences) ||
		approved.differences.length !== 227 ||
		!isDeepStrictEqual(plan, acceptedPlan)
	)
		throw new Error("M4 import production approval evidence differs");
	return approved;
}

function historyRows<T extends { id: string }, R>(
	rows: T[],
	project: (row: T) => R,
) {
	return rows
		.slice()
		.sort((left, right) =>
			left.id === right.id ? 0 : left.id < right.id ? -1 : 1,
		)
		.map(project);
}

function planIdentity(
	companies: PlannedCompany[],
	contacts: PlannedContact[],
	documents: PlannedDocument[],
): ApprovalPlanIdentity {
	const [companyRows, contactRows, documentRows] = [
		historyRows(companies, (company) => company.id),
		historyRows(contacts, (contact) => [
			contact.id,
			contact.logisticsCompanyId,
		]),
		historyRows(documents, (document) => [
			document.id,
			document.salesOrderId ?? null,
			document.logisticsCompanyId ?? null,
			String(document.byteSize),
			document.sha256,
		]),
	];
	return {
		logisticsIdsSha256: digest(JSON.stringify(companyRows)),
		contactParentsSha256: digest(JSON.stringify(contactRows)),
		attachmentParentsAndContentSha256: digest(JSON.stringify(documentRows)),
	};
}

async function verifyPlanContent(
	db: Pick<PrismaClient, "$queryRaw">,
	approved: ApprovalPlan,
	companies: PlannedCompany[],
	contacts: PlannedContact[],
	documents: PlannedDocument[],
) {
	const companyJson = JSON.stringify(
		companies.map((row) => ({ version: 1, ...row })),
	);
	const contactJson = JSON.stringify(contacts);
	const documentJson = JSON.stringify(documents, (_, value: unknown) =>
		typeof value === "bigint" ? value.toString() : value,
	);
	const [scope] = await db.$queryRaw<ApprovalPlanContent[]>`
		SELECT
			(SELECT md5(coalesce(string_agg(to_jsonb(c)::text, ',' ORDER BY id), ''))
				FROM jsonb_populate_recordset(NULL::"logisticsCompany", ${companyJson}::jsonb) c) AS "logisticsContentMd5",
			(SELECT md5(coalesce(string_agg(to_jsonb(c)::text, ',' ORDER BY id), ''))
				FROM jsonb_populate_recordset(NULL::"logisticsContact", ${contactJson}::jsonb) c) AS "contactContentMd5",
			(SELECT md5(coalesce(string_agg((to_jsonb(a)-'storageKey')::text, ',' ORDER BY id), ''))
				FROM jsonb_populate_recordset(NULL::"fumengTradeAttachment", ${documentJson}::jsonb) a) AS "attachmentMetadataMd5"
	`;
	if (
		!scope ||
		scope.logisticsContentMd5 !== approved.logisticsContentMd5 ||
		scope.contactContentMd5 !== approved.contactContentMd5 ||
		scope.attachmentMetadataMd5 !== approved.attachmentMetadataMd5
	)
		throw new Error("M4 import mapped content differs from the approved scope");
}

async function approvedScope(db: Pick<PrismaClient, "$queryRaw">) {
	const [scope] = await db.$queryRaw<
		(ApprovalPlanContent & typeof approvedCounts)[]
	>`
		SELECT
			(SELECT count(*)::int FROM "logisticsCompany" WHERE "legacySource"='FUMENG') AS "logistics",
			(SELECT count(*)::int FROM "logisticsContact" WHERE "legacySourceId" IS NOT NULL) AS "contacts",
			(SELECT count(*)::int FROM "shipment" WHERE "legacySource" IS NOT NULL) AS "shipments",
			(SELECT count(*)::int FROM "fumengTradeAttachment" WHERE "salesOrderId" IS NOT NULL) AS "salesAttachments",
			(SELECT count(*)::int FROM "fumengTradeAttachment" WHERE "logisticsCompanyId" IS NOT NULL) AS "logisticsAttachments",
			(SELECT md5(coalesce(string_agg(to_jsonb(c)::text, ',' ORDER BY id), ''))
				FROM "logisticsCompany" c WHERE "legacySource"='FUMENG') AS "logisticsContentMd5",
			(SELECT md5(coalesce(string_agg(to_jsonb(c)::text, ',' ORDER BY id), ''))
				FROM "logisticsContact" c WHERE "legacySourceId" IS NOT NULL) AS "contactContentMd5",
			(SELECT md5(coalesce(string_agg((to_jsonb(a)-'storageKey')::text, ',' ORDER BY id), ''))
				FROM "fumengTradeAttachment" a) AS "attachmentMetadataMd5"
	`;
	if (!scope) throw new Error("M4 import target history scope is missing");
	return scope;
}

type HistoryScope = Awaited<ReturnType<typeof approvedScope>>;

function initialScope(scope: HistoryScope) {
	const counts = Object.keys(approvedCounts) as (keyof typeof approvedCounts)[];
	return counts.every((key) => scope[key] === 0);
}

function verifyScope(scope: HistoryScope, approved: ApprovalPlan) {
	const counts = Object.keys(approvedCounts) as (keyof typeof approvedCounts)[];
	if (
		!counts.every((key) => scope[key] === approvedCounts[key]) ||
		scope.logisticsContentMd5 !== approved.logisticsContentMd5 ||
		scope.contactContentMd5 !== approved.contactContentMd5 ||
		scope.attachmentMetadataMd5 !== approved.attachmentMetadataMd5
	)
		throw new Error("M4 import stored history differs from the approved scope");
}

function date(value: unknown) {
	const source = text(value);
	if (!source) throw new Error("Missing source timestamp");
	const parsed = new Date(source);
	if (!Number.isFinite(parsed.getTime()))
		throw new Error("Invalid source timestamp");
	return parsed;
}

async function verifySnapshot() {
	const proof = await readJson<{ beforeAfterEqual: boolean; sha256: string }>(
		"M0/cloud-capture.json",
	);
	const hash = createHash("sha256");
	for await (const chunk of createReadStream(
		join(stage, "snapshot/fumeng-cloud-20261121.dump"),
	))
		hash.update(chunk);
	const sha256 = hash.digest("hex");
	if (!proof.beforeAfterEqual || sha256 !== proof.sha256)
		throw new Error("Source archive checksum failed");
	return sha256;
}

async function sourceData(client: PrismaClient) {
	return client.$transaction(
		async (tx) => {
			const [identity] = await tx.$queryRaw<{ db: string; readonly: string }[]>`
			SELECT current_database() AS db, current_setting('transaction_read_only') AS readonly
		`;
			if (identity?.db !== snapshot.slice(1) || identity.readonly !== "on")
				throw new Error("Unexpected historical snapshot identity");
			const companies = await tx.$queryRaw<{ row: SourceRow }[]>`
			SELECT to_jsonb(c) AS row FROM logistics_companies c ORDER BY id
		`;
			const contacts = await tx.$queryRaw<{ row: SourceRow }[]>`
			SELECT to_jsonb(c) AS row FROM logistics_contacts c ORDER BY id
		`;
			const bank = await tx.$queryRaw<{ row: SourceRow }[]>`
			SELECT to_jsonb(b) AS row FROM logistics_bank_accounts b ORDER BY id
		`;
			const shipments = await tx.$queryRaw<{ row: SourceRow }[]>`
			SELECT to_jsonb(s) AS row FROM shipments s ORDER BY id
		`;
			const links = await tx.$queryRaw<{ row: SourceRow }[]>`
			SELECT to_jsonb(s) AS row FROM shipment_orders s ORDER BY id
		`;
			const items = await tx.$queryRaw<{ row: SourceRow }[]>`
			SELECT to_jsonb(s) AS row FROM shipment_items s ORDER BY id
		`;
			const attachments = await tx.$queryRaw<{ row: Attachment }[]>`
			SELECT to_jsonb(d) AS row FROM documents d
			WHERE shipment_id IS NOT NULL OR sales_order_id IS NOT NULL OR logistics_company_id IS NOT NULL
			ORDER BY id
		`;
			return {
				companies: companies.map(({ row }) => row),
				contacts: contacts.map(({ row }) => row),
				bank: bank.map(({ row }) => row),
				shipments: shipments.map(({ row }) => row),
				links: links.map(({ row }) => row),
				items: items.map(({ row }) => row),
				attachments: attachments.map(({ row }) => row),
			};
		},
		{ isolationLevel: "RepeatableRead", timeout: 25_000 },
	);
}

async function binary(sha256: string, size: bigint | number) {
	if (!hashPattern.test(sha256) || Number(size) <= 0 || Number(size) > maxBytes)
		throw new Error("Invalid historical attachment metadata");
	const path = join(stage, "snapshot/attachments", sha256);
	const info = await lstat(path);
	if (!info.isFile() || info.isSymbolicLink() || info.size !== Number(size))
		throw new Error("Historical attachment file does not match its proof");
	const content = await readFile(path);
	if (content.byteLength !== Number(size) || digest(content) !== sha256)
		throw new Error("Historical attachment checksum failed");
	return content;
}

async function reconcile<T extends { id: string }>(
	planned: T[],
	existing: (id: string[]) => Promise<{ id: string }[]>,
) {
	const previous = new Map(
		(await existing(planned.map(({ id }) => id))).map((row) => [row.id, row]),
	);
	return planned.filter((record) => {
		const prior = previous.get(record.id);
		if (!prior) return true;
		const stored = prior as Record<string, unknown>;
		if (
			!Object.entries(record).every(([key, value]) =>
				isDeepStrictEqual(value, stored[key]),
			)
		)
			throw new Error("Existing historical lineage content differs");
		return false;
	});
}

async function run() {
	const destination = new URL(process.env.DATABASE_URL ?? "");
	const production = values.target === productionDatabase.slice(1);
	const database = production ? productionDatabase : previewDatabase;
	if (
		values.target !== database.slice(1) ||
		destination.hostname !== "127.0.0.1" ||
		destination.port !== (production ? "55440" : "55442") ||
		destination.pathname !== database ||
		!["postgres:", "postgresql:"].includes(destination.protocol) ||
		destination.hash ||
		[...destination.searchParams].some(
			([key, value]) => key !== "schema" || value !== "public",
		) ||
		!values.report ||
		production !== Boolean(values.approval || values.expanded) ||
		(values.approval && values.expanded) ||
		(values.expanded && !values.reviewed)
	)
		throw new Error(
			"M4 import requires an explicit local Pangoo target, report, and production approval",
		);
	const approved = values.approval ? await readApproval(values.approval) : null;
	const reviewed = values.reviewed
		? (JSON.parse(await readFile(values.reviewed, "utf8")) as {
				logisticsCompanyIds: string[];
				documentParents: Record<string, string>;
			})
		: null;
	const expanded = values.expanded
		? (JSON.parse(await readFile(values.expanded, "utf8")) as {
				snapshotSha256: string;
				planned: Record<string, number>;
				approvalPlan: ApprovalPlanIdentity;
				reviewedSha256: string;
			})
		: null;
	const reviewedSha256 = values.reviewed
		? digest(await readFile(values.reviewed))
		: null;
	if (expanded && expanded.reviewedSha256 !== reviewedSha256)
		throw new Error("M4 supplement review list differs from the 3312 report");
	const root = customerDocumentStorageRoot();
	if (!root) throw new Error("Document storage is unavailable");
	if (
		production &&
		(root.toLowerCase() !== productionStorageRoot.toLowerCase() ||
			(await realpath(root)).toLowerCase() !==
				productionStorageRoot.toLowerCase())
	)
		throw new Error("M4 import production document storage identity differs");
	const sourceUrl = production
		? new URL(`postgresql://postgres@127.0.0.1:55442${snapshot}`)
		: new URL(destination);
	if (production) {
		const password = readFileSync(0, "utf8").trim();
		if (!hashPattern.test(password))
			throw new Error("M4 import needs the local snapshot credential");
		sourceUrl.password = password;
	}
	const archiveHash = await verifySnapshot();
	if (expanded && archiveHash !== expanded.snapshotSha256)
		throw new Error("M4 supplement snapshot differs from the 3312 report");
	if (approved && archiveHash !== approved.snapshotSha256)
		throw new Error("M4 import snapshot differs from the approved archive");
	await writeFile(values.report, "", { flag: "wx" });
	sourceUrl.pathname = snapshot;
	sourceUrl.searchParams.set("options", "-c default_transaction_read_only=on");
	if (!values.apply)
		destination.searchParams.set(
			"options",
			"-c default_transaction_read_only=on",
		);
	const source = new PrismaClient({
		adapter: new PrismaPg({ connectionString: sourceUrl.href }),
	});
	const target = new PrismaClient({
		adapter: new PrismaPg({ connectionString: destination.href }),
	});
	try {
		const [identity] = await target.$queryRaw<
			{ db: string; readonly: string }[]
		>`
			SELECT current_database() AS db, current_setting('transaction_read_only') AS readonly
		`;
		if (
			identity?.db !== database.slice(1) ||
			identity.readonly !== (values.apply ? "off" : "on")
		)
			throw new Error("Unexpected historical import target identity");
		const [records, lineage, proof, orders, before] = await Promise.all([
			sourceData(source),
			readJson<{ logistics_companies: { id: string; result: string }[] }>(
				"M1/lineage.json",
			),
			readJson<DocumentProof[]>("M0/attachments.json"),
			target.salesOrder.findMany({
				where: { legacySource: archiveSource },
				select: { id: true, legacySourceId: true },
			}),
			approved ? approvedScope(target) : null,
		]);
		const replay = before ? !initialScope(before) : false;
		if (approved && before && replay)
			verifyScope(before, approved.approvalPlan);
		if (
			approved &&
			(orders.length !== 489 ||
				digest(
					JSON.stringify(
						orders.map(({ legacySourceId }) => legacySourceId).sort(),
					),
				) !== approvedSalesOrders ||
				orders.some(
					({ id, legacySourceId }) =>
						id !== `fumeng-sales-order-${legacySourceId}`,
				))
		)
			throw new Error(
				"M4 import historical sales parents differ from the approved M3 scope",
			);
		const organizations = new Set(
			records.companies.map((c) => c.organization_id),
		);
		if (
			organizations.size !== 1 ||
			[
				records.contacts,
				records.bank,
				records.attachments,
				records.shipments,
				records.links,
				records.items,
			].some((rows) =>
				rows.some((row) => !organizations.has(row.organization_id)),
			)
		)
			throw new Error("Historical source organizations differ");
		const lineageById = new Map(
			lineage.logistics_companies.map(({ id, result }) => [id, result]),
		);
		const trusted = new Set([
			"export-number-and-name",
			"explicit-migration-log",
		]);
		const fileProof = new Map(proof.map((row) => [row.documentId, row]));
		const saleByLegacy = new Map(
			orders.map((row) => [row.legacySourceId, row.id]),
		);
		const logisticByLegacy = new Map<string, string>();
		const companies: PlannedCompany[] = [];
		const contacts: PlannedContact[] = [];
		const documents: PlannedDocument[] = [];
		const differences: Difference[] = [];
		const note = (table: string, id: string, reason: string) =>
			differences.push({ table, ref: ref(id), reason });
		for (const row of records.companies) {
			const result = lineageById.get(row.id);
			const number = text(row.company_code);
			const name = text(row.company_name);
			if (
				row.deleted_at ||
				!result ||
				!(
					trusted.has(result) || reviewed?.logisticsCompanyIds.includes(row.id)
				) ||
				!number ||
				!name
			) {
				note(
					"logistics_companies",
					row.id,
					row.deleted_at ? "soft-deleted" : (result ?? "missing-lineage"),
				);
				continue;
			}
			const id = `fumeng-logistics-${row.id}`;
			logisticByLegacy.set(row.id, id);
			const code = `FUMENG-${row.id.toUpperCase()}`;
			companies.push({
				id,
				code,
				normalizedCode: code,
				name,
				legacySource: archiveSource,
				legacySourceId: row.id,
				legacyNumber: number,
				legacyPayload: row,
				shortName: text(row.short_name),
				englishName: text(row.english_name),
				kind: text(row.kind),
				contactPerson: text(row.contact_name),
				phone: text(row.phone),
				fax: text(row.fax),
				address: text(row.address),
				countryCode: text(row.country_code),
				province: text(row.province),
				city: text(row.city),
				postcode: text(row.postcode),
				taxNumber: text(row.tax_number),
				website: text(row.website),
				advantages: text(row.advantages),
				settlementCurrency: text(row.settlement_currency),
				active: !row.archived_at,
				createdAt: date(row.created_at),
				updatedAt: date(row.updated_at),
			});
		}
		for (const row of records.contacts) {
			const parent = logisticByLegacy.get(String(row.logistics_company_id));
			const name = text(row.name);
			if (!parent || row.deleted_at || row.legacy_fid == null || !name) {
				note(
					"logistics_contacts",
					row.id,
					!parent
						? "parent-logistics-not-imported"
						: "contact-origin-unconfirmed",
				);
				continue;
			}
			contacts.push({
				id: `fumeng-logistics-contact-${row.id}`,
				logisticsCompanyId: parent,
				name,
				legacySourceId: row.id,
				legacyPayload: row,
				salutation: text(row.salutation),
				gender: text(row.gender),
				position: text(row.position),
				department: text(row.department),
				email: text(row.email),
				phone: text(row.phone),
				phone2: text(row.phone2),
				mobile: text(row.mobile),
				fax: text(row.fax),
				isPrimary: row.is_primary === true,
				notes: text(row.notes),
				createdAt: date(row.created_at),
				updatedAt: date(row.updated_at),
			});
		}
		for (const row of records.bank)
			note("logistics_bank_accounts", row.id, "bank-account-unverified");
		for (const row of records.shipments)
			note("shipments", row.id, "shipment-origin-unconfirmed");
		for (const row of records.links)
			note("shipment_orders", row.id, "parent-shipment-not-imported");
		for (const row of records.items)
			note("shipment_items", row.id, "parent-shipment-not-imported");
		for (const row of records.attachments) {
			const evidence = fileProof.get(row.id);
			const reviewedParent = reviewed?.documentParents[row.id];
			const salesOrderId = reviewedParent
				? (saleByLegacy.get(reviewedParent) ?? null)
				: row.sales_order_id
					? (saleByLegacy.get(row.sales_order_id) ?? null)
					: null;
			const logisticsCompanyId = row.logistics_company_id
				? (logisticByLegacy.get(row.logistics_company_id) ?? null)
				: null;
			const name = text(row.file_name);
			const contentType = text(row.mime_type);
			if (!salesOrderId && !logisticsCompanyId) {
				note("documents", row.id, "parent-document-not-imported");
				continue;
			}
			if (
				Number(!!row.sales_order_id) +
					Number(!!row.logistics_company_id) +
					Number(!!row.shipment_id) !==
					1 ||
				row.deleted_at ||
				!evidence?.history ||
				!evidence.matchedStorage ||
				!evidence.sha256 ||
				!["backup", "zip", "verified-cache"].includes(evidence.result) ||
				!name ||
				!contentType ||
				Array.from(name).some((character) => {
					const code = character.charCodeAt(0);
					return code < 32 || code === 127;
				}) ||
				!Number.isSafeInteger(row.file_size) ||
				row.file_size !== evidence.bytes
			) {
				note("documents", row.id, "attachment-origin-or-metadata-unverified");
				continue;
			}
			await binary(evidence.sha256, row.file_size);
			documents.push({
				id: `fumeng-trade-attachment-${row.id}`,
				salesOrderId,
				logisticsCompanyId,
				name,
				contentType,
				byteSize: BigInt(row.file_size),
				sha256: evidence.sha256,
				createdAt: date(row.created_at),
			});
		}
		const pendingCompanies = await reconcile(companies, (id) =>
			target.logisticsCompany.findMany({ where: { id: { in: id } } }),
		);
		const pendingContacts = await reconcile(contacts, (id) =>
			target.logisticsContact.findMany({ where: { id: { in: id } } }),
		);
		const pendingDocuments = await reconcile(documents, async (id) => {
			const existing = await target.fumengTradeAttachment.findMany({
				where: { id: { in: id } },
			});
			for (const row of existing) {
				const bytes = await readCustomerDocument(
					root,
					row.storageKey,
					maxBytes,
				);
				if (
					bytes.byteLength !== Number(row.byteSize) ||
					digest(bytes) !== row.sha256
				)
					throw new Error("Stored historical attachment checksum failed");
			}
			return existing;
		});
		const planned = {
			logistics: pendingCompanies.length,
			contacts: pendingContacts.length,
			shipments: 0,
			salesAttachments: pendingDocuments.filter(
				({ salesOrderId }) => !!salesOrderId,
			).length,
			logisticsAttachments: pendingDocuments.filter(
				({ logisticsCompanyId }) => !!logisticsCompanyId,
			).length,
		};
		const written = {
			logistics: 0,
			contacts: 0,
			shipments: 0,
			salesAttachments: 0,
			logisticsAttachments: 0,
		};
		const identityProof = planIdentity(companies, contacts, documents);
		if (expanded) {
			const settled = Object.values(planned).every((value) => value === 0);
			if (
				!isDeepStrictEqual(identityProof, {
					logisticsIdsSha256: expanded.approvalPlan.logisticsIdsSha256,
					contactParentsSha256: expanded.approvalPlan.contactParentsSha256,
					attachmentParentsAndContentSha256:
						expanded.approvalPlan.attachmentParentsAndContentSha256,
				}) ||
				(!settled && !isDeepStrictEqual(planned, expanded.planned))
			)
				throw new Error("M4 supplement plan differs from the 3312 report");
		}
		if (approved) {
			const {
				logisticsIdsSha256,
				contactParentsSha256,
				attachmentParentsAndContentSha256,
			} = approved.approvalPlan;
			if (
				!isDeepStrictEqual(identityProof, {
					logisticsIdsSha256,
					contactParentsSha256,
					attachmentParentsAndContentSha256,
				}) ||
				!isDeepStrictEqual(differences, approved.differences) ||
				!isDeepStrictEqual(planned, replay ? written : approvedCounts)
			)
				throw new Error(
					"M4 import lineage or differences diverged from the approved scope",
				);
			await verifyPlanContent(
				target,
				approved.approvalPlan,
				companies,
				contacts,
				documents,
			);
		}
		if (values.apply && Object.values(planned).some(Boolean)) {
			const stored: Prisma.FumengTradeAttachmentCreateManyInput[] = [];
			try {
				await target.$transaction(
					async (tx) => {
						if (approved && !initialScope(await approvedScope(tx)))
							throw new Error(
								"M4 import target history changed before writing",
							);
						written.logistics = (
							await tx.logisticsCompany.createMany({ data: pendingCompanies })
						).count;
						written.contacts = (
							await tx.logisticsContact.createMany({ data: pendingContacts })
						).count;
						for (const document of pendingDocuments) {
							const file = await writeCustomerDocument(
								root,
								await binary(document.sha256, document.byteSize),
								maxBytes,
							);
							stored.push({ ...document, storageKey: file.storageKey });
						}
						if (stored.length)
							await tx.fumengTradeAttachment.createMany({ data: stored });
						written.salesAttachments = planned.salesAttachments;
						written.logisticsAttachments = planned.logisticsAttachments;
						if (approved)
							verifyScope(await approvedScope(tx), approved.approvalPlan);
					},
					{ isolationLevel: "Serializable", timeout: 120_000 },
				);
			} catch (error) {
				const committed = await target.fumengTradeAttachment.findMany({
					where: {
						storageKey: { in: stored.map(({ storageKey }) => storageKey) },
					},
					select: { storageKey: true },
				});
				const active = new Set(committed.map(({ storageKey }) => storageKey));
				await Promise.all(
					stored
						.filter(({ storageKey }) => !active.has(storageKey))
						.map(({ storageKey }) =>
							deleteCustomerDocumentStorage(root, storageKey),
						),
				);
				throw error;
			}
		}
		const result = {
			snapshotSha256: archiveHash,
			mode: values.apply ? "apply" : "dry-run",
			target: database.slice(1),
			planned,
			written,
			differences,
			approvalPlan: approved ? approved.approvalPlan : identityProof,
			...(reviewedSha256 ? { reviewedSha256 } : {}),
		};
		await writeFile(values.report, `${JSON.stringify(result, null, 2)}\n`);
		console.log(JSON.stringify({ ...result, differences: differences.length }));
	} finally {
		await Promise.all([source.$disconnect(), target.$disconnect()]);
	}
}

run().catch((error: unknown) => {
	if (error instanceof Prisma.PrismaClientKnownRequestError)
		console.error(`M4 import database error ${error.code}`);
	else if (
		error instanceof Error &&
		/^(Missing|Invalid|Unexpected|Historical|Existing|Stored|Source|M4 import|Document storage)/.test(
			error.message,
		)
	)
		console.error(error.message);
	else console.error("M4 historical import failed");
	process.exitCode = 1;
});
