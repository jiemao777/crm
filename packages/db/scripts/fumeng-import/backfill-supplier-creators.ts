import { writeFile } from "node:fs/promises";
import { URL } from "node:url";
import { parseArgs } from "node:util";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "../../src/generated/prisma/client";
import {
	legacyEmployeeCode,
	notesEmployeeCode,
	stripUnmappedCreatorNote,
	supplierCreatorMapping,
	supplierEmployeeCode,
	unmappedCreatorNotePrefix,
} from "../../src/supplier-creator";

class BackfillError extends Error {}

const localHosts = new Set([
	"localhost",
	"127.0.0.1",
	"::1",
	"[::1]",
	"0.0.0.0",
]);
const { values } = parseArgs({
	options: {
		target: { type: "string" },
		apply: { type: "boolean" },
		"dry-run": { type: "boolean" },
		report: { type: "string" },
	},
});

if (values.apply && values["dry-run"])
	throw new BackfillError("--apply 与 --dry-run 不能同时使用");

const apply = values.apply === true;
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl)
	throw new BackfillError(
		"需要 DATABASE_URL；请在仓库根 .env 中配置本机数据库连接",
	);
const targetUrl = new URL(databaseUrl);
const target = values.target ?? decodeURIComponent(targetUrl.pathname.slice(1));
if (!target)
	throw new BackfillError("请用 --target=<数据库名> 显式指定回填目标");
if (targetUrl.pathname !== `/${target}`)
	throw new BackfillError("--target 必须与 DATABASE_URL 指向的数据库一致");
if (!localHosts.has(targetUrl.hostname) && process.env.ALLOW_REMOTE_DB !== "1")
	throw new BackfillError(
		"拒绝回填非本机数据库；如确需在办公室环境执行，请显式设置 ALLOW_REMOTE_DB=1",
	);

const db = new PrismaClient({
	adapter: new PrismaPg({ connectionString: targetUrl.href }),
});

type Issue = {
	code: string;
	supplierId: string;
	reason: string;
	detail: string;
};

type Update = {
	id: string;
	data: Prisma.SupplierUpdateManyMutationInput;
};

async function run() {
	const [guard] = await db.$queryRaw<{ db: string }[]>`
		SELECT current_database() AS db`;
	if (guard?.db !== target)
		throw new BackfillError(
			`DATABASE_URL 连接到了 ${guard?.db ?? "未知数据库"}，与目标 ${target} 不一致`,
		);

	const suppliers = await db.supplier.findMany({
		orderBy: { code: "asc" },
		select: {
			id: true,
			code: true,
			legacySource: true,
			version: true,
			notes: true,
			legacyData: true,
			createdById: true,
			createdByName: true,
			legacyCreatorName: true,
		},
	});
	const activeEmails = [
		...new Set(
			suppliers.flatMap((row) => {
				const mapping = supplierCreatorMapping(
					supplierEmployeeCode({
						legacyData: row.legacyData,
						notes: row.notes,
					}),
				);
				return mapping?.kind === "active" ? [mapping.email] : [];
			}),
		),
	];
	const users = await db.user.findMany({
		where: { email: { in: activeEmails } },
		select: { id: true, email: true, name: true },
	});
	const usersByEmail = new Map(users.map((user) => [user.email, user]));

	const updates: Update[] = [];
	const issues: Issue[] = [];
	let active = 0;
	let departed = 0;
	let noCreator = 0;
	let unknownCode = 0;
	let missingAccount = 0;
	let conflicts = 0;
	let codeMismatch = 0;
	let notesCleared = 0;
	let unchanged = 0;

	for (const row of suppliers) {
		if (row.legacySource && row.version > 1) {
			unchanged += 1;
			continue;
		}
		const legacyCode = legacyEmployeeCode(row.legacyData);
		const noteCode = notesEmployeeCode(row.notes);
		const employeeCode = legacyCode ?? noteCode;
		const notes = stripUnmappedCreatorNote(row.notes);
		const notesChanged = notes !== row.notes;
		if (notesChanged) notesCleared += 1;
		if (legacyCode && noteCode && legacyCode !== noteCode) {
			codeMismatch += 1;
			issues.push({
				code: row.code,
				supplierId: row.id,
				reason: "code-mismatch",
				detail: `legacyData=${legacyCode}, notes=${noteCode}`,
			});
		}

		if (!employeeCode) {
			noCreator += 1;
			if (notesChanged) updates.push({ id: row.id, data: { notes } });
			continue;
		}

		const mapping = supplierCreatorMapping(employeeCode);
		if (!mapping) {
			unknownCode += 1;
			issues.push({
				code: row.code,
				supplierId: row.id,
				reason: "unknown-code",
				detail: employeeCode,
			});
			continue;
		}

		if (mapping.kind === "active") {
			active += 1;
			const user = usersByEmail.get(mapping.email);
			if (!user) {
				missingAccount += 1;
				issues.push({
					code: row.code,
					supplierId: row.id,
					reason: "missing-account",
					detail: mapping.email,
				});
				continue;
			}
			if (row.createdById && row.createdById !== user.id) {
				conflicts += 1;
				issues.push({
					code: row.code,
					supplierId: row.id,
					reason: "existing-creator",
					detail: `createdById=${row.createdById}, expected=${user.id}`,
				});
				continue;
			}
			const changed =
				row.createdById !== user.id ||
				row.createdByName !== mapping.name ||
				row.legacyCreatorName !== null ||
				notesChanged;
			if (!changed) {
				unchanged += 1;
				continue;
			}
			updates.push({
				id: row.id,
				data: {
					createdById: user.id,
					createdByName: mapping.name,
					legacyCreatorName: null,
					...(notesChanged ? { notes } : {}),
				},
			});
			continue;
		}

		departed += 1;
		if (row.createdById) {
			conflicts += 1;
			issues.push({
				code: row.code,
				supplierId: row.id,
				reason: "existing-creator",
				detail: `createdById=${row.createdById}, expected=departed`,
			});
			continue;
		}
		const changed = row.legacyCreatorName !== mapping.name || notesChanged;
		if (!changed) {
			unchanged += 1;
			continue;
		}
		updates.push({
			id: row.id,
			data: {
				createdById: null,
				createdByName: null,
				legacyCreatorName: mapping.name,
				...(notesChanged ? { notes } : {}),
			},
		});
	}

	if (apply && issues.length)
		throw new BackfillError(
			`存在 ${issues.length} 条无法安全回填的记录（${issues
				.slice(0, 5)
				.map((issue) => `${issue.code}:${issue.reason}`)
				.join(", ")}），未写入任何数据`,
		);

	if (apply && updates.length)
		await db.$transaction(
			async (tx) => {
				for (const update of updates)
					await tx.supplier.updateMany({
						where: {
							id: update.id,
							OR: [{ legacySource: null }, { version: 1 }],
						},
						data: update.data,
					});
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);

	const [remainingNotes, bound, historical] = await Promise.all([
		db.supplier.count({
			where: { notes: { contains: unmappedCreatorNotePrefix } },
		}),
		db.supplier.count({ where: { createdById: { not: null } } }),
		db.supplier.count({
			where: { createdById: null, legacyCreatorName: { not: null } },
		}),
	]);
	const total = suppliers.length;
	const report = {
		mode: apply ? "apply" : "dry-run",
		target,
		total,
		mapped: {
			active,
			departed,
			noCreator,
		},
		applied: {
			active: bound,
			departed: historical,
			noCreator: total - bound - historical,
		},
		updates: updates.length,
		unchanged,
		notesCleared,
		remainingUnmappedNotes: remainingNotes,
		problems: {
			unknownCode,
			missingAccount,
			conflicts,
			codeMismatch,
		},
		issues,
	};
	if (values.report)
		await writeFile(values.report, `${JSON.stringify(report, null, 2)}\n`, {
			flag: "wx",
		});
	process.stdout.write(
		`${JSON.stringify({
			...report,
			issues: report.issues.length,
		})}\n`,
	);
}

run()
	.catch((error: unknown) => {
		process.stderr.write(
			`${error instanceof Error ? error.message : "供应商录入人回填失败"}\n`,
		);
		process.exitCode = 1;
	})
	.finally(async () => {
		await db.$disconnect();
	});
