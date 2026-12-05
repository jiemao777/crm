import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
	closeSync,
	openSync,
	readFileSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs, parseEnv } from "node:util";
import { type Browser, type BrowserContext, chromium } from "playwright-core";
import { agentProviderPreset } from "../../packages/db/src/agent-provider";
import {
	protectBrowser,
	reviewCustomerReply,
	reviewMailReply,
	reviewNewMail,
	verifyAssistant,
	verifyCustomerAssistant,
} from "./crm-assistant-regression-browser";
import { verifyAssistantContext } from "./crm-assistant-regression-context";
import {
	businessSnapshot,
	cleanupFixture,
	currentUsage,
	regressionFixture,
	seedInquiries,
	setCommunicationSource,
} from "./crm-assistant-regression-db";
import { verifyCustomerCreateEntrances } from "./crm-assistant-regression-intake";
import {
	createPangooCustomers,
	installReviewCapabilities,
	removePangooCustomers,
	verifyDisabledMail,
} from "./crm-assistant-regression-pangoo";

const root = resolve(import.meta.dir, "../..");
const scratch = join(root, ".scratch");
const { values: options } = parseArgs({
	args: process.argv.slice(2),
	options: {
		target: { type: "string", default: "ingcho" },
		profile: { type: "string" },
		"temporary-customers": { type: "boolean", default: false },
		"send-reviews-only": { type: "boolean", default: false },
	},
});
const target = options.target;
assert(
	target === "ingcho" ||
		target === "pangoo-local" ||
		target === "pangoo-ubuntu",
	"Unknown CRM assistant target",
);
const pangoo = target !== "ingcho";
const slug = pangoo ? "pangoo" : "ingcho";
const base =
	target === "pangoo-ubuntu"
		? "https://192.168.0.222:3300"
		: target === "pangoo-local"
			? "http://localhost:3300"
			: "http://localhost:3201";
const workspace = `${base}/${slug}`;
const lockPath = join(
	scratch,
	pangoo
		? `crm-assistant-regression-${target}.active.json`
		: "crm-assistant-regression.active.json",
);
const acceptedTasks = [
	"advice",
	"customer",
	"followup",
	"mail",
	"polish",
	"reply",
	"settings",
];
const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));

function localRuntime() {
	if (target === "pangoo-ubuntu")
		return { database: "crm_pangoo", agentPort: null };
	if (target === "pangoo-local") {
		const profile = readJson(
			join(scratch, "pangoo-local-runtime/settings.json"),
		);
		assert(
			profile.appPort === 3300 &&
				profile.apiPort === 3301 &&
				/^crm_pangoo_[a-zA-Z0-9_]+$/.test(profile.database),
		);
		return { database: String(profile.database), agentPort: null };
	}
	const profile = readJson(join(scratch, "ingcho-local-runtime.json"));
	const localAppData = process.env.LOCALAPPDATA;
	assert(localAppData, "This suite requires the local Windows Ingcho runtime.");
	const runtimeDirectory = join(localAppData, "Temp/aicrm-ingcho-preview");
	const processReceipt = readJson(join(runtimeDirectory, "pids.json"));
	const safety = readJson(join(runtimeDirectory, "runtime-safety.json"));
	assert(
		profile.appTitle === "Ingcho" &&
			profile.mode === "isolated-company-workspace" &&
			profile.appPort === 3201 &&
			profile.apiPort === 3001 &&
			profile.host === "127.0.0.1" &&
			String(profile.port) === "55440" &&
			/^crm_ingcho_preview_view_[a-f0-9]+$/.test(profile.database) &&
			processReceipt.database === profile.database &&
			safety.database === profile.database &&
			safety.pid === processReceipt.api &&
			Number.isInteger(profile.agentPort) &&
			profile.agentPort >= 1024 &&
			profile.agentPort <= 65535 &&
			profile.startAgentWithCrm === true,
		"Expected the running, isolated local Ingcho workspace.",
	);
	assert(
		processReceipt.agentBackgroundTasksEnabled === false &&
			processReceipt.automaticMailAiEnabled === false &&
			processReceipt.agentCustomerMonitorEnabled === false &&
			safety.flags.AGENT_BACKGROUND_TASKS_ENABLED === "false",
		"Background AI and customer monitoring must already be off.",
	);
	return {
		database: String(profile.database),
		agentPort: Number(profile.agentPort),
	};
}

async function main() {
	const regression = Bun.spawnSync(
		[
			"bun",
			"test",
			"apps/agent/test/mail-reply.spec.ts",
			"apps/agent/test/customer-mail.spec.ts",
			"apps/agent/test/mail-followup.spec.ts",
			"apps/agent/test/lead-extract.spec.ts",
			"apps/app/test/assistant-tasks.spec.ts",
			"apps/app/test/parse-lead.spec.ts",
			"apps/api/test/ai-extract.spec.ts",
			"apps/api/test/crm-assistant.spec.ts",
			"apps/api/test/crm-assistant-setup.spec.ts",
		],
		{
			cwd: root,
			stdout: "inherit",
			stderr: "inherit",
		},
	);
	assert.equal(
		regression.exitCode,
		0,
		"The fixed assistant regression tests failed.",
	);

	const runtime = localRuntime();
	for (const url of pangoo
		? []
		: [
				"http://127.0.0.1:3001/health",
				`http://127.0.0.1:${runtime.agentPort}/eve/v1/health`,
			]) {
		const health = await fetch(url, {
			redirect: "error",
			signal: AbortSignal.timeout(5000),
		});
		assert(health.ok, "Local Ingcho API and Agent must be running.");
	}
	const env = parseEnv(readFileSync(join(root, ".env"), "utf8"));
	const database = new URL(
		(target === "pangoo-ubuntu"
			? process.env.DATABASE_URL
			: env.DATABASE_URL) ?? "",
	);
	assert(
		database.hostname === "127.0.0.1",
		"Use a loopback database connection.",
	);
	if (target === "pangoo-ubuntu") {
		assert.equal(
			database.pathname,
			"/crm_pangoo",
			"Use the SSH tunnel to the Ubuntu Pangoo database.",
		);
	} else {
		assert.equal(database.port, "55440");
		database.pathname = `/${runtime.database}`;
	}
	process.env.DATABASE_URL = database.toString();
	const configuredEmail = pangoo
		? "info@pangoogroup.com"
		: env.ALLOWED_SIGN_IN?.split(",")[0]?.trim().toLowerCase();
	assert(
		configuredEmail?.includes("@"),
		"Expected the configured login email.",
	);
	const { db } = await import("../../packages/db/src/client");
	const { accountCanSend } = await import(
		"../../apps/api/src/mail-accounts/mail-account-access"
	);
	const { previewCustomerNumber } = await import(
		"../../packages/db/src/customer-number"
	);
	const { readCustomerDuplicatePolicy } = await import(
		"../../packages/db/src/customer-duplicate-check"
	);
	let browser: Browser | undefined;
	let context: BrowserContext | undefined;
	let temporaryCustomers:
		| Awaited<ReturnType<typeof createPangooCustomers>>
		| undefined;
	const marker = `crm-assistant-qa-${randomUUID().replaceAll("-", "").slice(0, 16)}`;
	let fixture: ReturnType<typeof regressionFixture> | undefined;
	let baseline: string | undefined;
	const errors: unknown[] = [];
	let hasLock = false;
	let cleanupComplete = false;
	let callCount = 0;
	try {
		const fd = openSync(lockPath, "wx");
		hasLock = true;
		closeSync(fd);
		const [identity] = await db.$queryRaw<
			{ database: string }[]
		>`SELECT current_database() AS database`;
		assert.equal(identity.database, runtime.database);
		const owner = await db.user.findUniqueOrThrow({
			where: { email: configuredEmail },
			select: { id: true, disabledAt: true },
		});
		const member = await db.member.findFirst({
			where: {
				userId: owner.id,
				role: pangoo ? { in: ["admin", "owner"] } : "owner",
				organization: { slug },
			},
			select: { id: true },
		});
		assert(
			member && !owner.disabledAt,
			"Expected an enabled workspace administrator.",
		);
		const provider = await db.appSetting.findUnique({
			where: { id: "app" },
			select: {
				agentProvider: { select: { kind: true, modelId: true, baseUrl: true } },
			},
		});
		const active = provider?.agentProvider;
		const endpoint =
			active?.baseUrl ?? agentProviderPreset("opencode").baseUrl ?? "";
		assert(
			active?.kind === "opencode" &&
				/^https:\/\/opencode\.ai\/(?:zen\/go\/v1|inference\/go\/(?:(?:openai|anthropic)\/v1|google\/v1beta))\/?$/.test(
					endpoint,
				),
			"The configured Agent provider must be OpenCode Go.",
		);
		const account = (
			await db.mailboxAccount.findMany({
				where: { userId: owner.id },
				orderBy: { createdAt: "asc" },
			})
		).find(accountCanSend);
		assert(
			account,
			"A configured sending mailbox is needed to reach the confirmation dialog.",
		);
		const [sources, stage, tag] = await Promise.all([
			db.customerSource.findMany({
				where: { enabled: true, parentId: null, targets: { has: "LEAD" } },
				orderBy: [{ position: "asc" }, { id: "asc" }],
				select: { name: true },
			}),
			db.customerStage.findFirst({
				orderBy: [{ position: "asc" }, { id: "asc" }],
				select: { name: true },
			}),
			db.customerTag.findFirst({
				where: {
					OR: [{ scope: "COMPANY" }, { scope: "PRIVATE", ownerId: owner.id }],
				},
				orderBy: { id: "asc" },
				select: { name: true },
			}),
		]);
		const source =
			sources.find(({ name }) => name === "OKKI Leads") ?? sources[0];
		const alternateSource = sources.find(({ name }) => name !== source?.name);
		assert(
			source && alternateSource && stage && tag,
			"The customer regression requires two enabled sources, a stage, and a visible tag.",
		);
		const number = await previewCustomerNumber(db);
		const policy = await readCustomerDuplicatePolicy(db, "CUSTOMER");

		const contextOptions = {
			locale: "zh-CN",
			timezoneId: "America/Los_Angeles",
			permissions: ["clipboard-read", "clipboard-write"],
			serviceWorkers: "block" as const,
			viewport: { width: 1440, height: 950 },
		};
		const chromeOptions = {
			channel: "chrome",
			executablePath: process.env.CHROME_PATH,
		};
		if (pangoo) {
			context = await chromium.launchPersistentContext(
				options.profile ?? join(tmpdir(), `crm-assistant-${target}`),
				{
					...contextOptions,
					...chromeOptions,
					headless: false,
				},
			);
		} else {
			browser = await chromium.launch({ ...chromeOptions, headless: true });
			context = await browser.newContext(contextOptions);
		}
		await context.addCookies([
			{ name: "crm-language", value: "zh", url: base },
		]);
		if (pangoo) {
			const session = await context.request.get(`${base}/api/auth/get-session`);
			if (!(await session.json())?.user) {
				const login = await context.newPage();
				await login.goto(`${base}/sign-in`);
				console.log("Sign in to Pangoo in the dedicated Chrome window:", base);
				await login.waitForURL(`${workspace}**`, { timeout: 0 });
				await login.close();
			}
		} else {
			const login = await context.request.post(`${base}/api/dev-session`, {
				maxRedirects: 0,
			});
			assert.equal(login.status(), 204, "Local development login failed.");
		}
		const signedIn = await context.request.get(`${base}/api/auth/get-session`, {
			maxRedirects: 0,
		});
		assert.equal(
			(await signedIn.json())?.user?.id,
			owner.id,
			"The browser is signed in as an unexpected account.",
		);

		if (pangoo) await verifyDisabledMail(context, base);
		baseline = await businessSnapshot(db);
		console.log("BEFORE", runtime.database, baseline);
		writeFileSync(
			lockPath,
			JSON.stringify({
				pid: process.pid,
				database: runtime.database,
				marker,
				userId: owner.id,
			}),
		);
		const readUsage = () => currentUsage(db, owner.id);
		const existing = new Set((await readUsage()).map(({ id }) => id));
		const getCustomers = async (context: BrowserContext) => {
			if (pangoo || options["temporary-customers"]) {
				temporaryCustomers = await createPangooCustomers(db, owner.id, marker);
				for (const row of [
					temporaryCustomers.company,
					temporaryCustomers.customerMailCompany,
					...temporaryCustomers.addressed,
				]) {
					const result = await context.request.get(
						`${base}/api/trpc/companies.byId`,
						{ params: { input: JSON.stringify({ id: row.id }) } },
					);
					assert.equal(
						(await result.json()).result?.data?.id,
						row.id,
						"QA customer is not visible to this login",
					);
				}
				return temporaryCustomers;
			}
			const candidates = await db.company.findMany({
				where: {
					OR: [{ ownerId: owner.id }, { ownerId: null }],
					poolState: "PRIVATE",
					customerArchivedAt: null,
					recycleEntry: null,
				},
				select: {
					id: true,
					name: true,
					description: true,
					productInterest: true,
					email: true,
					primaryContact: { select: { email: true } },
					_count: {
						select: {
							activities: true,
							emailThreads: {
								where: { messages: { some: { direction: "INBOUND" } } },
							},
						},
					},
				},
				orderBy: { id: "asc" },
			});
			const { draftRecipientInput } = await import(
				"../../apps/api/src/google/google.contracts"
			);
			const withoutHistory = candidates.filter(
				({ _count }) => _count.activities === 0 && _count.emailThreads === 0,
			);
			const addressed = withoutHistory.flatMap(
				({ id, name, email, primaryContact }) => {
					for (const address of [primaryContact?.email, email]) {
						const parsed = draftRecipientInput.safeParse({ email: address });
						if (parsed.success)
							return [{ id, name, expectedRecipient: parsed.data.email }];
					}
					return [];
				},
			);
			const company = withoutHistory.find(
				(row) =>
					!row.primaryContact &&
					!row.description?.trim() &&
					!addressed.some(({ id }) => id === row.id),
			);
			assert(
				company,
				"An existing private customer without inbound mail, activities or a recipient is required.",
			);
			const emptyProfiles = candidates.filter(
				(row) =>
					!row.primaryContact &&
					!row.description?.trim() &&
					!row.productInterest?.trim() &&
					!row.email?.trim(),
			);
			let customerMailCompany: (typeof emptyProfiles)[number] | undefined;
			for (const row of emptyProfiles) {
				const history = await context.request.get(
					`${base}/api/trpc/activities.timeline`,
					{
						params: {
							input: JSON.stringify({
								companyId: row.id,
								filter: "history",
								limit: 5,
							}),
						},
					},
				);
				if (
					history.ok() &&
					(await history.json()).result?.data?.entries?.length === 0
				) {
					customerMailCompany = row;
					break;
				}
			}
			assert(
				customerMailCompany,
				"An existing private customer with no product details, recipient or readable history is required for the missing-details cases.",
			);

			return { company, customerMailCompany, addressed };
		};
		const { company, customerMailCompany, addressed } =
			await getCustomers(context);

		const testFixture = regressionFixture(
			owner.id,
			marker,
			{
				id: company.id,
				name: company.name,
				productInterest: company.productInterest,
				description: company.description,
				expectedRecipient: null,
			},
			{
				id: customerMailCompany.id,
				name: customerMailCompany.name,
				expectedRecipient: null,
			},
		);
		fixture = testFixture;
		await seedInquiries(db, fixture, account, false);
		const blocked = await protectBrowser(
			context,
			base,
			fixture,
			pangoo ? account.id : undefined,
		);
		const page = await context.newPage();
		page.setDefaultTimeout(
			target === "pangoo-ubuntu" ? 60000 : pangoo ? 20000 : 12000,
		);
		if (pangoo) {
			page.setDefaultNavigationTimeout(120000);
			await installReviewCapabilities(page, base, account);
		}
		const pageErrors: string[] = [];
		page.on("pageerror", (error) => pageErrors.push(error.message));
		const query = new URLSearchParams({
			thread: fixture.threadId,
			message: fixture.messageId,
			account: account.id,
		});
		const recordPageFailure = (error: unknown) => {
			errors.push(error);
			console.error("FAIL", error instanceof Error ? error.message : error);
		};
		try {
			let usage: Awaited<ReturnType<typeof readUsage>>;
			if (options["send-reviews-only"]) {
				await seedInquiries(db, testFixture, account, true);
				await setCommunicationSource(db, testFixture, "complete");
				await page.goto(
					`${workspace}/companies/${encodeURIComponent(fixture.company.id)}`,
				);
				await page
					.getByRole("heading", { name: fixture.company.name, exact: true })
					.first()
					.waitFor();
				await reviewCustomerReply(page, fixture, account.email).catch(
					recordPageFailure,
				);
				for (const review of [reviewMailReply, reviewNewMail]) {
					await page.goto(`${workspace}/mail?${query}`);
					await review(page, fixture, account.email).catch(recordPageFailure);
				}
				usage = await readUsage();
			} else {
				await verifyCustomerCreateEntrances(page, workspace, {
					source: source.name,
					alternateSource: alternateSource.name,
					stage: stage.name,
					tag: tag.name,
					nextNumber: number,
				}).catch(recordPageFailure);
				await verifyCustomerAssistant(
					page,
					workspace,
					fixture,
					readUsage,
					{
						setCommunication: (source) =>
							setCommunicationSource(db, testFixture, source),
						addReadableMail: () =>
							seedInquiries(db, testFixture, account, true),
						recordFailure: recordPageFailure,
					},
					addressed[0],
					pangoo ? account.email : undefined,
				).catch(recordPageFailure);
				if (
					!(await db.emailMessage.findUnique({
						where: { id: fixture.messageId },
						select: { id: true },
					}))
				) {
					await seedInquiries(db, testFixture, account, true);
				}
				await setCommunicationSource(db, testFixture, "productOnly");
				await verifyAssistantContext(
					page,
					workspace,
					fixture,
					account.id,
					readUsage,
				).catch(recordPageFailure);
				await page.goto(`${workspace}/mail?${query}`);
				usage = await verifyAssistant(
					page,
					fixture,
					{
						source: source.name,
						websiteRule: policy.rules.website,
						sender: pangoo ? account.email : undefined,
					},
					readUsage,
				);
			}
			const freshCalls = usage.filter(({ id }) => !existing.has(id));
			callCount = freshCalls.length;
			if (options["send-reviews-only"]) {
				const successful = freshCalls.filter((call) => call.succeeded);
				assert(
					successful.filter((call) => call.task === "reply").length >= 2 &&
						successful.some((call) => call.task === "mail"),
					"Expected two generated replies and one generated new mail",
				);
			} else {
				assert(
					freshCalls.filter(
						({ task, succeeded }) => task === "customer" && succeeded,
					).length >= 11,
					"The eight bilingual intake checks, two trade show inquiries and the assistant prompt check must use the real model.",
				);
				for (const [entry, minimum] of Object.entries({
					reply: 3,
					followup: 3,
					advice: 2,
					mail: 6,
				}))
					assert(
						freshCalls.filter(
							({ task, succeeded }) => task === entry && succeeded,
						).length >= minimum,
						`All customer and email ${entry} scenarios must use the real model.`,
					);
				assert.deepEqual(
					[
						...new Set(
							freshCalls
								.filter(({ succeeded }) => succeeded)
								.map(({ task }) => task),
						),
					].sort(),
					acceptedTasks,
					"Every generation entry must produce at least one genuine successful call.",
				);
			}
			assert(
				freshCalls.every(
					(call) =>
						call.provider?.startsWith("crm.opencode.") &&
						call.modelId === active.modelId,
				),
				"The new calls did not all come from the configured OpenCode Go model.",
			);
			assert.deepEqual(pageErrors, [], "Unexpected browser errors.");
		} finally {
			if (blocked.length)
				errors.push(
					new Error(`Blocked unapproved browser writes: ${blocked.join(", ")}`),
				);
		}
	} catch (error) {
		errors.push(error);
	} finally {
		try {
			if (pangoo && context && baseline)
				await verifyDisabledMail(context, base);
		} catch (error) {
			errors.push(error);
		}
		try {
			await context?.close();
			await browser?.close();
		} catch (error) {
			errors.push(error);
		}
		try {
			if (fixture) await cleanupFixture(db, fixture);
			if (temporaryCustomers)
				await removePangooCustomers(db, temporaryCustomers);
			if (baseline) {
				const after = await businessSnapshot(db);
				console.log("AFTER", runtime.database, after);
				assert.equal(
					after,
					baseline,
					"Business data changed during the regression.",
				);
			}
			assert.deepEqual(
				localRuntime(),
				runtime,
				"The local runtime changed during the test.",
			);
			cleanupComplete = true;
		} catch (error) {
			errors.push(error);
		} finally {
			if (hasLock && cleanupComplete) unlinkSync(lockPath);
			await db.$disconnect();
		}
	}
	for (const error of errors) console.error(error);
	if (errors.length) process.exitCode = 1;
	else
		console.log(
			`PASS ${options["send-reviews-only"] ? "3/3 send reviews" : "8/8 entries"}, ${callCount} real OpenCode Go calls; fixture removed, business snapshot unchanged.`,
		);
}

await main();
