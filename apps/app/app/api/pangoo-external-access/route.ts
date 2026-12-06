import { readFile } from "node:fs/promises";
import { request as httpsRequest } from "node:https";
import { auth, WORKSPACE_ID } from "@crm/auth";
import { db } from "@crm/db";
import { z } from "zod";

type Login = { token: string; expires: number; email: string };
const sessions = new Map<string, Login>();
const change = z.object({ memberId: z.string().min(1), enabled: z.boolean() });
const row = z.object({
	id: z.string(),
	userId: z.string(),
	email: z.string().email(),
	externalAccessAllowed: z.boolean(),
});
const page = z.object({
	total: z.number().int().nonnegative(),
	rows: z.array(row),
});
class Fault extends Error {
	constructor(
		readonly status: number,
		message: string,
	) {
		super(message);
	}
}
function reply(value: unknown, status = 200) {
	return Response.json(value, {
		status,
		headers: { "Cache-Control": "private, no-store" },
	});
}
async function remote(path: string, token?: string, body?: unknown) {
	const authorityUrl = process.env.PANGOO_ACCESS_AUTHORITY_URL;
	const caFile = process.env.PANGOO_ACCESS_AUTHORITY_CA_FILE;
	if (!authorityUrl || !caFile) throw new Error("Invalid authority");
	const url = new URL(authorityUrl);
	if (url.protocol !== "https:" || url.username || url.password)
		throw new Error("Invalid authority");
	const ca = await readFile(caFile);
	return new Promise<{ data: unknown; cookies: string[] }>(
		(resolve, reject) => {
			const req = httpsRequest(
				new URL(path, url.origin),
				{
					method: body === undefined ? "GET" : "POST",
					ca,
					rejectUnauthorized: true,
					signal: AbortSignal.timeout(8000),
					headers: {
						origin: url.origin,
						"content-type": "application/json",
						...(token ? { cookie: token } : {}),
					},
				},
				(res) => {
					let raw = "";
					res
						.setEncoding("utf8")
						.on("data", (part) => {
							raw += part;
						})
						.on("error", reject)
						.on("end", () => {
							try {
								const status = res.statusCode ?? 503;
								if (status === 401)
									throw new Fault(401, "请验证 Ubuntu 管理员账号");
								if (status === 403)
									throw new Fault(403, "Ubuntu 拒绝了此操作，请检查管理员身份");
								if (status === 400)
									throw new Fault(
										400,
										"Ubuntu 未接受修改，请检查成员状态和邮箱验证",
									);
								if (status !== 200) throw new Error("Authority unavailable");
								resolve({
									data: JSON.parse(raw),
									cookies: res.headers["set-cookie"] ?? [],
								});
							} catch (error) {
								reject(error);
							}
						});
				},
			);
			req.on("error", reject);
			req.end(body === undefined ? undefined : JSON.stringify(body));
		},
	);
}
async function procedure(path: string, token: string, input?: unknown) {
	const { data } = await remote(`/api/trpc/workspace.${path}`, token, input);
	return z.object({ result: z.object({ data: z.unknown() }) }).parse(data)
		.result.data;
}
async function handle(req: Request) {
	let cached: { id: string; session: Login } | undefined;
	try {
		if (
			process.env.AUTH_COOKIE_PREFIX !== "crm-pangoo-local" ||
			!process.env.PANGOO_ACCESS_AUTHORITY_URL
		)
			return reply({}, 404);
		const host = req.headers.get("host");
		if (!host || !["localhost:3300", "127.0.0.1:3300"].includes(host))
			return reply({}, 403);
		if (
			req.method === "POST" &&
			(req.headers.get("origin") !== `http://${host}` ||
				!req.headers.get("content-type")?.startsWith("application/json"))
		)
			return reply({}, 403);
		const local = await auth.api.getSession({
			headers: req.headers,
			query: { disableCookieCache: true },
		});
		if (!local) return reply({ error: "请先登录 Windows 工作区" }, 403);
		const member = await db.member.findUnique({
			where: {
				organizationId_userId: {
					organizationId: WORKSPACE_ID,
					userId: local.user.id,
				},
			},
			select: {
				role: true,
				user: {
					select: { email: true, emailVerified: true, disabledAt: true },
				},
			},
		});
		if (
			!member ||
			!["admin", "owner"].includes(member.role) ||
			member.user.disabledAt ||
			!member.user.emailVerified
		)
			return reply({ error: "只有已验证的在职管理员可以管理外网访问" }, 403);
		const email = member.user.email.toLowerCase();
		const id = local.session.id;
		for (const [key, entry] of sessions)
			if (entry.expires <= Date.now()) sessions.delete(key);
		const input = req.method === "POST" ? await req.json() : null;
		let session = sessions.get(id);
		if (input?.action === "login") {
			const password = z.string().min(1).max(512).parse(input.password);
			const login = await remote("/api/auth/sign-in/email", undefined, {
				email,
				password,
			});
			const identity = z
				.object({
					user: z.object({ email: z.string(), emailVerified: z.literal(true) }),
				})
				.parse(login.data);
			if (identity.user.email.toLowerCase() !== email)
				throw new Fault(403, "两边的管理员邮箱不匹配");
			const token = login.cookies
				.map((c) => c.split(";")[0])
				.find((c) => c?.startsWith("__Secure-crm-pangoo.session_token="));
			if (!token) throw new Error("Missing authority session");
			session = {
				token,
				email,
				expires: Math.min(
					Date.now() + 8 * 3600_000,
					new Date(local.session.expiresAt).getTime(),
				),
			};
		} else if (session) {
			cached = { id, session };
		}
		if (!session || session.email !== email)
			return reply({ loginRequired: true }, 401);
		const authority = z
			.object({
				slug: z.literal("pangoo"),
				canManageExternalAccess: z.boolean(),
			})
			.parse(await procedure("get", session.token));
		if (!authority.canManageExternalAccess) {
			sessions.delete(id);
			throw new Fault(403, "Ubuntu 账号没有外网访问管理权限");
		}
		if (input?.action === "login") {
			sessions.set(id, session);
			return reply({ ok: true });
		}
		if (req.method === "POST") {
			const desired = change.parse(input);
			const result = z
				.object({ enabled: z.boolean() })
				.parse(await procedure("setExternalAccess", session.token, desired));
			if (result.enabled !== desired.enabled)
				throw new Error("Write not confirmed");
			return reply(result);
		}
		const members = [];
		let index = 1;
		while (true) {
			const query = encodeURIComponent(
				JSON.stringify({
					page: index,
					pageSize: 100,
					sort: "email",
					dir: "asc",
				}),
			);
			const part = page.parse(
				await procedure(`members?input=${query}`, session.token),
			);
			members.push(...part.rows);
			if (members.length >= part.total || !part.rows.length) break;
			index++;
		}
		return reply({ members });
	} catch (error) {
		if (error instanceof Fault) {
			if (
				error.status === 401 &&
				cached &&
				sessions.get(cached.id) === cached.session
			)
				sessions.delete(cached.id);
			return reply(
				{ error: error.message, loginRequired: error.status === 401 },
				error.status,
			);
		}
		return reply(
			{ error: "无法确认 Ubuntu 的权限状态，请检查连接并刷新。" },
			503,
		);
	}
}
export const GET = handle;
export const POST = handle;
