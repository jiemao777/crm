"use client";

import { IngchoWordmark } from "@crm/ui/components/ingcho-wordmark";
import Logo from "@crm/ui/components/logo";
import { useUiStyle } from "@crm/ui/hooks/use-ui-style";
import Link from "next/link";
import type { ReactNode } from "react";
import { AppearanceMenu } from "@/components/appearance-menu";
import { AuthShader } from "@/components/auth-shader";
import { LanguageMenu } from "@/components/language-menu";
import { TranslatedText } from "@/components/translated-text";
import { useLanguage } from "@/lib/i18n";

export function AuthShellSwitch({
	ingchoBrand,
	appTitle,
	children,
}: {
	ingchoBrand: boolean;
	appTitle: string;
	children: ReactNode;
}) {
	const { uiStyle } = useUiStyle();
	const { language } = useLanguage();
	const en = language === "en";
	const brandLabel = /\bcrm$/i.test(appTitle) ? appTitle : `${appTitle} CRM`;
	const monogram = appTitle.trim().charAt(0).toUpperCase() || "P";

	if (uiStyle === "lark") {
		return (
			<main
				data-slot="lark-auth"
				className="grid min-h-svh bg-card text-foreground md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]"
			>
				<section
					className="relative hidden min-h-svh flex-col justify-between overflow-hidden p-10 text-white md:flex"
					style={{
						background:
							"linear-gradient(145deg, color-mix(in oklch, var(--primary), black 18%), var(--primary) 55%, color-mix(in oklch, var(--primary) 60%, #8b5cf6))",
					}}
				>
					<div
						aria-hidden="true"
						className="pointer-events-none absolute inset-0"
						style={{
							backgroundImage:
								"linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px)",
							backgroundSize: "36px 36px",
							maskImage:
								"radial-gradient(circle at 80% 20%, #000, transparent 72%)",
							WebkitMaskImage:
								"radial-gradient(circle at 80% 20%, #000, transparent 72%)",
						}}
					/>

					<div className="relative flex items-center">
						<Link
							href="/"
							aria-label="Homepage"
							className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-white"
						>
							{ingchoBrand ? (
								<span className="brightness-0 invert">
									<IngchoWordmark />
								</span>
							) : (
								<>
									<span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-white/20 text-sm font-bold text-white">
										{monogram}
									</span>
									<span>{brandLabel}</span>
								</>
							)}
						</Link>
					</div>

					<div className="relative my-auto flex max-w-lg flex-col gap-3">
						<h1 className="text-[30px]/10 font-bold tracking-tight text-balance">
							{en ? (
								<>
									Customers, mail & orders
									<br />
									all in one workspace
								</>
							) : (
								<>
									客户、邮件、订单
									<br />
									一个工作台全搞定
								</>
							)}
						</h1>
						<p className="max-w-md text-sm/6 text-white/85">
							{en
								? "Purpose-built CRM for global trade teams — keeping every follow-up clear and traceable."
								: "为外贸团队打造的客户管理系统，让每一次跟进都有迹可循。"}
						</p>
					</div>

					<div className="relative text-xs text-white/70">
						© 2026 {appTitle}
					</div>
				</section>

				<section className="flex min-h-svh flex-col bg-card px-6 py-8 sm:px-10 lg:px-14">
					<div className="flex items-center justify-end gap-1.5">
						<AppearanceMenu />
						<LanguageMenu />
					</div>

					<div className="flex flex-1 items-center justify-center py-10">
						<div className="flex w-full max-w-[340px] flex-col gap-4 [&_[data-slot=button]]:h-9.5 [&_[data-slot=input]]:h-9.5 [&_form_[data-slot=button]]:w-full">
							{children}
						</div>
					</div>
				</section>
			</main>
		);
	}

	return (
		<main className="grid min-h-svh bg-background text-foreground lg:grid-cols-[minmax(0,1fr)_minmax(420px,520px)]">
			<section className="relative hidden min-h-svh overflow-hidden bg-muted p-8 lg:flex lg:flex-col xl:p-12">
				<AuthShader />

				<div className="relative flex gap-2 text-sm/5">
					<Link href="/" aria-label="Homepage" className="flex">
						{ingchoBrand ? (
							<IngchoWordmark />
						) : (
							<Logo className="size-5 shrink-0" />
						)}
					</Link>
				</div>

				<div className="relative my-auto flex max-w-lg flex-col gap-8">
					<div className="flex flex-col gap-4">
						<p className="font-mono text-xs/4 text-muted-foreground uppercase">
							CRM
						</p>
						<h1 className="max-w-[14ch] text-5xl/14 font-semibold text-balance">
							<TranslatedText k="signin.hero" />
						</h1>
					</div>
				</div>
			</section>

			<section className="flex min-h-svh flex-col bg-background px-6 py-8 sm:px-10 lg:px-14">
				<div className="flex items-center justify-end gap-1.5">
					<AppearanceMenu />
					<LanguageMenu />
				</div>

				<div className="flex flex-1 items-center justify-center py-12">
					<div className="flex w-full max-w-sm flex-col gap-8">{children}</div>
				</div>
			</section>
		</main>
	);
}

export function AuthHeadingSwitch({
	emailSignIn,
	ingchoBrand,
	appTitle,
	title,
	description,
}: {
	ingchoBrand: boolean;
	appTitle: string;
	title: ReactNode;
	description: ReactNode;
	emailSignIn?: boolean;
}) {
	const { uiStyle } = useUiStyle();
	const { language } = useLanguage();
	const brandLabel = /\bcrm$/i.test(appTitle) ? appTitle : `${appTitle} CRM`;
	const monogram = appTitle.trim().charAt(0).toUpperCase() || "P";

	if (uiStyle === "lark") {
		return (
			<div className="flex flex-col gap-3 text-left">
				<Link
					href="/"
					aria-label="Homepage"
					className="flex items-center gap-2 text-base font-bold tracking-tight md:hidden"
				>
					{ingchoBrand ? (
						<IngchoWordmark />
					) : (
						<>
							<span className="flex size-6.5 shrink-0 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
								{monogram}
							</span>
							<span>{brandLabel}</span>
						</>
					)}
				</Link>
				<div className="flex flex-col gap-1">
					<h2 className="text-[22px]/7 font-semibold tracking-tight text-balance">
						{emailSignIn
							? language === "en"
								? "Sign in to your workspace"
								: "登录工作区"
							: title}
					</h2>
					<p className="max-w-[34ch] text-[13px]/5 text-muted-foreground text-pretty">
						{emailSignIn
							? language === "en"
								? "Continue with your work email"
								: "使用企业邮箱继续"
							: description}
					</p>
				</div>
			</div>
		);
	}

	return (
		<div className="flex flex-col gap-3 text-left">
			<Link href="/" aria-label="Homepage" className="flex">
				{ingchoBrand ? (
					<IngchoWordmark />
				) : (
					<Logo className="size-6 shrink-0" />
				)}
			</Link>
			<div className="flex flex-col gap-1">
				<h2 className="text-2xl/8 font-semibold tracking-tight text-balance">
					{title}
				</h2>
				<p className="max-w-[32ch] text-sm/5 text-muted-foreground text-pretty">
					{description}
				</p>
			</div>
		</div>
	);
}
