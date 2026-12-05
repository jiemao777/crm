import {
	createEmailDocument,
	EMAIL_FRAME_SANDBOX,
} from "@crm/ui/lib/email-html";

function check(condition: unknown, message: string): asserts condition {
	if (!condition) throw new Error(message);
}

async function runBrowserChecks() {
	const fixture = `<html><head><style>
		body { background: rgb(242, 247, 247); }
		@media (max-width: 620px) { .wrapper { width: 100% !important; } }
		</style></head><body>
		<table width="600" border="0" cellpadding="0" cellspacing="0" class="wrapper">
		<tr><td style="padding:20px;">Newsletter</td></tr></table>
		<script>window.parent.__emailScriptExecuted = true</script>
		<img onerror="window.parent.__emailScriptExecuted = true">
		<a href="javascript:alert(1)" target="_top">Unsafe link</a>
		<form action="https://example.com"><input name="secret"></form>
		<iframe src="https://example.com"></iframe>
		<meta http-equiv="refresh" content="0;url=https://example.com">
		<base href="https://example.com">
		<img src="https://tracking.example.test/api/mail-tracking/open/${"a1".repeat(24)}.gif" data-tracker="own">
		<img src="/api/mail-tracking/open/${"b2".repeat(24)}.gif?cache=1">
		<img src="https://tracking.example.test/%61pi/mail-tracking/open/${"c3".repeat(24)}.gif">
		<img src="https://example.test/logo.png" alt="Ordinary logo">
		</body></html>`;
	const html = createEmailDocument(fixture);
	const parsed = new DOMParser().parseFromString(html, "text/html");
	check(
		parsed.querySelector("table")?.getAttribute("width") === "600",
		"Table width was removed",
	);
	check(
		parsed.querySelector("td")?.getAttribute("style") === "padding:20px;",
		"Inline layout was removed",
	);
	check(
		parsed.querySelector("style")?.textContent?.includes("color-scheme"),
		"Frame defaults are missing",
	);
	check(
		[...parsed.querySelectorAll("style")].some((style) =>
			style.textContent?.includes("@media"),
		),
		"Responsive email CSS was removed",
	);
	check(
		!parsed.querySelector("script,form,input,iframe,[onerror]"),
		"Active content survived sanitization",
	);
	check(
		!parsed.querySelector('a[href^="javascript:"]'),
		"Unsafe URL survived sanitization",
	);
	check(
		!parsed.querySelector('meta[http-equiv="refresh"],base[href]'),
		"Untrusted navigation metadata survived",
	);
	check(
		![...parsed.querySelectorAll("img[src]")].some((image) =>
			image.getAttribute("src")?.includes("mail-tracking/open/"),
		),
		"CRM tracking images survived and could count the sender's own view",
	);
	check(
		parsed.querySelector('img[alt="Ordinary logo"]')?.getAttribute("src") ===
			"https://example.test/logo.png",
		"A regular remote image was removed",
	);
	check(
		parsed
			.querySelector('meta[http-equiv="Content-Security-Policy"]')
			?.getAttribute("content")
			?.includes("script-src 'none'"),
		"Content security policy is missing",
	);

	const frame = document.createElement("iframe");
	frame.setAttribute("sandbox", EMAIL_FRAME_SANDBOX);
	frame.setAttribute("aria-hidden", "true");
	frame.style.cssText = "position:absolute;left:-10000px;width:720px;border:0";
	frame.srcdoc = html;
	try {
		await new Promise<void>((resolve, reject) => {
			const timer = setTimeout(
				() => reject(new Error("Test email did not load")),
				5000,
			);
			frame.onload = () => {
				clearTimeout(timer);
				resolve();
			};
			document.body.append(frame);
		});
		const root = frame.contentDocument;
		const view = frame.contentWindow;
		check(root && view, "Email document is inaccessible");
		const table = root.querySelector("table");
		const cell = root.querySelector("td");
		check(table && cell, "Email layout is missing");
		check(
			view.getComputedStyle(cell).borderTopWidth === "0px",
			"CRM table borders leaked into email",
		);
		check(
			Math.round(table.getBoundingClientRect().width) === 600,
			"Desktop email width changed",
		);
		check(
			view.getComputedStyle(root.body).backgroundColor === "rgb(242, 247, 247)",
			"Email CSS is missing",
		);
		frame.style.width = "360px";
		check(
			table.getBoundingClientRect().width <= 360,
			"Responsive email overflows on narrow screens",
		);
		return { passed: true, checks: 16 };
	} finally {
		frame.remove();
	}
}

(
	globalThis as typeof globalThis & {
		__emailHtmlRegression: Promise<{ passed: boolean; checks: number }>;
	}
).__emailHtmlRegression = runBrowserChecks();
