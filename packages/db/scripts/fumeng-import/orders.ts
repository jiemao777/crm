import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { PrismaPg } from "@prisma/adapter-pg";
import {
	domainFromEmail,
	normalizeDomain,
} from "../../../../apps/api/src/companies/domain";
import {
	type Incoterm,
	Prisma,
	PrismaClient,
} from "../../src/generated/prisma/client";

const staging = fileURLToPath(
	new URL("../../../../.scratch/fumeng-merge/", import.meta.url),
);
const previewDatabase = "crm_pangoo_fumeng_20261121";
const productionDatabase = "crm_pangoo_dealb_20261110";
const snapshotDatabase = "fumeng_snapshot_20261121";
const approvedSnapshot =
	"6317729de333f24a2f2b15d44df2114f23f7ff622561c536b7506252f743e52d";
const approvedContractIds =
	"795e795e079cbc20cc75d543f71bd64932f239274f677ee0fc353a2f20b43236";
const approvedContractParents =
	"963fc367a7db7690274ea28357516d6b460aa6d0c06d4d01d9990b3d3336f63b";
const approvedArchiveIds =
	"c273eb45ab239d965c81ae925cc0c4626381cf1c0b6dbed2439eafeac478a4dd";
const approvedArchives =
	"4187d3f023f6654a12f3224359ac9644ef56f31e423e257d6ced9876df9809b1";
const approvedCustomerPatches =
	"ee7481dee01d51be73dda194db6d4e1dee917b0e53df8c6ef1f8def4b5464945";
const approvedContractContent = "0fc3891d946233b744e5996a0cb38db5";
const legacy = "FUMENG";
const acceptedLineage = new Set([
	"export-number-and-fields",
	"explicit-migration-log",
]);
const incoterms = new Set(["EXW", "DAP", "DDP", "FOB", "CFR", "CIF"]);
const otherIncoterms = new Set(["FCA", "CPT", "CIP", "DPU", "FAS"]);
const incotermOf = (value: string): Incoterm | null =>
	incoterms.has(value)
		? (value as Incoterm)
		: otherIncoterms.has(value)
			? "OTHER"
			: null;
const { values } = parseArgs({
	options: {
		target: { type: "string" },
		report: { type: "string" },
		apply: { type: "boolean" },
		approval: { type: "string" },
		"prepare-approval": { type: "boolean" },
		reviewed: { type: "string" },
		"reviewed-contracts": { type: "string" },
	},
});

type ReviewedDecision = {
	source: string;
	decision: "match" | "new_historical_customer" | "undecided";
	target: string | null;
};

type SourceOrder = Prisma.InputJsonObject & {
	id: string;
	customer_id: string;
	sales_order_number: string;
	sales_user_id: string | null;
	merchandiser_user_id: string | null;
	currency: string;
	total_amount: string;
	base_currency: string;
	exchange_rate: string | null;
	status: string;
};
type SourceCustomer = {
	id: string;
	name: string;
	legalName: string | null;
	englishName: string | null;
	shortName: string | null;
	countryCode: string | null;
	website: string | null;
	email: string | null;
	phone: string | null;
	address: string | null;
	city: string | null;
};
type SourceItem = Prisma.InputJsonObject & {
	id: string;
	sales_order_id: string;
	product_name: string;
	quantity: string;
	unit_price: string;
	amount: string;
};
type SourceLinked = Prisma.InputJsonObject & {
	id: string;
	sales_order_id: string | null;
};
type SourceMember = {
	id: string;
	displayName: string | null;
	staffCode: string | null;
	email: string | null;
	active: boolean;
};
type CustomerMatch = {
	source: string;
	decision: string;
	target: string | null;
	emptyFields: string[];
	conflictFields: string[];
};
type MemberMatch = {
	source: string;
	target: string | null;
	status: string;
	inactive: boolean;
};

class ImportError extends Error {}

type CustomerField = (typeof customerFields)[number];
type CustomerPatch = {
	targetRef: string;
	field: CustomerField;
	original: null | string;
	valueSha256: string;
};
type ApprovalPlan = {
	contractSourceIdsSha256: string;
	contractParentsSha256: string;
	archiveSourceIdsSha256: string;
	archiveProjectionSha256: string;
	customerPatches: CustomerPatch[];
};
type Approval = {
	snapshotSha256: string;
	contractContentMd5: string;
	read: Record<string, number>;
	planned: Record<string, number>;
	exceptions: Record<string, number>;
	differences: { table: string; reason: string }[];
	approvalPlan: ApprovalPlan;
	reviewedSha256?: string | null;
	keptOrders?: number;
};

function digest(value: string) {
	return createHash("sha256").update(value).digest("hex");
}

function reference(id: string) {
	return digest(id).slice(0, 12);
}

function makeApprovalPlan(
	contracts: { legacySourceId?: string | null; companyId: string }[],
	parents: {
		fumengLegacyId?: string | null;
		name: string;
		shortName?: string | null;
		countryCode?: string | null;
	}[],
	customerPatches: CustomerPatch[],
): ApprovalPlan {
	const bindings = contracts
		.map(
			({ legacySourceId, companyId }) =>
				[legacySourceId ?? "", companyId] as const,
		)
		.sort(([left], [right]) => left.localeCompare(right));
	const archives = parents
		.map(({ fumengLegacyId, name, shortName, countryCode }) => ({
			id: fumengLegacyId ?? "",
			name,
			shortName: shortName ?? null,
			countryCode: countryCode ?? null,
		}))
		.sort((left, right) => left.id.localeCompare(right.id));
	return {
		contractSourceIdsSha256: digest(JSON.stringify(bindings.map(([id]) => id))),
		contractParentsSha256: digest(JSON.stringify(bindings)),
		archiveSourceIdsSha256: digest(
			JSON.stringify(archives.map(({ id }) => id)),
		),
		archiveProjectionSha256: digest(JSON.stringify(archives)),
		customerPatches: [...customerPatches].sort((left, right) =>
			`${left.targetRef}|${left.field}`.localeCompare(
				`${right.targetRef}|${right.field}`,
			),
		),
	};
}

function equalsEvidence(current: unknown, approved: unknown) {
	return isDeepStrictEqual(JSON.parse(JSON.stringify(current)), approved);
}

async function readApproval(file: string, reviewedSha256: string | null) {
	const expected: Approval = JSON.parse(await readFile(file, "utf8"));
	const plan = expected.approvalPlan;
	if (reviewedSha256) {
		if (
			expected.snapshotSha256 !== approvedSnapshot ||
			expected.reviewedSha256 !== reviewedSha256 ||
			!plan ||
			!Array.isArray(plan.customerPatches) ||
			plan.customerPatches.length ||
			!Array.isArray(expected.differences)
		)
			throw new ImportError("M3 复核补导审批凭据不符");
		return expected;
	}
	if (
		expected.snapshotSha256 !== approvedSnapshot ||
		expected.contractContentMd5 !== approvedContractContent ||
		plan?.contractSourceIdsSha256 !== approvedContractIds ||
		plan.contractParentsSha256 !== approvedContractParents ||
		plan.archiveSourceIdsSha256 !== approvedArchiveIds ||
		plan.archiveProjectionSha256 !== approvedArchives ||
		!Array.isArray(plan.customerPatches) ||
		digest(JSON.stringify(plan.customerPatches)) !== approvedCustomerPatches ||
		!Array.isArray(expected.differences)
	)
		throw new ImportError("M3 正式导入审批凭据不符");
	return expected;
}

async function verifyContractContent(
	db: Pick<PrismaClient, "$queryRaw">,
	expected: string,
) {
	const [proof] = await db.$queryRaw<{ digest: string | null }[]>`
		SELECT md5(string_agg(to_jsonb(s)::text, ',' ORDER BY id)) AS digest
		FROM "salesOrder" s WHERE "legacySource"='FUMENG'
	`;
	if (proof?.digest !== expected)
		throw new ImportError("正式库历史合同完整内容与验收摘要不符");
	return proof.digest;
}

function load<T>(name: string): Promise<T> {
	return readFile(join(staging, name), "utf8").then(JSON.parse);
}

function uniqueBy<T>(rows: T[], key: (row: T) => string) {
	const entries = new Map(rows.map((row) => [key(row), row]));
	if (entries.size !== rows.length)
		throw new ImportError("历史来源存在重复标识");
	return entries;
}

function indexed<T>(rows: T[], key: (row: T) => string | null) {
	const entries = new Map<string, T[]>();
	for (const row of rows) {
		const value = key(row);
		if (!value) continue;
		const group = entries.get(value) ?? [];
		group.push(row);
		entries.set(value, group);
	}
	return entries;
}

function text(value: unknown) {
	return typeof value === "string" && value.trim() ? value : null;
}

function normalized(value: unknown) {
	return text(value)?.normalize("NFKC").trim().toLowerCase() ?? "";
}

function date(value: unknown) {
	const raw = text(value);
	if (!raw) return undefined;
	const parsed = new Date(raw);
	if (!Number.isFinite(parsed.getTime()))
		throw new ImportError("历史单据日期无效");
	return parsed;
}

function timestamp(value: unknown) {
	const parsed = date(value);
	if (!parsed) throw new ImportError("历史单据缺少原始时间");
	return parsed;
}

function decimal(value: string, precision: number, scale: number) {
	const parsed = new Prisma.Decimal(value);
	return parsed.isFinite() &&
		parsed.decimalPlaces() <= scale &&
		parsed.abs().lt(new Prisma.Decimal(10).pow(precision - scale))
		? parsed
		: null;
}

async function verifyArchive() {
	const expected = await load<{ sha256: string; beforeAfterEqual: boolean }>(
		"M0/cloud-capture.json",
	);
	const hash = createHash("sha256");
	for await (const chunk of createReadStream(
		join(staging, "snapshot/fumeng-cloud-20261121.dump"),
	))
		hash.update(chunk);
	const actual = hash.digest("hex");
	if (expected.beforeAfterEqual !== true || actual !== expected.sha256)
		throw new ImportError("M0 快照校验失败");
	return actual;
}

async function readSnapshot(source: PrismaClient) {
	return source.$transaction(
		async (tx) => {
			const [identity] = await tx.$queryRaw<
				{ database: string; readonly: string }[]
			>`
			SELECT current_database() AS database, current_setting('transaction_read_only') AS readonly
		`;
			if (identity?.database !== snapshotDatabase || identity.readonly !== "on")
				throw new ImportError("孚盟只读快照身份不符");
			const [organization] = await tx.$queryRaw<
				{ organizations: number; foreignOrders: number }[]
			>`
			SELECT (SELECT count(DISTINCT organization_id)::int FROM sales_orders) AS organizations,
				(SELECT count(*)::int FROM purchase_orders p WHERE NOT EXISTS
					(SELECT FROM sales_orders s WHERE s.organization_id=p.organization_id)) AS "foreignOrders"
		`;
			if (organization?.organizations !== 1 || organization.foreignOrders !== 0)
				throw new ImportError("历史单据工作区身份不符");
			const orders = await tx.$queryRaw<{ row: SourceOrder }[]>`
			SELECT to_jsonb(s) || jsonb_build_object(
				'exchange_rate', exchange_rate::text, 'subtotal', subtotal::text, 'discount_rate', discount_rate::text,
				'discount_amount', discount_amount::text, 'tax_rate', tax_rate::text, 'tax_amount', tax_amount::text,
				'total_amount', total_amount::text, 'base_total_amount', base_total_amount::text,
				'commission', commission::text, 'total_quantity', total_quantity::text) AS row
			FROM sales_orders s ORDER BY id
		`;
			const customers = await tx.$queryRaw<SourceCustomer[]>`
			SELECT DISTINCT c.id::text, company_name AS name, legal_name AS "legalName",
				english_name AS "englishName", short_name AS "shortName", country_code AS "countryCode",
				website, email, phone, address, city
			FROM customers c JOIN sales_orders s ON s.customer_id=c.id
			WHERE c.deleted_at IS NULL ORDER BY c.id::text
		`;
			const members = await tx.$queryRaw<SourceMember[]>`
			SELECT m.user_id::text AS id, p.display_name AS "displayName", m.staff_code AS "staffCode", a.email::text,
				(m.deleted_at IS NULL AND m.status::text='active') AS active
			FROM organization_members m LEFT JOIN profiles p ON p.id=m.user_id
			LEFT JOIN auth.users a ON a.id=m.user_id ORDER BY m.id
		`;
			const lines = await tx.$queryRaw<{ row: SourceItem }[]>`
			SELECT to_jsonb(i) || jsonb_build_object(
				'quantity', quantity::text, 'unit_price', unit_price::text, 'amount', amount::text,
				'cost_amount', cost_amount::text, 'units_per_carton', units_per_carton::text,
				'volume_per_carton', volume_per_carton::text, 'gross_weight_per_carton', gross_weight_per_carton::text,
				'net_weight_per_carton', net_weight_per_carton::text) AS row
			FROM sales_order_items i ORDER BY sales_order_id, line_no, id
		`;
			const milestones = await tx.$queryRaw<{ row: SourceLinked }[]>`
			SELECT to_jsonb(m) AS row FROM order_milestones m ORDER BY sort_order,id
		`;
			const approvals = await tx.$queryRaw<{ row: SourceLinked }[]>`
			SELECT to_jsonb(a) || jsonb_build_object('id',id::text) AS row FROM sales_order_approval_events a ORDER BY id
		`;
			const statuses = await tx.$queryRaw<{ row: SourceLinked }[]>`
			SELECT to_jsonb(s) || jsonb_build_object('id',id::text) AS row FROM sales_order_status_history s ORDER BY id
		`;
			const purchases = await tx.$queryRaw<
				{ id: string; number: string; deleted: boolean }[]
			>`
			SELECT id::text, po_number AS number, deleted_at IS NOT NULL AS deleted FROM purchase_orders ORDER BY id
		`;
			const purchaseLines = await tx.$queryRaw<
				{ id: string; parent: string }[]
			>`
			SELECT id::text, purchase_order_id::text AS parent FROM purchase_order_items ORDER BY id
		`;
			return {
				orders: orders.map(({ row }) => row),
				customers,
				members,
				lines: lines.map(({ row }) => row),
				milestones: milestones.map(({ row }) => row),
				approvals: approvals.map(({ row }) => row),
				statuses: statuses.map(({ row }) => row),
				purchases,
				purchaseLines,
			};
		},
		{ isolationLevel: "RepeatableRead", timeout: 30_000 },
	);
}

const customerFields = [
	"shortName",
	"countryCode",
	"website",
	"email",
	"phone",
	"address",
	"city",
] as const;

function businessDomains(customer: {
	domain?: string | null;
	website: string | null;
	email: string | null;
}) {
	return new Set(
		[
			customer.domain,
			customer.website,
			domainFromEmail(customer.email),
		].flatMap((value) => {
			const domain = normalizeDomain(value);
			return domain &&
				domainFromEmail(`history@${domain}`) &&
				![
					"126.com",
					"sina.com",
					"yeah.net",
					"aliyun.com",
					"foxmail.com",
					"yahoo.fr",
				].includes(domain)
				? [domain]
				: [];
		}),
	);
}

function nameKey(value: unknown) {
	return normalized(value).replace(/[^\p{L}\p{N}]/gu, "");
}

function actorSnapshot(id: unknown, members: Map<string, SourceMember>) {
	const sourceId = text(id);
	const member = sourceId ? members.get(sourceId) : undefined;
	return {
		sourceId,
		name: member?.displayName ?? null,
		staffCode: member?.staffCode ?? null,
	};
}

function statusOf(value: string) {
	if (value === "approved") return "CONFIRMED";
	if (value === "draft") return "DRAFT";
	return null;
}

function milestoneStatus(value: unknown) {
	const status = normalized(value).toUpperCase();
	if (
		status === "PENDING" ||
		status === "IN_PROGRESS" ||
		status === "COMPLETED" ||
		status === "CANCELLED"
	)
		return status;
	return null;
}

async function run() {
	const destination = new URL(process.env.DATABASE_URL ?? "");
	const production = values.target === productionDatabase;
	const targetDatabase = production ? productionDatabase : previewDatabase;
	if (
		values.target !== targetDatabase ||
		destination.hostname !== "127.0.0.1" ||
		destination.port !== (production ? "55440" : "55442") ||
		destination.pathname !== `/${targetDatabase}` ||
		!["postgres:", "postgresql:"].includes(destination.protocol) ||
		destination.hash ||
		[...destination.searchParams].some(
			([key, value]) => key !== "schema" || value !== "public",
		) ||
		!values.report ||
		(production && !values.approval) ||
		(values["prepare-approval"] && (production || values.apply))
	) {
		throw new ImportError("M3 导入要求明确的本机库、报告路径及正式库审批凭据");
	}
	if (existsSync(values.report))
		throw new ImportError("导入报告已存在，请选择新路径");

	const reviewedText = values.reviewed
		? await readFile(values.reviewed, "utf8")
		: null;
	const contractsText = values["reviewed-contracts"]
		? await readFile(values["reviewed-contracts"], "utf8")
		: null;
	if (contractsText && !reviewedText)
		throw new ImportError("复核合同清单需要同时提供客户复核决定");
	const reviewedContracts = new Map<string, string>(
		contractsText
			? (
					JSON.parse(contractsText).contracts as { id: string; basis: string }[]
				).map((row) => [row.id, row.basis])
			: [],
	);
	if (
		[...reviewedContracts].some(
			([id, basis]) => !/^[0-9a-f-]{36}$/.test(id) || !basis,
		)
	)
		throw new ImportError("复核合同清单格式不符");
	const reviewedSha256 = reviewedText
		? digest(contractsText ? `${reviewedText}\n${contractsText}` : reviewedText)
		: null;
	const reviewed: ReviewedDecision[] = reviewedText
		? JSON.parse(reviewedText).decisions
		: [];
	if (
		reviewedText &&
		(!Array.isArray(reviewed) ||
			reviewed.some(
				(row) =>
					!/^[a-f0-9]{12}$/.test(row.source) ||
					!["match", "new_historical_customer", "undecided"].includes(
						row.decision,
					) ||
					(row.decision === "match") !== Boolean(row.target),
			))
	)
		throw new ImportError("复核决定文件格式不符");
	const expected =
		production && values.approval
			? await readApproval(values.approval, reviewedSha256)
			: null;
	const snapshot = production
		? new URL(`postgresql://postgres@127.0.0.1:55442/${snapshotDatabase}`)
		: new URL(destination);
	if (production) {
		const password = readFileSync(0, "utf8").trim();
		if (!/^[a-f0-9]{64}$/.test(password))
			throw new ImportError("需要本机快照服务凭据");
		snapshot.password = password;
	}
	snapshot.pathname = `/${snapshotDatabase}`;
	snapshot.searchParams.set("options", "-c default_transaction_read_only=on");
	if (!values.apply)
		destination.searchParams.set(
			"options",
			"-c default_transaction_read_only=on",
		);
	const archiveHash = await verifyArchive();
	if (production && archiveHash !== approvedSnapshot)
		throw new ImportError("正式导入 M0 快照校验值不符");
	const source = new PrismaClient({
		adapter: new PrismaPg({ connectionString: snapshot.href }),
	});
	const target = new PrismaClient({
		adapter: new PrismaPg({ connectionString: destination.href }),
	});
	try {
		const [identity] = await target.$queryRaw<
			{ database: string; readonly: string }[]
		>`SELECT current_database() AS database, current_setting('transaction_read_only') AS readonly`;
		if (
			identity?.database !== targetDatabase ||
			identity.readonly !== (values.apply ? "off" : "on")
		)
			throw new ImportError("导入目标身份或只读状态不符");
		const [
			records,
			lineage,
			customerMatches,
			memberMatches,
			activeMembers,
			currentCompanies,
			priorOrders,
			priorCompanies,
		] = await Promise.all([
			readSnapshot(source),
			load<{ sales_orders: { id: string; result: string }[] }>(
				"M1/lineage.json",
			),
			load<CustomerMatch[]>("M1/customer-match.json"),
			load<MemberMatch[]>("M1/member-match.json"),
			target.member.findMany({
				where: { organization: { slug: "pangoo" }, user: { disabledAt: null } },
				select: { user: { select: { id: true, email: true } } },
			}),
			target.company.findMany({
				where: { fumengLegacyId: null, recycleEntry: { is: null } },
				select: {
					id: true,
					name: true,
					domain: true,
					shortName: true,
					countryCode: true,
					website: true,
					email: true,
					phone: true,
					address: true,
					city: true,
				},
			}),
			target.salesOrder.findMany({
				where: { legacySource: legacy },
				select: {
					id: true,
					orderNumber: true,
					companyId: true,
					legacySourceId: true,
					legacyNumber: true,
				},
			}),
			target.company.findMany({
				where: { fumengLegacyId: { not: null } },
				select: {
					id: true,
					fumengLegacyId: true,
					name: true,
					shortName: true,
					countryCode: true,
				},
			}),
		]);
		const replay =
			!reviewedSha256 &&
			production &&
			(priorOrders.length > 0 || priorCompanies.length > 0);
		if (replay && (priorOrders.length !== 489 || priorCompanies.length !== 259))
			throw new ImportError("正式库的历史范围部分占用，需先复核");
		if (
			reviewedSha256 &&
			(priorOrders.length < 489 || priorCompanies.length < 259)
		)
			throw new ImportError("复核补导需要已完成首轮 M3 导入的数据库");
		if (
			values["prepare-approval"] &&
			(reviewedSha256 || priorOrders.length || priorCompanies.length)
		)
			throw new ImportError("生成审批计划需要尚未导入 M3 的独立验收副本");
		const lineages = uniqueBy(lineage.sales_orders, (row) => row.id);
		const customerDecisions = uniqueBy(customerMatches, (row) => row.source);
		for (const row of uniqueBy(reviewed, (item) => item.source).values()) {
			const original = customerDecisions.get(row.source);
			if (!original) throw new ImportError("复核决定指向未知的孚盟客户");
			if (row.decision === "undecided") continue;
			customerDecisions.set(row.source, {
				...original,
				decision:
					row.decision === "match" ? "reviewed" : "new_historical_customer",
				target: row.target ? reference(row.target) : null,
				emptyFields: [],
				conflictFields: [],
			});
		}
		const targetCustomers = uniqueBy(currentCompanies, (row) =>
			reference(row.id),
		);
		const memberDecisions = uniqueBy(memberMatches, (row) => row.source);
		const targetMembers = uniqueBy(
			activeMembers.map(({ user }) => user),
			(row) => reference(row.id),
		);
		const sourceMembers = uniqueBy(records.members, (row) => row.id);
		const sourceCustomers = uniqueBy(records.customers, (row) => row.id);
		const foundOrders = uniqueBy(
			priorOrders,
			(row) => row.legacySourceId ?? "",
		);
		const foundCompanies = uniqueBy(
			priorCompanies,
			(row) => row.fumengLegacyId ?? "",
		);
		const linkedLines = indexed(
			records.lines.filter((row) => !row.deleted_at),
			(row) => row.sales_order_id,
		);
		const resolvedCustomers = new Map<string, string>();
		const companyInserts = new Map<string, Prisma.CompanyCreateManyInput>();
		const customerEdits = new Map<
			string,
			{
				id: string;
				field: (typeof customerFields)[number];
				value: string;
				original: null | string;
			}
		>();
		const orderInserts: Prisma.SalesOrderCreateManyInput[] = [];
		const itemInserts: Prisma.SalesOrderItemCreateManyInput[] = [];
		const milestoneInserts: Prisma.SalesOrderMilestoneCreateManyInput[] = [];
		const approvalInserts: Prisma.SalesOrderApprovalEventCreateManyInput[] = [];
		const statusInserts: Prisma.SalesOrderStatusHistoryCreateManyInput[] = [];
		const importedOrderIds = new Set<string>();
		const differences: {
			table: string;
			ref: string;
			number?: string;
			reason: string;
			field?: string;
		}[] = [];
		const exceptions = {
			noSavedLines: 0,
			ownerUnassigned: 0,
			hasOriginalCnyRate: 0,
			noCnyRate: 0,
		};
		let keptOrders = 0;

		const mappedActor = (input: unknown) => {
			const id = text(input);
			const current = id ? sourceMembers.get(id) : undefined;
			const match = id ? memberDecisions.get(reference(id)) : undefined;
			const oldEmail = normalized(current?.email);
			if (
				!current?.active ||
				match?.status !== "exact-email" ||
				match.inactive ||
				!match.target ||
				!oldEmail
			)
				return null;
			const candidate = targetMembers.get(match.target);
			return candidate && normalized(candidate.email) === oldEmail
				? candidate.id
				: null;
		};
		const note = (
			table: string,
			id: string,
			reason: string,
			number?: string,
			field?: string,
		) => {
			differences.push({ table, ref: reference(id), number, reason, field });
		};

		for (const row of records.orders) {
			const proof = lineages.get(row.id)?.result;
			const customer = sourceCustomers.get(row.customer_id);
			const decision = customerDecisions.get(reference(row.customer_id));
			const amount = decimal(row.total_amount, 14, 2);
			const status = statusOf(row.status);
			const prior = foundOrders.get(row.id);
			const number = row.sales_order_number;
			if (prior) {
				if (
					prior.id !== `fumeng-sales-order-${row.id}` ||
					prior.orderNumber !== `FUMENG-${row.id}` ||
					prior.legacyNumber !== number
				)
					throw new ImportError("历史合同既有绑定不符");
				resolvedCustomers.set(row.customer_id, prior.companyId);
				importedOrderIds.add(row.id);
				keptOrders++;
				continue;
			}
			const reviewedContract = reviewedContracts.get(row.id);
			if (
				row.deleted_at ||
				!proof ||
				(!acceptedLineage.has(proof) && !reviewedContract)
			) {
				note("sales_orders", row.id, proof ?? "missing-order-lineage", number);
				continue;
			}
			if (
				!customer ||
				!decision ||
				!["automatic", "reviewed", "new_historical_customer"].includes(
					decision.decision,
				)
			) {
				note(
					"sales_orders",
					row.id,
					decision?.decision ?? "missing-customer",
					number,
				);
				continue;
			}
			if (
				!amount ||
				!status ||
				!/^[A-Z]{3}$/.test(row.currency) ||
				!text(number)
			) {
				note("sales_orders", row.id, "invalid-order-header", number);
				continue;
			}
			let companyId = resolvedCustomers.get(customer.id);
			if (!companyId && decision.decision === "reviewed") {
				const match = decision.target
					? targetCustomers.get(decision.target)
					: undefined;
				if (!match) {
					note("sales_orders", row.id, "reviewed-customer-missing", number);
					continue;
				}
				companyId = match.id;
			}
			if (!companyId && decision.decision === "automatic") {
				const match = decision.target
					? targetCustomers.get(decision.target)
					: undefined;
				const sameName =
					match &&
					[customer.name, customer.legalName, customer.englishName].some(
						(item) => nameKey(item) === nameKey(match.name),
					);
				const sameDomain =
					match &&
					[...businessDomains(customer)].some((domain) =>
						businessDomains(match).has(domain),
					);
				const countryMatches =
					!normalized(customer.countryCode) ||
					!normalized(match?.countryCode) ||
					normalized(customer.countryCode) === normalized(match?.countryCode);
				if (!match || !sameName || !sameDomain || !countryMatches) {
					note(
						"sales_orders",
						row.id,
						"strong-customer-match-no-longer-verified",
						number,
					);
					continue;
				}
				companyId = match.id;
				for (const field of customerFields) {
					const value = customer[field]?.trim();
					if (!value || normalized(value) === normalized(match[field]))
						continue;
					if (
						!decision.emptyFields.includes(field) ||
						decision.conflictFields.includes(field) ||
						(match[field] !== null && match[field] !== "")
					) {
						note(
							"customers",
							customer.id,
							"existing-field-preserved",
							undefined,
							field,
						);
						continue;
					}
					const key = `${match.id}:${field}`;
					const edit = customerEdits.get(key);
					if (edit && edit.value !== value)
						throw new ImportError("同一个空字段收到不同来源值");
					customerEdits.set(key, {
						id: match.id,
						field,
						value,
						original: match[field],
					});
				}
			}
			if (!companyId) {
				const id = `fumeng-customer-${customer.id}`;
				const existing = foundCompanies.get(customer.id);
				if (existing && existing.id !== id)
					throw new ImportError("历史客户既有绑定不符");
				companyId = id;
				if (!existing)
					companyInserts.set(id, {
						id,
						name: customer.name,
						shortName: customer.shortName,
						countryCode: customer.countryCode,
						fumengLegacyId: customer.id,
						source: "IMPORT",
						enrichmentStatus: "SKIPPED",
					});
			}
			resolvedCustomers.set(customer.id, companyId);
			const owner = mappedActor(row.sales_user_id);
			const hasLines = (linkedLines.get(row.id)?.length ?? 0) > 0;
			const completionDate = date(row.factory_completion_date);
			const estimatedDelivery = date(row.expected_delivery_date);
			const rate =
				row.base_currency === "CNY" && row.exchange_rate
					? new Prisma.Decimal(row.exchange_rate).times(100)
					: null;
			const cnyRate = rate?.isPositive()
				? decimal(rate.toFixed(), 14, 4)
				: null;
			const incoterm = normalized(row.incoterm).toUpperCase();
			const orderId = `fumeng-sales-order-${row.id}`;
			const record = {
				id: orderId,
				orderNumber: `FUMENG-${row.id}`,
				companyId,
				status,
				legacySource: legacy,
				legacySourceId: row.id,
				legacyNumber: number,
				legacyOwnerId: owner,
				orderDate: date(row.order_date),
				currency: row.currency,
				totalAmount: amount,
				exchangeRate: cnyRate,
				incoterm: incotermOf(incoterm),
				paymentTerms: text(row.payment_terms),
				packingRequirements: text(row.packaging_requirements),
				deliveryTerms: text(row.delivery_terms),
				portOfLoading: text(row.port_of_loading),
				portOfDischarge: text(row.port_of_discharge),
				expectedCompletionDate: completionDate,
				expectedDeliveryDate: estimatedDelivery,
				notes: text(row.notes),
				createdAt: timestamp(row.created_at),
				updatedAt: timestamp(row.updated_at),
				legacyPayload: {
					...row,
					lineage: proof,
					...(reviewedContract && !acceptedLineage.has(proof)
						? { review: reviewedContract }
						: {}),
					missingItems: !hasLines,
					ownerUnassigned: !owner,
					owner: actorSnapshot(row.sales_user_id, sourceMembers),
					merchandiser: actorSnapshot(row.merchandiser_user_id, sourceMembers),
					creator: actorSnapshot(row.created_by, sourceMembers),
					updater: actorSnapshot(row.updated_by, sourceMembers),
				},
			} satisfies Prisma.SalesOrderCreateManyInput;
			orderInserts.push(record);
			importedOrderIds.add(row.id);
			exceptions.noSavedLines += Number(!hasLines);
			exceptions.ownerUnassigned += Number(!owner);
			exceptions.hasOriginalCnyRate += Number(Boolean(cnyRate));
			exceptions.noCnyRate += Number(!cnyRate);

			for (const line of linkedLines.get(row.id) ?? []) {
				const quantity = decimal(line.quantity, 18, 4);
				const price = decimal(line.unit_price, 18, 6);
				const lineTotal = decimal(line.amount, 18, 4);
				if (!quantity || !price || !lineTotal || !text(line.product_name)) {
					note("sales_order_items", line.id, "invalid-line-values", number);
					continue;
				}
				if (line.product_id)
					note(
						"sales_order_items",
						line.id,
						"catalog-binding-unverified",
						number,
						"product_id",
					);
				itemInserts.push({
					id: `fumeng-sales-item-${line.id}`,
					orderId,
					productName: line.product_name,
					description: line.product_name,
					specification: text(line.specification),
					unit: text(line.unit),
					notes: text(line.notes),
					quantity,
					unitPrice: price,
					totalPrice: lineTotal,
					createdAt: timestamp(line.created_at),
					legacySourceId: line.id,
					legacyPayload: line,
				});
			}
		}
		const plannedOrderSources = new Set(
			orderInserts.flatMap((row) =>
				row.legacySourceId ? [row.legacySourceId] : [],
			),
		);
		for (const line of records.lines) {
			if (line.deleted_at || !importedOrderIds.has(line.sales_order_id)) {
				note(
					"sales_order_items",
					line.id,
					line.deleted_at ? "soft-deleted" : "parent-contract-not-imported",
				);
			}
		}
		for (const row of records.milestones) {
			if (
				row.deleted_at ||
				!row.sales_order_id ||
				!importedOrderIds.has(row.sales_order_id)
			) {
				note(
					"order_milestones",
					row.id,
					row.deleted_at ? "soft-deleted" : "parent-order-not-imported",
				);
				continue;
			}
			if (!plannedOrderSources.has(row.sales_order_id)) continue;
			const status = milestoneStatus(row.status);
			const code = text(row.milestone_code);
			const name = text(row.name);
			const sortOrder = row.sort_order;
			if (!status || !code || !name || typeof sortOrder !== "number") {
				note("order_milestones", row.id, "unmapped-milestone");
				continue;
			}
			milestoneInserts.push({
				id: `fumeng-sales-milestone-${row.id}`,
				orderId: `fumeng-sales-order-${row.sales_order_id}`,
				code,
				name,
				sortOrder,
				status,
				ownerId: mappedActor(row.owner_user_id),
				plannedDate: date(row.planned_date),
				actualDate: date(row.actual_date),
				dueDate: date(row.due_date),
				note: text(row.note),
				legacySourceId: row.id,
				legacyPayload: {
					source: row,
					owner: actorSnapshot(row.owner_user_id, sourceMembers),
				},
				createdAt: timestamp(row.created_at),
				updatedAt: timestamp(row.updated_at),
			});
		}
		for (const row of records.approvals) {
			const event = text(row.event);
			if (
				!row.sales_order_id ||
				!importedOrderIds.has(row.sales_order_id) ||
				!event ||
				typeof row.round !== "number"
			) {
				note(
					"sales_order_approval_events",
					row.id,
					"parent-order-not-imported-or-event-unmapped",
				);
				continue;
			}
			if (!plannedOrderSources.has(row.sales_order_id)) continue;
			approvalInserts.push({
				id: `fumeng-sales-approval-${row.id}`,
				orderId: `fumeng-sales-order-${row.sales_order_id}`,
				event,
				round: row.round,
				actorId: mappedActor(row.actor_user_id),
				reviewerId: mappedActor(row.target_user_id),
				comment: text(row.comment),
				overrideReason: text(row.override_reason),
				legacySourceId: row.id,
				createdAt: timestamp(row.created_at),
				legacyPayload: {
					source: row,
					actor: actorSnapshot(row.actor_user_id, sourceMembers),
					reviewer: actorSnapshot(row.target_user_id, sourceMembers),
				},
			});
		}
		for (const row of records.statuses) {
			const status = text(row.to_status);
			if (
				!row.sales_order_id ||
				!importedOrderIds.has(row.sales_order_id) ||
				!status
			) {
				note(
					"sales_order_status_history",
					row.id,
					"parent-order-not-imported-or-status-unmapped",
				);
				continue;
			}
			if (!plannedOrderSources.has(row.sales_order_id)) continue;
			statusInserts.push({
				id: `fumeng-sales-status-${row.id}`,
				orderId: `fumeng-sales-order-${row.sales_order_id}`,
				fromStatus: text(row.from_status),
				toStatus: status,
				actorId: mappedActor(row.changed_by),
				note: text(row.note),
				legacySourceId: row.id,
				legacyPayload: {
					source: row,
					actor: actorSnapshot(row.changed_by, sourceMembers),
				},
				createdAt: timestamp(row.changed_at),
			});
		}
		for (const row of records.purchases) {
			note(
				"purchase_orders",
				row.id,
				row.deleted ? "soft-deleted" : "fumeng-origin-unconfirmed",
				row.number,
			);
		}
		for (const row of records.purchaseLines) {
			note(
				"purchase_order_items",
				row.id,
				"parent-purchase-order-not-imported",
			);
		}

		const read = {
			contracts: records.orders.length,
			contractItems: records.lines.length,
			milestones: records.milestones.length,
			approvalEvents: records.approvals.length,
			statusEvents: records.statuses.length,
			purchaseOrders: records.purchases.length,
			purchaseItems: records.purchaseLines.length,
		};
		const planned = {
			customers: companyInserts.size,
			filledCustomerFields: customerEdits.size,
			contracts: orderInserts.length,
			contractItems: itemInserts.length,
			milestones: milestoneInserts.length,
			approvalEvents: approvalInserts.length,
			statusEvents: statusInserts.length,
			purchaseOrders: 0,
			purchaseItems: 0,
		};
		const written: typeof planned = {
			customers: 0,
			filledCustomerFields: 0,
			contracts: 0,
			contractItems: 0,
			milestones: 0,
			approvalEvents: 0,
			statusEvents: 0,
			purchaseOrders: 0,
			purchaseItems: 0,
		};
		const patches = [...customerEdits.values()].map(
			({ id, field, value, original }) => ({
				targetRef: reference(id),
				field,
				original,
				valueSha256: digest(value),
			}),
		);
		const approvalPlan = makeApprovalPlan(
			replay ? priorOrders : orderInserts,
			replay ? priorCompanies : [...companyInserts.values()],
			replay && expected ? expected.approvalPlan.customerPatches : patches,
		);
		let contractContentMd5: string | null = null;
		if (expected && reviewedSha256) {
			if (
				!equalsEvidence(approvalPlan, expected.approvalPlan) ||
				!equalsEvidence(read, expected.read) ||
				!equalsEvidence(planned, expected.planned) ||
				!equalsEvidence(exceptions, expected.exceptions) ||
				!equalsEvidence(differences, expected.differences) ||
				keptOrders !== expected.keptOrders ||
				planned.filledCustomerFields
			)
				throw new ImportError(
					"复核补导的计划、差异或既有范围与 3312 审批报告不符",
				);
		} else if (expected) {
			if (
				!equalsEvidence(approvalPlan, expected.approvalPlan) ||
				!equalsEvidence(read, expected.read)
			)
				throw new ImportError(
					"正式导入的数据身份、归档关系或字段处理与审批计划不符",
				);
			if (replay) {
				const exclusions = expected.differences.filter(
					(row) =>
						row.table !== "customers" ||
						row.reason !== "existing-field-preserved",
				);
				if (
					keptOrders !== 489 ||
					Object.values(planned).some(Boolean) ||
					!priorCompanies.every(
						(row) => row.id === `fumeng-customer-${row.fumengLegacyId}`,
					) ||
					!equalsEvidence(differences, exclusions)
				)
					throw new ImportError("正式库历史复跑与已审批结果不符");
				for (const { targetRef, field, valueSha256 } of expected.approvalPlan
					.customerPatches) {
					const value = targetCustomers.get(targetRef)?.[field];
					if (typeof value !== "string" || digest(value) !== valueSha256)
						throw new ImportError("正式库已补客户字段与审批结果不符");
				}
				contractContentMd5 = await verifyContractContent(
					target,
					expected.contractContentMd5,
				);
			} else if (
				keptOrders !== 0 ||
				planned.contracts !== 489 ||
				planned.customers !== 259 ||
				planned.filledCustomerFields !== 5 ||
				planned.contractItems ||
				planned.milestones ||
				planned.approvalEvents ||
				planned.statusEvents ||
				planned.purchaseOrders ||
				planned.purchaseItems ||
				!equalsEvidence(planned, expected.planned) ||
				!equalsEvidence(exceptions, expected.exceptions) ||
				!equalsEvidence(differences, expected.differences)
			) {
				throw new ImportError("正式导入行数、差异或金额状态与审批计划不符");
			}
		}
		if (values.apply && Object.values(planned).some(Boolean)) {
			await target.$transaction(
				async (tx) => {
					if (production) {
						const archived = await tx.company.count({
							where: { fumengLegacyId: { not: null } },
						});
						const contracts = await tx.salesOrder.count({
							where: { legacySource: legacy },
						});
						if (
							reviewedSha256
								? archived !== priorCompanies.length ||
									contracts !== priorOrders.length
								: archived || contracts
						)
							throw new ImportError("正式库历史范围在写入前已变化");
						const archivedParents = new Set(
							[...foundCompanies.values()].map((row) => row.id),
						);
						const reusedArchives = new Set(
							orderInserts
								.map(({ companyId }) => companyId)
								.filter((id) => archivedParents.has(id)),
						);
						if (
							(await tx.company.count({
								where: {
									id: { in: [...reusedArchives] },
									fumengLegacyId: { not: null },
								},
							})) !== reusedArchives.size
						)
							throw new ImportError("既有历史客户在写入前已变化");
						const reused = new Set(
							orderInserts
								.map(({ companyId }) => companyId)
								.filter(
									(id) => !companyInserts.has(id) && !archivedParents.has(id),
								),
						);
						const currentParents = await tx.company.findMany({
							where: {
								id: { in: [...reused] },
								fumengLegacyId: null,
								recycleEntry: { is: null },
							},
							select: {
								id: true,
								name: true,
								domain: true,
								shortName: true,
								countryCode: true,
								website: true,
								email: true,
								phone: true,
								address: true,
								city: true,
							},
						});
						if (
							currentParents.length !== reused.size ||
							currentParents.some(
								(row) =>
									!isDeepStrictEqual(
										row,
										targetCustomers.get(reference(row.id)),
									),
							)
						)
							throw new ImportError("现有客户匹配依据在写入前已变化");
						const owners = Array.from(
							new Set(orderInserts.flatMap((row) => row.legacyOwnerId ?? [])),
						);
						const currentOwners = await tx.member.findMany({
							where: {
								organization: { slug: "pangoo" },
								userId: { in: owners },
								user: { disabledAt: null },
							},
							select: { user: { select: { id: true, email: true } } },
						});
						if (
							currentOwners.length !== owners.length ||
							currentOwners.some(
								({ user }) =>
									normalized(user.email) !==
									normalized(targetMembers.get(reference(user.id))?.email),
							)
						)
							throw new ImportError("历史负责人匹配依据在写入前已变化");
					}
					if (companyInserts.size)
						written.customers = (
							await tx.company.createMany({
								data: [...companyInserts.values()],
							})
						).count;
					for (const edit of customerEdits.values()) {
						written.filledCustomerFields += (
							await tx.company.updateMany({
								where: {
									id: edit.id,
									fumengLegacyId: null,
									recycleEntry: { is: null },
									[edit.field]: edit.original,
								},
								data: { [edit.field]: edit.value },
							})
						).count;
					}
					if (written.filledCustomerFields !== customerEdits.size)
						throw new ImportError("客户字段在预演后已变化");
					if (orderInserts.length)
						written.contracts = (
							await tx.salesOrder.createMany({ data: orderInserts })
						).count;
					if (itemInserts.length)
						written.contractItems = (
							await tx.salesOrderItem.createMany({ data: itemInserts })
						).count;
					if (milestoneInserts.length)
						written.milestones = (
							await tx.salesOrderMilestone.createMany({
								data: milestoneInserts,
							})
						).count;
					if (approvalInserts.length)
						written.approvalEvents = (
							await tx.salesOrderApprovalEvent.createMany({
								data: approvalInserts,
							})
						).count;
					if (statusInserts.length)
						written.statusEvents = (
							await tx.salesOrderStatusHistory.createMany({
								data: statusInserts,
							})
						).count;
					if (!isDeepStrictEqual(written, planned))
						throw new ImportError("实际写入与计划计数不符");
					if (reviewedSha256) {
						const [proof] = await tx.$queryRaw<{ digest: string | null }[]>`
							SELECT md5(string_agg(to_jsonb(s)::text, ',' ORDER BY id)) AS digest
							FROM "salesOrder" s WHERE "legacySource"='FUMENG'
						`;
						contractContentMd5 = proof?.digest ?? null;
						if (expected && contractContentMd5 !== expected.contractContentMd5)
							throw new ImportError(
								"正式库历史合同完整内容与 3312 补导结果不符",
							);
					} else if (expected)
						contractContentMd5 = await verifyContractContent(
							tx,
							expected.contractContentMd5,
						);
				},
				{ isolationLevel: "Serializable", timeout: 60_000 },
			);
		}
		if (reviewedSha256 && contractContentMd5 === null) {
			const [proof] = await target.$queryRaw<{ digest: string | null }[]>`
				SELECT md5(string_agg(to_jsonb(s)::text, ',' ORDER BY id)) AS digest
				FROM "salesOrder" s WHERE "legacySource"='FUMENG'
			`;
			contractContentMd5 = proof?.digest ?? null;
			if (
				expected &&
				!Object.values(planned).some(Boolean) &&
				contractContentMd5 !== expected.contractContentMd5
			)
				throw new ImportError("正式库历史合同完整内容与 3312 复跑结果不符");
		}
		const report = {
			mode: values.apply ? "apply" : "dry-run",
			target: targetDatabase,
			snapshotSha256: archiveHash,
			read,
			planned,
			written,
			keptOrders,
			exceptions,
			differences,
			approvalPlan,
			contractContentMd5,
			reviewedSha256,
		};
		await writeFile(values.report, `${JSON.stringify(report, null, 2)}\n`, {
			flag: "wx",
		});
		console.log(JSON.stringify({ ...report, differences: differences.length }));
	} finally {
		await Promise.all([source.$disconnect(), target.$disconnect()]);
	}
}

run().catch((error: unknown) => {
	if (error instanceof ImportError) console.error(error.message);
	else if (error instanceof Prisma.PrismaClientKnownRequestError)
		console.error(`导入数据库错误 ${error.code}`);
	else if (error instanceof Prisma.PrismaClientValidationError)
		console.error(
			`导入参数错误：${error.message
				.split("\n")
				.filter((line) =>
					/^(Argument|Unknown argument|Invalid value|Argument `)|is missing|Expected/.test(
						line,
					),
				)
				.slice(0, 6)
				.join(" | ")}`,
		);
	else
		console.error(
			`导入失败（${error instanceof Error ? error.name : "未知错误"}）`,
		);
	process.exitCode = 1;
});
