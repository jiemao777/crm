import { plainToInstance, Type } from "class-transformer";
import {
	IsEnum,
	IsInt,
	IsOptional,
	IsString,
	IsUrl,
	Matches,
	Max,
	Min,
	MinLength,
	validateSync,
} from "class-validator";

export enum NodeEnv {
	Development = "development",
	Production = "production",
	Test = "test",
}

export class EnvironmentVariables {
	@IsOptional()
	@Matches(/^[a-z][a-z0-9-]{0,47}$/)
	AUTH_COOKIE_PREFIX?: string;

	@IsOptional()
	@Matches(/^(true|false)$/)
	WORKSPACE_EXTERNAL_ACCESS_ENABLED?: string;

	@IsOptional()
	@Matches(/^(true|false)$/)
	SUPPLIER_DIRECTORY_READ_FOR_MEMBERS?: string;

	@IsOptional()
	@IsString()
	CUSTOMER_NOTIFICATION_SMTP_HOST?: string;
	@IsOptional()
	@IsString()
	CUSTOMER_NOTIFICATION_SMTP_PORT?: string;
	@IsOptional()
	@IsString()
	CUSTOMER_NOTIFICATION_FROM?: string;
	@IsOptional()
	@IsString()
	CUSTOMER_NOTIFICATION_SMTP_USER?: string;
	@IsOptional()
	@IsString()
	CUSTOMER_NOTIFICATION_SMTP_PASSWORD?: string;
	@IsOptional()
	@IsString()
	MAIL_SEND_QUEUE_ENABLED?: string;

	@IsOptional()
	@IsString()
	MAIL_IMPORT_STORAGE_DIR?: string;

	@IsOptional()
	@IsString()
	CUSTOMER_DOCUMENT_STORAGE_DIR?: string;
	@IsOptional()
	@IsString()
	ORDER_DOCUMENT_PDF_CONVERTER_PATH?: string;
	@IsOptional()
	@IsString()
	PDF_EDITOR_CJK_FONT_PATH?: string;
	@IsOptional()
	@IsString()
	PDF_EDITOR_CJK_SERIF_FONT_PATH?: string;
	@IsOptional()
	@IsString()
	PDF_EDITOR_LATIN_SANS_FONT_PATH?: string;
	@IsOptional()
	@IsString()
	PDF_EDITOR_LATIN_SERIF_FONT_PATH?: string;
	@IsOptional()
	@IsString()
	PDF_EDITOR_LATIN_SERIF_BOLD_FONT_PATH?: string;
	@IsOptional()
	@IsString()
	CUSTOMER_EXPORT_STORAGE_DIR?: string;
	@IsOptional()
	@IsString()
	PDF_TOOL_STORAGE_DIR?: string;
	@IsOptional()
	@IsString()
	PDF_QPDF_PATH?: string;
	@IsOptional()
	@IsString()
	PDF_OFFICE_CONVERTER_PATH?: string;
	@IsOptional()
	@IsString()
	PDF_DOCX_CONVERTER_PYTHON_PATH?: string;
	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(1000000)
	PDF_TOOL_RETENTION_DAYS?: number;
	@IsOptional()
	@IsString()
	PRODUCT_IMAGE_STORAGE_DIR?: string;
	@IsOptional()
	@IsString()
	CUSTOMER_EXPORT_QUEUE_ENABLED?: string;

	@IsOptional()
	@IsString()
	MAIL_TRACKING_PUBLIC_URL?: string;

	@IsEnum(NodeEnv)
	NODE_ENV: NodeEnv = NodeEnv.Development;

	@Type(() => Number)
	@IsInt()
	@Min(1)
	@Max(65535)
	PORT = 3001;

	@IsString()
	@MinLength(1, {
		message:
			"DATABASE_URL is required. `docker compose up -d` starts one, or set it to any Postgres connection string.",
	})
	DATABASE_URL!: string;

	@IsString()
	@MinLength(32, {
		message:
			"BETTER_AUTH_SECRET must be at least 32 characters. Generate one with: openssl rand -base64 32",
	})
	BETTER_AUTH_SECRET!: string;

	@IsOptional()
	@IsUrl({
		require_tld: false,
		require_protocol: true,
		protocols: ["http", "https"],
	})
	BETTER_AUTH_URL?: string;

	@IsString()
	@MinLength(1, {
		message:
			'ALLOWED_SIGN_IN is required — it is the only thing deciding who can sign in. Set it to your email domain, e.g. ALLOWED_SIGN_IN="acme.com", or to a single address for a one-person install.',
	})
	ALLOWED_SIGN_IN!: string;

	@IsOptional()
	@IsString()
	GOOGLE_CLIENT_ID?: string;

	@IsOptional()
	@IsString()
	GOOGLE_CLIENT_SECRET?: string;

	@IsOptional()
	@IsUrl({ require_tld: false })
	API_URL?: string;

	@IsOptional()
	@IsString()
	APP_URL?: string;

	@IsOptional()
	@IsString()
	AUTH_COOKIE_DOMAIN?: string;

	@IsOptional()
	@IsString()
	REDIS_URL?: string;

	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(0)
	CACHE_TTL_MS?: number;

	@IsOptional()
	@IsString()
	@MinLength(16, {
		message: "CRON_SECRET must be at least 16 characters.",
	})
	CRON_SECRET?: string;

	@IsOptional()
	@IsString()
	CREDENTIALS_ENCRYPTION_KEY?: string;

	@IsOptional()
	@IsString()
	MAIL_CREDENTIALS_ENCRYPTION_KEY?: string;

	@IsOptional()
	@IsString()
	BLOB_READ_WRITE_TOKEN?: string;

	@IsOptional()
	@IsString()
	WEB_PUSH_PUBLIC_KEY?: string;

	@IsOptional()
	@IsString()
	WEB_PUSH_PRIVATE_KEY?: string;

	@IsOptional()
	@IsString()
	WEB_PUSH_SUBJECT?: string;

	@IsOptional()
	@IsUrl(
		{ require_tld: false, require_protocol: true },
		{
			message:
				"AGENT_URL must be a full URL with a scheme, like http://127.0.0.1:2000.",
		},
	)
	AGENT_URL?: string;

	@IsOptional()
	@IsString()
	AGENT_BRIDGE_SECRET?: string;

	@IsOptional()
	@IsString()
	ZAI_MODEL?: string;

	@IsOptional()
	@IsString()
	AGENT_BACKGROUND_TASKS_ENABLED?: string;

	@IsOptional()
	@IsString()
	MAIL_SENDING_ENABLED?: string;

	@IsOptional()
	@IsString()
	MAIL_AUTO_SYNC_ENABLED?: string;

	@IsOptional()
	@IsString()
	MAIL_DRAFT_SYNC_ENABLED?: string;

	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(30)
	@Max(3600)
	MAIL_SYNC_INTERVAL_SECONDS?: number;

	@IsOptional()
	@IsString()
	EXCHANGE_RATE_AUTO_SYNC_ENABLED?: string;
}

export function validateEnv(
	config: Record<string, unknown>,
): EnvironmentVariables {
	const validated = plainToInstance(EnvironmentVariables, config, {
		enableImplicitConversion: true,
		exposeDefaultValues: true,
	});

	const errors = validateSync(validated, {
		skipMissingProperties: false,
		whitelist: false,
	});

	if (errors.length > 0) {
		const details = errors
			.map((error) => Object.values(error.constraints ?? {}).join(", "))
			.join("\n  - ");

		throw new Error(
			`Invalid environment configuration:\n  - ${details}\n\nSee .env.example at the root of the repo.`,
		);
	}

	return validated;
}
