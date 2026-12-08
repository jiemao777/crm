import { isWorkspaceAdmin } from "@crm/auth";
import { pdfOcrMode, type PdfOcrMode } from "@crm/db/pdf-tools-contracts";
import type { Db } from "@crm/db";
import {
	AGENT_PROVIDER_PRESETS,
	type AgentProviderRuntimeConfig,
	agentProviderPreset,
} from "@crm/db/agent-provider";
import {
	MAIL_TRANSLATION_MODES,
	type MailTranslationMode,
} from "@crm/db/mail-translation";
import {
	RESEARCH_PROVIDER_PRESETS,
	readStoredResearchProvider,
} from "@crm/db/research-provider";
import {
	maskKey,
	readAgentModel,
	readWorkspaceAiEnabled,
	SETTINGS_ID,
} from "@crm/db/settings";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import {
	BadRequestException,
	ConflictException,
	Inject,
	Injectable,
	Logger,
} from "@nestjs/common";
import { AgentProviderVerificationService } from "../agent/agent-provider-verification.service";
import { ResearchProviderVerificationService } from "../agent/research-provider-verification.service";
import { BackfillService } from "../backfill/backfill.service";
import { requireWorkspaceAdmin, requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import type {
	AgentProviderInput,
	SaveMailTranslationInput,
	SetResearchProviderInput,
} from "./settings.contracts";
import { SettingsCredentialsService } from "./settings-credentials.service";

export interface ResearchProviderSettings {
	configured: boolean;
	kind: "context" | "tavily" | null;
	hint: string | null;
	keyless: boolean;
	credentialStorageAvailable: boolean;
	presets: typeof RESEARCH_PROVIDER_PRESETS;
}

export interface AgentProviderSettings {
	activeProviderId: string | null;
	useLegacyOcrProvider: boolean;
	pdfOcrMode: PdfOcrMode;
	credentialStorageAvailable: boolean;
	legacyModelId: string;
	presets: typeof AGENT_PROVIDER_PRESETS;
	providers: {
		id: string;
		name: string;
		kind: string;
		protocol: string;
		baseUrl: string | null;
		apiKeyHint: string | null;
		ocrModelId: string | null;
		modelId: string;
		contextWindowTokens: number;
		updatedAt: string;
	}[];
}

@Injectable()
export class SettingsService {
	private readonly logger = new Logger(SettingsService.name);

	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly researchVerification: ResearchProviderVerificationService,
		private readonly providerVerification: AgentProviderVerificationService,
		@Inject(SettingsCredentialsService)
		private readonly credentials: SettingsCredentialsService,
		private readonly backfill: BackfillService,
	) {}

	async aiStatus(userId: string) {
		const role = await requireWorkspaceRole(this.db, userId);
		return {
			enabled: await readWorkspaceAiEnabled(this.db),
			canManage: isWorkspaceAdmin(role),
		};
	}

	async setWorkspaceAi(enabled: boolean, userId: string) {
		await this.db.$transaction(async (tx) => {
			await requireWorkspaceAdmin(tx, userId);
			await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('workspace-ai-settings'))`;
			const before = await readWorkspaceAiEnabled(tx);
			if (before === enabled) return;
			await tx.appSetting.upsert({
				where: { id: SETTINGS_ID },
				create: { id: SETTINGS_ID, aiEnabled: enabled },
				update: { aiEnabled: enabled },
			});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "settings.workspace_ai",
					targetId: SETTINGS_ID,
					before: { enabled: before },
					after: { enabled },
				},
			});
		});
		return { enabled, canManage: true };
	}

	async mailTranslation(userId: string) {
		const { mode } = await this.mailTranslationSnapshot(userId);
		return { mode };
	}

	async mailTranslationSnapshot(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		const row = await this.db.appSetting.findUnique({
			where: { id: SETTINGS_ID },
			select: { mailTranslationMode: true, updatedAt: true },
		});
		return {
			mode: MAIL_TRANSLATION_MODES.includes(
				row?.mailTranslationMode as MailTranslationMode,
			)
				? (row?.mailTranslationMode as MailTranslationMode)
				: ("browser" as const),
			version: row?.updatedAt.toISOString() ?? null,
		};
	}

	async saveMailTranslation(
		input: SaveMailTranslationInput,
		userId: string,
		expected?: { version: string | null },
	) {
		if (expected) {
			try {
				return await this.db.$transaction(async (tx) => {
					await requireWorkspaceAdmin(tx as Db, userId);
					const { mode } = input;
					const conflict = () =>
						new ConflictException("邮件翻译设置已变化，请重新生成建议。");
					const before = await tx.appSetting.findUnique({
						where: { id: SETTINGS_ID },
						select: { mailTranslationMode: true, updatedAt: true },
					});
					if ((before?.updatedAt.toISOString() ?? null) !== expected.version)
						throw conflict();
					if (before) {
						const result = await tx.appSetting.updateMany({
							where: { id: SETTINGS_ID, updatedAt: before.updatedAt },
							data: { mailTranslationMode: mode },
						});
						if (result.count !== 1) throw conflict();
					} else {
						const result = await tx.appSetting.createMany({
							data: { id: SETTINGS_ID, mailTranslationMode: mode },
							skipDuplicates: true,
						});
						if (result.count !== 1) throw conflict();
					}
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "mail_translation.save",
							targetId: SETTINGS_ID,
							before: { mode: before?.mailTranslationMode ?? "browser" },
							after: { mode },
						},
					});
					return { mode };
				});
			} catch (error) {
				if (isTransactionWriteConflict(error))
					throw new ConflictException("邮件翻译设置已变化，请重新生成建议。");
				throw error;
			}
		}
		await requireWorkspaceAdmin(this.db, userId);
		await this.db.appSetting.upsert({
			where: { id: SETTINGS_ID },
			create: { id: SETTINGS_ID, mailTranslationMode: input.mode },
			update: { mailTranslationMode: input.mode },
		});
		return this.mailTranslation(userId);
	}

	async setPdfOcrMode(userId: string, mode: PdfOcrMode) {
		return this.db.$transaction(async (tx) => {
			await requireWorkspaceAdmin(tx, userId);
			return tx.appSetting.upsert({
				where: { id: SETTINGS_ID },
				create: { id: SETTINGS_ID, pdfOcrMode: mode },
				update: { pdfOcrMode: mode },
				select: { pdfOcrMode: true },
			});
		});
	}
	async agentProviders(): Promise<AgentProviderSettings> {
		const [setting, providers, model] = await Promise.all([
			this.db.appSetting.findUnique({
				where: { id: SETTINGS_ID },
				select: {
					agentProviderId: true,
					useLegacyOcrProvider: true,
					pdfOcrMode: true,
				},
			}),
			this.db.agentModelProvider.findMany({ orderBy: { createdAt: "asc" } }),
			readAgentModel(this.db),
		]);

		return {
			activeProviderId: setting?.agentProviderId ?? null,
			pdfOcrMode: pdfOcrMode.parse(setting?.pdfOcrMode ?? "auto"),
			useLegacyOcrProvider: setting?.useLegacyOcrProvider ?? true,
			credentialStorageAvailable: this.credentials.isConfigured(),
			legacyModelId: process.env.ZAI_MODEL?.trim() || model.id,
			presets: AGENT_PROVIDER_PRESETS,
			providers: providers.map((provider) => ({
				id: provider.id,
				name: provider.name,
				kind: provider.kind,
				protocol: provider.protocol,
				baseUrl: provider.baseUrl,
				apiKeyHint: provider.apiKeyHint,
				ocrModelId: provider.ocrModelId,
				modelId: provider.modelId,
				contextWindowTokens: provider.contextWindowTokens,
				updatedAt: provider.updatedAt.toISOString(),
			})),
		};
	}

	async saveAgentProvider(
		input: AgentProviderInput,
		actingUserId: string,
	): Promise<AgentProviderSettings> {
		await this.db.$transaction(async (tx) => {
			await requireWorkspaceAdmin(tx, actingUserId);
			const { runtime, apiKey } = await this.normalizeProvider(input, tx);
			const data = {
				name: input.name,
				kind: runtime.kind,
				protocol: runtime.protocol,
				baseUrl: runtime.baseUrl,
				encryptedApiKey: apiKey ? this.credentials.encrypt(apiKey) : null,
				apiKeyHint: apiKey ? maskKey(apiKey) : null,
				modelId: runtime.modelId,
				ocrModelId:
					input.ocrModelId === undefined ? undefined : input.ocrModelId || null,
				contextWindowTokens: runtime.contextWindowTokens,
			};
			const provider = input.id
				? await tx.agentModelProvider.update({ where: { id: input.id }, data })
				: await tx.agentModelProvider.create({ data });

			await tx.appSetting.upsert({
				where: { id: SETTINGS_ID },
				create: {
					id: SETTINGS_ID,
					agentProviderId: provider.id,
					useLegacyOcrProvider: false,
				},
				update: { agentProviderId: provider.id, useLegacyOcrProvider: false },
			});
		});

		this.logger.log({
			message: "Agent model provider saved",
			providerId: input.id ?? "new",
			kind: input.kind,
			modelId: input.modelId,
		});
		return this.agentProviders();
	}

	async testAgentProvider(
		input: AgentProviderInput & { testMode?: "ocr" },
		actingUserId: string,
	) {
		await requireWorkspaceAdmin(this.db, actingUserId);
		if (input.testMode === "ocr") {
			try {
				const { runtime } = await this.normalizeProvider(input);
				return this.providerVerification.verify(runtime, {
					ocrModelId: input.ocrModelId ?? null,
				});
			} catch {
				return { outcome: "invalid", reason: "invalid-configuration" } as const;
			}
		}
		const { runtime } = await this.normalizeProvider(input);
		return this.providerVerification.verify(runtime);
	}

	async activateAgentProvider(
		providerId: string | null,
		actingUserId: string,
	): Promise<AgentProviderSettings> {
		await this.db.$transaction(async (tx) => {
			await requireWorkspaceAdmin(tx, actingUserId);
			if (providerId) {
				const provider = await tx.agentModelProvider.findUnique({
					where: { id: providerId },
					select: { id: true },
				});
				if (!provider)
					throw new BadRequestException("That provider no longer exists.");
			}
			await tx.appSetting.upsert({
				where: { id: SETTINGS_ID },
				create: {
					id: SETTINGS_ID,
					agentProviderId: providerId,
					useLegacyOcrProvider: !providerId,
				},
				update: {
					agentProviderId: providerId,
					useLegacyOcrProvider: !providerId,
				},
			});
		});
		this.logger.log({ message: "Agent model provider changed", providerId });
		return this.agentProviders();
	}

	async deleteAgentProvider(
		providerId: string,
		actingUserId: string,
	): Promise<AgentProviderSettings> {
		await this.db.$transaction(async (tx) => {
			await requireWorkspaceAdmin(tx, actingUserId);
			const provider = await tx.agentModelProvider.findUnique({
				where: { id: providerId },
				select: { id: true },
			});
			if (!provider)
				throw new BadRequestException("That provider no longer exists.");
			await tx.agentModelProvider.delete({ where: { id: providerId } });
		});
		this.logger.log({ message: "Agent model provider removed", providerId });
		return this.agentProviders();
	}

	async researchProvider(): Promise<ResearchProviderSettings> {
		const provider = await readStoredResearchProvider(this.db);
		const configured = provider
			? provider.kind === "tavily" ||
				Boolean(provider.encryptedApiKey || provider.legacyApiKey)
			: false;
		return {
			configured,
			kind: provider?.kind ?? null,
			hint:
				provider?.apiKeyHint ??
				(provider?.legacyApiKey ? maskKey(provider.legacyApiKey) : null),
			keyless:
				configured && provider?.kind === "tavily" && !provider.encryptedApiKey,
			credentialStorageAvailable: this.credentials.isConfigured(),
			presets: RESEARCH_PROVIDER_PRESETS,
		};
	}

	private async normalizeProvider(
		input: AgentProviderInput,
		db: Pick<Db, "agentModelProvider"> = this.db,
	): Promise<{
		runtime: AgentProviderRuntimeConfig;
		apiKey: string | null;
	}> {
		const preset = agentProviderPreset(input.kind);
		const existing = input.id
			? await db.agentModelProvider.findUnique({ where: { id: input.id } })
			: null;
		if (input.id && !existing) {
			throw new BadRequestException("That provider no longer exists.");
		}

		const protocol = input.kind === "custom" ? input.protocol : preset.protocol;
		if (input.kind === "custom" && protocol === "gateway") {
			throw new BadRequestException(
				"A custom provider must use OpenAI, Anthropic, or Google protocol compatibility.",
			);
		}
		const baseUrl = input.baseUrl ?? preset.baseUrl;
		if (!baseUrl) {
			throw new BadRequestException("Enter the provider base URL.");
		}

		const suppliedApiKey = input.apiKey?.trim() || null;
		const apiKey = suppliedApiKey
			? suppliedApiKey
			: existing?.encryptedApiKey
				? this.credentials.decrypt(existing.encryptedApiKey)
				: null;
		if (preset.apiKeyRequired && !apiKey) {
			throw new BadRequestException("Enter an API key for this provider.");
		}
		if (!apiKey && !["openai-chat", "openai-responses"].includes(protocol)) {
			throw new BadRequestException(
				"Keyless custom providers must use an OpenAI-compatible protocol.",
			);
		}

		return {
			apiKey,
			runtime: {
				kind: input.kind,
				protocol,
				baseUrl,
				apiKey,
				modelId: input.modelId,
				contextWindowTokens: input.contextWindowTokens,
			},
		};
	}

	async setResearchProvider(
		input: SetResearchProviderInput,
		actingUserId: string,
	): Promise<ResearchProviderSettings> {
		await requireWorkspaceAdmin(this.db, actingUserId);
		const apiKey = input.apiKey?.trim() || null;
		if (input.kind === "context" && !apiKey) {
			throw new BadRequestException("Context.dev requires an API key.");
		}

		const encryptedResearchApiKey = apiKey
			? this.credentials.encrypt(apiKey)
			: null;
		const researchApiKeyHint = apiKey ? maskKey(apiKey) : null;
		const aiEnabled = await readWorkspaceAiEnabled(this.db);
		const check = aiEnabled
			? await this.researchVerification.verify({ kind: input.kind, apiKey })
			: null;
		if (check?.outcome === "invalid") {
			throw new BadRequestException(check.reason);
		}
		await this.db.appSetting.upsert({
			where: { id: SETTINGS_ID },
			create: {
				id: SETTINGS_ID,
				researchProviderKind: input.kind,
				encryptedResearchApiKey,
				researchApiKeyHint,
				contextDevApiKey: null,
			},
			update: {
				researchProviderKind: input.kind,
				encryptedResearchApiKey,
				researchApiKeyHint,
				contextDevApiKey: null,
			},
		});

		this.logger.log({
			message: "Research provider saved",
			kind: input.kind,
			keyless: apiKey === null,
			verified: check?.outcome === "valid",
		});

		if (!aiEnabled) return this.researchProvider();

		void this.backfill
			.run("companies")
			.then(({ queued, remaining }) => {
				if (queued > 0) {
					this.logger.log({
						message: "Queued research waiting on a provider",
						queued,
						remaining,
					});
				}
			})
			.catch((error: unknown) => {
				this.logger.warn(
					{ message: "Could not queue the waiting research" },
					error instanceof Error ? error.stack : String(error),
				);
			});

		return this.researchProvider();
	}
}
