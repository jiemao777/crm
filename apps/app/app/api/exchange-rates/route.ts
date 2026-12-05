import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

type FxSnapshot = {
	usdCny: number;
	eurCny: number;
	updatedAt: string;
};

const CACHE_TTL_MS = 60 * 60 * 1000;
let cached: { value: FxSnapshot; expiresAt: number } | null = null;

async function fetchOpenErApi(): Promise<FxSnapshot | null> {
	try {
		const res = await fetch("https://open.er-api.com/v6/latest/USD", {
			signal: AbortSignal.timeout(4000),
			cache: "no-store",
		});
		if (!res.ok) return null;
		const body = (await res.json()) as {
			rates?: Record<string, number>;
			time_last_update_utc?: string;
		};
		const cny = body.rates?.CNY;
		const eur = body.rates?.EUR;
		if (
			typeof cny !== "number" ||
			typeof eur !== "number" ||
			cny <= 0 ||
			eur <= 0
		) {
			return null;
		}
		return {
			usdCny: Number(cny.toFixed(4)),
			eurCny: Number((cny / eur).toFixed(4)),
			updatedAt: body.time_last_update_utc ?? new Date().toISOString(),
		};
	} catch {
		return null;
	}
}

async function fetchFrankfurter(): Promise<FxSnapshot | null> {
	try {
		const res = await fetch(
			"https://api.frankfurter.dev/v1/latest?base=USD&symbols=CNY,EUR",
			{
				signal: AbortSignal.timeout(4000),
				cache: "no-store",
			},
		);
		if (!res.ok) return null;
		const body = (await res.json()) as {
			rates?: Record<string, number>;
			date?: string;
		};
		const cny = body.rates?.CNY;
		const eur = body.rates?.EUR;
		if (
			typeof cny !== "number" ||
			typeof eur !== "number" ||
			cny <= 0 ||
			eur <= 0
		) {
			return null;
		}
		return {
			usdCny: Number(cny.toFixed(4)),
			eurCny: Number((cny / eur).toFixed(4)),
			updatedAt: body.date ?? new Date().toISOString(),
		};
	} catch {
		return null;
	}
}

async function loadFx(): Promise<FxSnapshot | null> {
	const now = Date.now();
	if (cached && cached.expiresAt > now) {
		return cached.value;
	}
	const fresh = (await fetchOpenErApi()) ?? (await fetchFrankfurter());
	if (fresh) {
		cached = { value: fresh, expiresAt: now + CACHE_TTL_MS };
		return fresh;
	}
	return cached?.value ?? null;
}

export async function GET(): Promise<Response> {
	const session = await getSession();
	if (!session) {
		return Response.json({ error: "Not signed in." }, { status: 401 });
	}
	const snapshot = await loadFx();
	return Response.json(
		snapshot ?? { usdCny: null, eurCny: null, updatedAt: null },
		{ headers: { "cache-control": "private, max-age=300" } },
	);
}
