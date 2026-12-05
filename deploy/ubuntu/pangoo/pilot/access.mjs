import { SQL } from "bun";

const origin = "https://crm.pangoogroup.com";
const internalOrigin = "https://192.168.0.222:3300";
const api = "http://127.0.0.1:3301/api/auth";
if (!process.env.PILOT_ACCESS_DATABASE_URL) throw new Error("Missing external access database URL");
const db = new SQL(process.env.PILOT_ACCESS_DATABASE_URL);
const tokenName = "__Secure-crm-pangoo.session_token";
const attempts = new Map();
const loginPath = "/_pangoo/login";
const form = `<!doctype html>
<html lang="zh-CN" translate="no">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="google" content="notranslate">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="PANGOO">
<link rel="manifest" href="/site.webmanifest?v=pangoo-mobile-20261128">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=pangoo-mobile-20261128">
<title>登录 · PANGOO</title>
<style>
*,*::before,*::after{box-sizing:border-box}
html,body{height:100%;margin:0;background:#ffffff;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;-webkit-font-smoothing:antialiased}
.shell{display:grid;min-height:100svh;grid-template-columns:1fr;background:#ffffff}
.brand{display:none;position:relative;min-height:100svh;flex-direction:column;justify-content:space-between;overflow:hidden;padding:40px;color:#ffffff;background:linear-gradient(145deg,#1d4ed8,#2563eb 55%,#5b5ce6);background:linear-gradient(145deg,color-mix(in oklch,#2563eb,black 18%),#2563eb 55%,color-mix(in oklch,#2563eb 60%,#8b5cf6))}
.brand-grid{position:absolute;inset:0;pointer-events:none;background-image:linear-gradient(rgba(255,255,255,0.08) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,0.08) 1px,transparent 1px);background-size:36px 36px;-webkit-mask-image:radial-gradient(circle at 80% 20%,#000,transparent 72%);mask-image:radial-gradient(circle at 80% 20%,#000,transparent 72%)}
.brand-top{position:relative;display:flex;align-items:center;gap:10px;font-size:18px;font-weight:700;letter-spacing:-0.015em;color:#ffffff}
.badge{display:inline-flex;width:28px;height:28px;flex-shrink:0;align-items:center;justify-content:center;border-radius:8px;background:rgba(255,255,255,0.2);font-size:14px;font-weight:700;color:#ffffff}
.brand-hero{position:relative;margin:auto 0;max-width:512px;display:flex;flex-direction:column;gap:12px}
.brand-hero h1{margin:0;font-size:30px;line-height:40px;font-weight:700;letter-spacing:-0.02em}
.brand-hero p{margin:0;max-width:448px;font-size:14px;line-height:24px;color:rgba(255,255,255,0.85)}
.brand-foot{position:relative;font-size:12px;color:rgba(255,255,255,0.7)}
.panel{display:flex;min-height:100svh;flex-direction:column;background:#ffffff;padding:32px 24px}
.panel-inner{display:flex;flex:1;align-items:center;justify-content:center;padding:40px 0}
.box{width:100%;max-width:340px;display:flex;flex-direction:column;gap:16px}
.mobile-brand{display:flex;align-items:center;gap:8px;font-size:16px;font-weight:700;letter-spacing:-0.015em;color:#0f172a;margin-bottom:4px}
.mobile-badge{display:inline-flex;width:26px;height:26px;align-items:center;justify-content:center;border-radius:8px;background:#2563eb;color:#ffffff;font-size:12px;font-weight:700}
.heading{display:flex;flex-direction:column;gap:4px}
.heading h2{margin:0;font-size:22px;line-height:28px;font-weight:600;letter-spacing:-0.02em;color:#0f172a}
.heading p{margin:0;font-size:13px;line-height:20px;color:#64748b}
form{display:flex;flex-direction:column;gap:16px}
.fields{display:flex;flex-direction:column;gap:14px}
.field{display:flex;flex-direction:column;gap:6px}
label{font-size:13px;font-weight:500;color:#0f172a}
input{width:100%;height:38px;padding:0 12px;border:1px solid #d1d5db;border-radius:8px;background:#ffffff;color:#0f172a;font:inherit;font-size:14px;outline:none;transition:border-color .15s,box-shadow .15s}
input::placeholder{color:#94a3b8}
input:focus{border-color:#2563eb;box-shadow:0 0 0 3px rgba(37,99,235,0.16)}
button{width:100%;height:38px;border:none;border-radius:8px;background:#2563eb;color:#ffffff;font:inherit;font-size:14px;font-weight:500;cursor:pointer;transition:background .15s}
button:hover{background:#1d4ed8}
button:active{background:#1e40af}
@media (max-width:767px){
  input,button{min-height:44px;font-size:16px}
}
@media (min-width:768px){
  .shell{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr)}
  .brand{display:flex}
  .mobile-brand{display:none}
  .panel{padding:32px 40px}
}
@media (min-width:1024px){
  .panel{padding:32px 56px}
}
</style>
</head>
<body>
<main class="shell">
  <section class="brand">
    <div class="brand-grid" aria-hidden="true"></div>
    <div class="brand-top">
      <span class="badge">P</span>
      <span>PANGOO CRM</span>
    </div>
    <div class="brand-hero">
      <h1>客户、邮件、订单<br>一个工作台全搞定</h1>
      <p>为外贸团队打造的客户管理系统，让每一次跟进都有迹可循。</p>
    </div>
    <div class="brand-foot">© 2026 PANGOO</div>
  </section>
  <section class="panel">
    <div class="panel-inner">
      <div class="box">
        <div class="mobile-brand">
          <span class="mobile-badge">P</span>
          <span>PANGOO CRM</span>
        </div>
        <div class="heading">
          <h2>登录工作区</h2>
          <p>使用企业邮箱继续</p>
        </div>
        <form method="post" action="/_pangoo/login">
          <div class="fields">
            <div class="field">
              <label for="email">邮箱</label>
              <input id="email" name="email" type="email" placeholder="you@company.com" autocomplete="username" autocapitalize="none" spellcheck="false" enterkeyhint="next" required>
            </div>
            <div class="field">
              <label for="password">密码</label>
              <input id="password" name="password" type="password" placeholder="••••••••" autocomplete="current-password" enterkeyhint="go" required>
            </div>
          </div>
          <button type="submit">登录</button>
        </form>
      </div>
    </div>
  </section>
</main>
</body>
</html>`;

function response(body, status, headers = {}) {
	return new Response(body, { status, headers: {
		"cache-control": "private, no-store",
		"content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; manifest-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
		"x-content-type-options": "nosniff",
		...headers,
	} });
}

function onlyToken(raw = "") {
	const found = raw.split(";").map(value => value.trim()).filter(value => value.startsWith(tokenName + "="));
	if (found.length !== 1 || !/^[A-Za-z0-9._%+=\/-]{1,2048}$/.test(found[0].slice(tokenName.length + 1))) return null;
	return found[0];
}

async function eligibleId(email) {
	const rows = await db`SELECT id FROM public."externalAccessMember" WHERE email = ${email} LIMIT 2`;
	return rows.length === 1 ? rows[0].id : null;
}

const pendingChecks = new Map();

class VerificationBusy extends Error {
	constructor(headers) {
		super("Verification busy");
		const seconds = headers.get("retry-after") ?? headers.get("x-retry-after");
		this.seconds = seconds && /^\d{1,4}$/.test(seconds) ? Math.max(1, Number(seconds)) : 10;
	}
}

function check(token) {
	const pending = pendingChecks.get(token);
	if (pending) return pending;
	const next = verifySession(token).finally(() => pendingChecks.delete(token));
	pendingChecks.set(token, next);
	return next;
}

async function verifySession(token) {
	const result = await fetch(api + "/get-session?disableCookieCache=true&disableRefresh=true", {
		headers: { cookie: token }, redirect: "error", signal: AbortSignal.timeout(7000),
	});
	if (result.status === 429) throw new VerificationBusy(result.headers);
	if (result.status === 401 || result.status === 403) return false;
	if (!result.ok) throw new Error("Session service unavailable");
	const session = await result.json();
	const user = session?.user;
	if (!user?.id || !user.emailVerified || !user.email || session?.session?.userId !== user.id) return false;
	const expires = Date.parse(session.session.expiresAt);
	if (!(expires > Date.now())) return false;
	return await eligibleId(user.email.toLowerCase()) === user.id;
}

function admitAttempt(address) {
	const now = Date.now();
	const recent = (attempts.get(address) ?? []).filter(time => time > now - 60000);
	if (recent.length >= 5 || (attempts.get("*") ?? []).filter(time => time > now - 60000).length >= 35) return false;
	attempts.set(address, [...recent, now]);
	attempts.set("*", [...(attempts.get("*") ?? []).filter(time => time > now - 60000), now]);
	return true;
}

setInterval(() => {
	const now = Date.now();
	for (const [key, times] of attempts) if (times.at(-1) <= now - 60000) attempts.delete(key);
}, 60000).unref();

Bun.serve({
	hostname: "127.0.0.1", port: 19331, maxRequestBodySize: 8192,
	async fetch(req) {
		const path = new URL(req.url).pathname;
		const requestOrigin = req.headers.get("origin");
		try {
			if (path === loginPath && req.method === "GET") return response(form, 200, { "content-type": "text/html; charset=utf-8" });
			if (path === loginPath && req.method === "POST") {
				if (requestOrigin !== origin || req.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded") return response("Forbidden", 403);
				if (!admitAttempt(req.headers.get("x-pilot-client") || "unknown")) return response("稍后再试", 429, { "retry-after": "60" });
				const data = new URLSearchParams(await req.text());
				const email = data.get("email")?.trim().toLowerCase();
				if (!email || !data.get("password")) return response("邮箱或密码无效", 403);
				const userId = await eligibleId(email);
				if (!userId) return response("邮箱或密码无效", 403);
				const result = await fetch(api + "/sign-in/email", {
					method: "POST", headers: { "content-type": "application/json", origin: internalOrigin },
					body: JSON.stringify({ email, password: data.get("password") }), redirect: "error", signal: AbortSignal.timeout(12000),
				});
				if (result.status === 429) throw new VerificationBusy(result.headers);
				if (result.status >= 500) throw new Error("Sign-in service unavailable");
				if (!result.ok) return response("登录失败，请检查邮箱和密码", 403);
				const user = (await result.json()).user;
				if (user?.id !== userId || user.email?.toLowerCase() !== email || user.emailVerified !== true) return response("Forbidden", 403);
				const cookie = result.headers.getSetCookie().find(value => value.startsWith(tokenName + "="));
				const token = cookie && onlyToken(cookie.split(";")[0]);
				if (!token || !await check(token)) return response("Forbidden", 403);
				return response(null, 303, { location: "/pangoo", "set-cookie": token + "; Path=/; HttpOnly; Secure; SameSite=Lax" });
			}
			if (path !== "/check" || req.method !== "GET") return response("Not found", 404);
			const method = req.headers.get("x-forwarded-method");
			if ((requestOrigin && requestOrigin !== origin) || (!["GET","HEAD"].includes(method) && requestOrigin !== origin)) return response("Forbidden", 403);
			const token = onlyToken(req.headers.get("cookie") ?? "");
			if (token && await check(token)) return response(null, 204, { "x-pangoo-verified-cookie": token });
			if (method === "GET" && req.headers.get("accept")?.includes("text/html")) return response(null, 303, { location: loginPath });
			return response("Unauthorized", 401);
		} catch (error) {
			if (error instanceof VerificationBusy)
				return response("登录核验繁忙，请在 " + error.seconds + " 秒后重试。", 429, { "retry-after": String(error.seconds), "content-type": "text/plain; charset=utf-8" });
			return response("登录服务暂不可用", 503);
		}
	},
});
