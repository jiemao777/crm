import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "../../src/generated/prisma/client";

const staging = fileURLToPath(
	new URL("../../../../.scratch/fumeng-merge/", import.meta.url),
);
const previewDatabase = "crm_pangoo_fumeng_20261121";
const productionDatabase = "crm_pangoo_dealb_20261110";
const snapshotDatabase = "fumeng_snapshot_20261121";
const approvedSnapshot =
	"6317729de333f24a2f2b15d44df2114f23f7ff622561c536b7506252f743e52d";
const legacy = "FUMENG";
const acceptedLineage = new Set([
	"export-number-and-fields",
	"explicit-migration-log",
]);
const { values } = parseArgs({
	options: {
		target: { type: "string" },
		report: { type: "string" },
		apply: { type: "boolean" },
		approval: { type: "string" },
		"reviewed-requests": { type: "string" },
	},
});

class ImportError extends Error {}

type SourceRequest = {
	id: string;
	request_number: string | null;
	supplier_id: string | null;
	apply_date: string | null;
	due_date: string | null;
	currency: string | null;
	amount: string | null;
	reason: string | null;
	payee: string | null;
	department: string | null;
	applicant_user_id: string | null;
	approver_user_id: string | null;
	owner_user_id: string | null;
	attachment_count: number | null;
	approval_status: string | null;
	workflow_step: string | null;
	notes: string | null;
	purchaser_name: string | null;
	contract_reference: string | null;
	created_at: string;
	updated_at: string;
	deleted_at: string | null;
};
type SourceLink = {
	id: string;
	payment_request_id: string;
	sales_order_id: string | null;
	deleted_at: string | null;
};
type SourcePayment = {
	id: string;
	purchase_order_id: string | null;
	payment_type: string | null;
	amount: string | null;
	currency: string | null;
	exchange_rate: string | null;
	base_amount: string | null;
	payment_date: string | null;
	payment_method: string | null;
	reference_number: string | null;
	notes: string | null;
	created_by: string | null;
	deleted_at: string | null;
};
type SourceMember = {
	id: string;
	displayName: string | null;
	staffCode: string | null;
	email: string | null;
	active: boolean;
};
type MemberMatch = {
	source: string;
	target: string | null;
	status: string;
	inactive: boolean;
};
type Difference = {
	table: string;
	ref: string;
	number?: string;
	reason: string;
};
type Planned = {
	requests: number;
	links: number;
	payments: number;
	ownerMapped: number;
};
type Report = {
	target: string;
	mode: "dry-run" | "apply";
	snapshotSha256: string;
	read: { requests: number; links: number; payments: number };
	planned: Planned;
	written: Planned;
	skippedExisting: number;
	planSha256: string;
	differences: Difference[];
	stored: Planned & { contentMd5: string };
	reviewedRequestsSha256?: string | null;
};

const digest = (value: string | Buffer) =>
	createHash("sha256").update(value).digest("hex");
const reference = (id: string) => digest(id).slice(0, 12);
const text = (value: unknown) =>
	typeof value === "string" && value.trim() ? value.trim() : null;
const normalized = (value: unknown) =>
	text(value)?.normalize("NFKC").toLowerCase() ?? "";
const day = (value: unknown) => {
	const raw = text(value);
	return raw ? new Date(`${raw.slice(0, 10)}T00:00:00.000Z`) : null;
};
const decimal = (value: unknown) => {
	const raw = text(value);
	return raw && /^-?\d+(\.\d+)?$/.test(raw) ? new Prisma.Decimal(raw) : null;
};

async function load<T>(name: string): Promise<T> {
	return JSON.parse(await readFile(join(staging, name), "utf8"));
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
	if (!expected.beforeAfterEqual || actual !== expected.sha256)
		throw new ImportError("M0 快照校验值不符");
	return actual;
}

async function readSnapshot(source: PrismaClient) {
	return source.$transaction(
		async (tx) => {
			const [identity] = await tx.$queryRaw<
				{ database: string; readonly: string; organizations: number }[]
			>`
				SELECT current_database() AS database, current_setting('transaction_read_only') AS readonly,
					(SELECT count(DISTINCT organization_id)::int FROM payment_requests) AS organizations
			`;
			if (
				identity?.database !== snapshotDatabase ||
				identity.readonly !== "on" ||
				identity.organizations !== 1
			)
				throw new ImportError("孚盟只读快照身份不符");
			const requests = await tx.$queryRaw<SourceRequest[]>`
				SELECT id::text, request_number, supplier_id::text, apply_date::text, due_date::text,
					btrim(currency) AS currency, amount::text, reason, payee, department,
					applicant_user_id::text, approver_user_id::text, owner_user_id::text, attachment_count,
					approval_status::text, workflow_step::text, notes, purchaser_name, contract_reference,
					created_at::text, updated_at::text, deleted_at::text
				FROM payment_requests ORDER BY id
			`;
			const links = await tx.$queryRaw<SourceLink[]>`
				SELECT id::text, payment_request_id::text, sales_order_id::text, deleted_at::text
				FROM payment_request_orders ORDER BY id
			`;
			const payments = await tx.$queryRaw<SourcePayment[]>`
				SELECT id::text, purchase_order_id::text, payment_type::text, amount::text, btrim(currency) AS currency,
					exchange_rate::text, base_amount::text, payment_date::text, payment_method, reference_number,
					notes, created_by::text, deleted_at::text
				FROM payment_records ORDER BY id
			`;
			const members = await tx.$queryRaw<SourceMember[]>`
				SELECT m.user_id::text AS id, p.display_name AS "displayName", m.staff_code AS "staffCode", a.email::text,
					(m.deleted_at IS NULL AND m.status::text='active') AS active
				FROM organization_members m LEFT JOIN profiles p ON p.id=m.user_id
				LEFT JOIN auth.users a ON a.id=m.user_id ORDER BY m.id
			`;
			return { requests, links, payments, members };
		},
		{ isolationLevel: "RepeatableRead", timeout: 60_000 },
	);
}

async function storedScope(db: Pick<PrismaClient, "$queryRaw">) {
	const [scope] = await db.$queryRaw<(Planned & { contentMd5: string })[]>`
		SELECT
			(SELECT count(*)::int FROM "paymentRequest" WHERE "legacySource"='FUMENG') AS requests,
			(SELECT count(*)::int FROM "paymentRequestOrder" o JOIN "paymentRequest" r ON r.id=o."paymentRequestId" WHERE r."legacySource"='FUMENG') AS links,
			(SELECT count(*)::int FROM "supplierPayment" WHERE "legacySource"='FUMENG') AS payments,
			(SELECT count(*)::int FROM "paymentRequest" WHERE "legacySource"='FUMENG' AND "ownerId" IS NOT NULL) AS "ownerMapped",
			(SELECT md5(coalesce(string_agg(("legacySourceId" || ':' || "amount"::text || ':' || "currency" || ':' || coalesce("supplierId",'') || ':' || coalesce("ownerId",'')), ',' ORDER BY "legacySourceId"), ''))
				FROM "paymentRequest" WHERE "legacySource"='FUMENG') AS "contentMd5"
	`;
	if (!scope) throw new ImportError("无法读取历史请款范围");
	return scope;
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
		!values.report ||
		(production && values.apply && !values.approval)
	)
		throw new ImportError(
			"M5 导入要求明确的本机库、报告路径，正式写入还需审批报告",
		);
	if (existsSync(values.report))
		throw new ImportError("导入报告已存在，请选择新路径");
	const reviewedText = values["reviewed-requests"]
		? readFileSync(values["reviewed-requests"], "utf8")
		: null;
	const reviewedRequestsSha256 = reviewedText ? digest(reviewedText) : null;
	const reviewedRequests = new Map<string, string>(
		reviewedText
			? (
					JSON.parse(reviewedText).requests as { id: string; basis: string }[]
				).map((row) => [row.id, row.basis])
			: [],
	);
	if (
		reviewedText &&
		[...reviewedRequests].some(
			([id, basis]) => !/^[0-9a-f-]{36}$/.test(id) || !basis,
		)
	)
		throw new ImportError("复核请款清单格式不符");
	const approval = values.approval
		? (JSON.parse(readFileSync(values.approval, "utf8")) as Report)
		: null;
	const snapshot = production
		? new URL(`postgresql://postgres@127.0.0.1:55442/${snapshotDatabase}`)
		: new URL(destination);
	if (production) {
		const password = readFileSync(0, "utf8").trim();
		if (!password) throw new ImportError("需要本机快照服务凭据");
		snapshot.password = password;
	}
	snapshot.pathname = `/${snapshotDatabase}`;
	snapshot.search = "";
	snapshot.searchParams.set("options", "-c default_transaction_read_only=on");
	if (!values.apply)
		destination.searchParams.set(
			"options",
			"-c default_transaction_read_only=on",
		);
	const archiveHash = await verifyArchive();
	if (archiveHash !== approvedSnapshot)
		throw new ImportError("M0 快照校验值与已批准版本不符");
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
		const [records, lineage, memberMatches, suppliers, orders, members, prior] =
			await Promise.all([
				readSnapshot(source),
				load<{
					payment_requests: { id: string; ref: string; result: string }[];
				}>("M1/lineage.json"),
				load<MemberMatch[]>("M1/member-match.json"),
				target.supplier.findMany({
					where: { legacySource: legacy },
					select: { id: true, legacySourceId: true },
				}),
				target.salesOrder.findMany({
					where: { legacySource: legacy },
					select: { id: true, legacySourceId: true },
				}),
				target.member.findMany({
					where: { organizationId: "workspace", user: { disabledAt: null } },
					select: { user: { select: { id: true, email: true } } },
				}),
				target.paymentRequest.findMany({
					where: { legacySource: legacy },
					select: { legacySourceId: true },
				}),
			]);
		const lineageById = new Map(
			lineage.payment_requests.map((row) => [row.id, row]),
		);
		const supplierBySource = new Map(
			suppliers.map((row) => [row.legacySourceId ?? "", row.id]),
		);
		const orderBySource = new Map(
			orders.map((row) => [row.legacySourceId ?? "", row.id]),
		);
		const sourceMembers = new Map(records.members.map((row) => [row.id, row]));
		const decisions = new Map(memberMatches.map((row) => [row.source, row]));
		const targetMembers = new Map(
			members.map(({ user }) => [reference(user.id), user]),
		);
		const existing = new Set(prior.map((row) => row.legacySourceId ?? ""));
		const mappedActor = (input: string | null) => {
			const current = input ? sourceMembers.get(input) : undefined;
			const match = input ? decisions.get(reference(input)) : undefined;
			const email = normalized(current?.email);
			if (
				!current?.active ||
				match?.status !== "exact-email" ||
				match.inactive ||
				!match.target ||
				!email
			)
				return null;
			const candidate = targetMembers.get(match.target);
			return candidate && normalized(candidate.email) === email
				? candidate.id
				: null;
		};
		const actorSnapshot = (input: string | null) => {
			const member = input ? sourceMembers.get(input) : undefined;
			return {
				sourceRef: input ? reference(input) : null,
				name: member?.displayName ?? null,
				staffCode: member?.staffCode ?? null,
			};
		};
		const differences: Difference[] = [];
		const note = (
			table: string,
			id: string,
			reason: string,
			number?: string | null,
		) => {
			const difference: Difference = { table, ref: reference(id), reason };
			if (number != null) difference.number = number;
			differences.push(difference);
		};
		const requestRows: Prisma.PaymentRequestCreateManyInput[] = [];
		const linkRows: Prisma.PaymentRequestOrderCreateManyInput[] = [];
		const imported = new Map<string, string>();
		for (const row of records.requests) {
			const lineageRow = lineageById.get(row.id);
			if (row.deleted_at) {
				note("payment_requests", row.id, "soft-deleted", row.request_number);
				continue;
			}
			const reviewedBasis = reviewedRequests.get(row.id);
			if (
				!lineageRow ||
				(!acceptedLineage.has(lineageRow.result) && !reviewedBasis)
			) {
				note(
					"payment_requests",
					row.id,
					lineageRow?.result ?? "no-lineage",
					row.request_number,
				);
				continue;
			}
			const amount = decimal(row.amount);
			const currency = text(row.currency)?.toUpperCase() ?? null;
			if (!amount || !currency || !text(row.request_number)) {
				note(
					"payment_requests",
					row.id,
					"missing-amount-currency-or-number",
					row.request_number,
				);
				continue;
			}
			const id = `fumeng-pr-${row.id}`;
			imported.set(row.id, id);
			const supplierId = row.supplier_id
				? (supplierBySource.get(row.supplier_id) ?? null)
				: null;
			if (row.supplier_id && !supplierId)
				note(
					"payment_requests",
					row.id,
					"supplier-not-imported",
					row.request_number,
				);
			const ownerId = mappedActor(row.owner_user_id ?? row.applicant_user_id);
			requestRows.push({
				id,
				requestNumber: `FUMENG-${row.id}`,
				kind: "OTHER",
				supplierId,
				payee: text(row.payee),
				currency,
				amount,
				applyDate: day(row.apply_date),
				dueDate: day(row.due_date),
				reason: text(row.reason),
				notes: text(row.notes),
				status: "HISTORICAL",
				version: 1,
				ownerId,
				legacySource: legacy,
				legacySourceId: row.id,
				legacyNumber: text(row.request_number),
				legacySnapshot: {
					request_number: row.request_number,
					approval_status: row.approval_status,
					workflow_step: row.workflow_step,
					department: row.department,
					purchaser_name: row.purchaser_name,
					contract_reference: row.contract_reference,
					attachment_count: row.attachment_count,
					supplier_source_ref: row.supplier_id
						? reference(row.supplier_id)
						: null,
					owner_name:
						actorSnapshot(row.owner_user_id).name ??
						actorSnapshot(row.applicant_user_id).name,
					owner: actorSnapshot(row.owner_user_id),
					applicant: actorSnapshot(row.applicant_user_id),
					approver: actorSnapshot(row.approver_user_id),
					source_created_at: row.created_at,
					source_updated_at: row.updated_at,
					...(reviewedBasis && !acceptedLineage.has(lineageRow.result)
						? { lineage: lineageRow.result, review: reviewedBasis }
						: {}),
				},
				createdAt: new Date(row.created_at),
			});
		}
		const seenLinks = new Set<string>();
		for (const row of records.links) {
			const parent = imported.get(row.payment_request_id);
			if (!parent) continue;
			if (row.deleted_at) {
				note("payment_request_orders", row.id, "soft-deleted");
				continue;
			}
			const orderId = row.sales_order_id
				? orderBySource.get(row.sales_order_id)
				: undefined;
			if (!orderId) {
				note("payment_request_orders", row.id, "sales-order-not-imported");
				continue;
			}
			const key = `${parent}:${orderId}`;
			if (seenLinks.has(key)) {
				note("payment_request_orders", row.id, "duplicate-link");
				continue;
			}
			seenLinks.add(key);
			linkRows.push({
				id: `fumeng-pro-${row.id}`,
				paymentRequestId: parent,
				salesOrderId: orderId,
				legacySourceId: row.id,
			});
		}
		const paymentRows: Prisma.SupplierPaymentCreateManyInput[] = [];
		const priorPayments = new Set(
			(
				await target.supplierPayment.findMany({
					where: { legacySource: legacy },
					select: { legacySourceId: true },
				})
			).map((row) => row.legacySourceId ?? ""),
		);
		for (const row of records.payments) {
			const amount = decimal(row.amount);
			const currency = text(row.currency)?.toUpperCase() ?? null;
			if (row.deleted_at || !amount || !currency || !day(row.payment_date)) {
				note(
					"payment_records",
					row.id,
					row.deleted_at ? "soft-deleted" : "missing-amount-currency-or-date",
				);
				continue;
			}
			paymentRows.push({
				id: `fumeng-pay-${row.id}`,
				amount,
				currency,
				exchangeRate: decimal(row.exchange_rate),
				baseAmount: decimal(row.base_amount),
				paymentDate: day(row.payment_date) as Date,
				method: text(row.payment_method),
				reference: text(row.reference_number),
				notes: text(row.notes),
				legacySource: legacy,
				legacySourceId: row.id,
				legacySnapshot: {
					payment_type: row.payment_type,
					purchase_order_source_ref: row.purchase_order_id
						? reference(row.purchase_order_id)
						: null,
					created_by: actorSnapshot(row.created_by),
				},
			});
		}
		const read = {
			requests: records.requests.length,
			links: records.links.length,
			payments: records.payments.length,
		};
		const planned: Planned = {
			requests: requestRows.length,
			links: linkRows.length,
			payments: paymentRows.length,
			ownerMapped: requestRows.filter((row) => row.ownerId).length,
		};
		const amountBySource = new Map(
			requestRows.map((row) => [row.legacySourceId, row.amount.toString()]),
		);
		const planSha256 = digest(
			JSON.stringify(
				[...imported.keys()].sort().map((id) => [id, amountBySource.get(id)]),
			) +
				JSON.stringify(
					linkRows
						.map((row) => [row.paymentRequestId, row.salesOrderId])
						.sort(),
				),
		);
		if (approval) {
			if (
				approval.snapshotSha256 !== archiveHash ||
				!isDeepStrictEqual(approval.read, read) ||
				!isDeepStrictEqual(approval.planned, planned) ||
				approval.planSha256 !== planSha256 ||
				(approval.reviewedRequestsSha256 ?? null) !== reviewedRequestsSha256 ||
				!isDeepStrictEqual(approval.differences, differences)
			)
				throw new ImportError("正式导入计划与 3312 审批报告不一致");
		}
		const newRequests = requestRows.filter(
			(row) => !existing.has(row.legacySourceId ?? ""),
		);
		const newRequestIds = new Set(newRequests.map((row) => row.id));
		const priorLinks = new Set(
			(
				await target.paymentRequestOrder.findMany({
					where: { paymentRequest: { legacySource: legacy } },
					select: { legacySourceId: true },
				})
			).map((row) => row.legacySourceId ?? ""),
		);
		const newLinks = linkRows.filter(
			(row) =>
				newRequestIds.has(row.paymentRequestId) ||
				!priorLinks.has(row.legacySourceId ?? ""),
		);
		const newPayments = paymentRows.filter(
			(row) => !priorPayments.has(row.legacySourceId ?? ""),
		);
		const skippedExisting = planned.requests - newRequests.length;
		const written: Planned = {
			requests: 0,
			links: 0,
			payments: 0,
			ownerMapped: 0,
		};
		if (
			values.apply &&
			(newRequests.length || newLinks.length || newPayments.length)
		) {
			await target.$transaction(
				async (tx) => {
					for (let index = 0; index < newRequests.length; index += 500)
						written.requests += (
							await tx.paymentRequest.createMany({
								data: newRequests.slice(index, index + 500),
							})
						).count;
					for (let index = 0; index < newLinks.length; index += 500)
						written.links += (
							await tx.paymentRequestOrder.createMany({
								data: newLinks.slice(index, index + 500),
							})
						).count;
					if (newPayments.length)
						written.payments = (
							await tx.supplierPayment.createMany({ data: newPayments })
						).count;
				},
				{ timeout: 120_000, isolationLevel: "Serializable" },
			);
			written.ownerMapped = newRequests.filter((row) => row.ownerId).length;
		}
		const stored = await storedScope(target);
		const report: Report = {
			target: targetDatabase,
			mode: values.apply ? "apply" : "dry-run",
			snapshotSha256: archiveHash,
			read,
			planned,
			written,
			skippedExisting,
			planSha256,
			differences,
			stored,
			reviewedRequestsSha256,
		};
		await writeFile(values.report, `${JSON.stringify(report, null, 2)}\n`, {
			flag: "wx",
		});
		const reasons: Record<string, number> = {};
		for (const row of differences)
			reasons[`${row.table}:${row.reason}`] =
				(reasons[`${row.table}:${row.reason}`] ?? 0) + 1;
		console.log(
			JSON.stringify({
				mode: report.mode,
				read: report.read,
				planned,
				written,
				skippedExisting,
				stored: { ...stored, contentMd5: undefined },
				differences: reasons,
			}),
		);
	} finally {
		await Promise.all([source.$disconnect(), target.$disconnect()]);
	}
}

run().catch((error: unknown) => {
	console.error(error instanceof ImportError ? error.message : "M5 导入失败");
	if (!(error instanceof ImportError) && error instanceof Error)
		console.error(
			error.message.replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted]"),
		);
	process.exitCode = 1;
});
