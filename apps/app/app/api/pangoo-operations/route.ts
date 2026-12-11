import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { z } from "zod";
import { operationsAccess, origins, views } from "@/lib/operations/model";
import { readEvents, readQueue } from "@/lib/operations/read";
import { getSession } from "@/lib/session";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
export const dynamic = "force-dynamic";
const params = z.object({
	mode: z.enum(["queue", "events"]).default("queue"),
	view: z.enum(views).default("pending"),
	q: z.string().trim().max(200).default(""),
	page: z.coerce.number().int().min(1).max(100000).default(1),
	pin: z.string().max(200).default(""),
	ownerId: z.string().max(200).default(""),
	origin: z.enum(origins).default("all"),
	since: z.iso.datetime().optional(),
	until: z.iso.datetime().optional(),
	afterAt: z.iso.datetime().optional(),
	afterId: z.string().max(350).default(""),
});
function json(value: unknown, status = 200) {
	return Response.json(value, {
		status,
		headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
	});
}
export async function GET(request: Request) {
	const session = await getSession();
	if (!session) return json({ error: "Unauthorized" }, 401);
	const parsed = params.safeParse(
		Object.fromEntries(new URL(request.url).searchParams),
	);
	if (!parsed.success) return json({ error: "Invalid parameters" }, 400);
	try {
		const [workspace, permission] = await Promise.all([
			db.organization.findUnique({
				where: { id: WORKSPACE_ID },
				select: { slug: true },
			}),
			getServerQueryClient().fetchQuery(
				getServerTrpc().access.me.queryOptions(),
			),
		]);
		if (
			permission.userId !== session.user.id ||
			!operationsAccess(workspace?.slug ?? "", session.user.email, permission)
				.eligible
		)
			return json({ error: "Forbidden" }, 403);
		const p = parsed.data;
		return json(
			p.mode === "queue"
				? await readQueue(db, p.view, p.q, p.page, p.pin, p.ownerId, p.origin)
				: await readEvents(
						db,
						p.since ? new Date(p.since) : null,
						p.until ? new Date(p.until) : null,
						p.afterAt ? new Date(p.afterAt) : null,
						p.afterId,
					),
		);
	} catch (error) {
		console.error(
			"Pangoo inquiry workbench read failed",
			error instanceof Error ? error.name : "error",
		);
		return json({ error: "Inquiry data unavailable" }, 503);
	}
}
