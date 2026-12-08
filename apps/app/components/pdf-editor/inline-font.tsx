import {
	createContext,
	useContext,
	useEffect,
	useMemo,
	useState,
	type ReactNode,
} from "react";
import type { TextEdit } from "./inline-text";

type Face = { name: string; ranges: [number, number][]; bold: boolean };
const OriginalFonts = createContext<
	((page: number, key: string) => Promise<Face | null>) | null
>(null);
export function InlineFonts({
	url,
	children,
}: {
	url: string;
	children: ReactNode;
}) {
	const registry = useMemo(() => {
		const cache = new Map<string, Promise<Face | null>>(),
			loaded = new Set<FontFace>();
		let controller = new AbortController();
		async function load(page: number, key: string) {
			const { signal } = controller;
			const path = new URL(url, location.href);
			path.pathname += "/font";
			path.search = new URLSearchParams({ page: String(page), key }).toString();
			const response = await fetch(path, { signal });
			if (!response.ok) return null;
			const data = await response.json();
			if (!data) return null;
			const name = "PdfOriginal" + crypto.randomUUID().replaceAll("-", "");
			const font = await new FontFace(
				name,
				Uint8Array.from(atob(data.data), (c) => c.charCodeAt(0)),
				{ weight: data.bold ? "700" : "400" },
			).load();
			if (signal.aborted) return null;
			loaded.add(font);
			document.fonts.add(font);
			return { name, ranges: data.ranges, bold: data.bold };
		}
		return {
			get: (page: number, key: string) => {
				const id = JSON.stringify([page, key]);
				if (!cache.has(id))
					cache.set(
						id,
						load(page, key).catch(() => null),
					);
				return cache.get(id)!;
			},
			stop: () => {
				controller.abort();
				controller = new AbortController();
				cache.clear();
				for (const font of loaded) document.fonts.delete(font);
				loaded.clear();
			},
		};
	}, [url]);
	useEffect(() => () => registry.stop(), [registry]);
	return (
		<OriginalFonts.Provider value={registry.get}>
			{children}
		</OriginalFonts.Provider>
	);
}

export function useInlineFont(e: TextEdit, text: string) {
	const registry = useContext(OriginalFonts);
	const [loaded, setLoaded] = useState<{ key: string; face: Face | null }>();
	const key = e.fontFamily === "auto" ? e.sourceFont : undefined;
	useEffect(() => {
		let active = true;
		if (key && registry)
			void registry(e.page, key).then((face) => {
				if (active) setLoaded({ key, face });
			});
		return () => {
			active = false;
		};
	}, [registry, e.page, key]);
	const match = e.fontFamily === "auto" ? e.detectedFamily : e.fontFamily;
	const fallback =
		match === "serif"
			? "PdfLatinSerif, PdfCjkSerif"
			: match === "sans"
				? "PdfLatinSans, PdfEditorCJK"
				: "PdfEditorCJK";
	const face = key && loaded?.key === key ? loaded.face : null;
	const family =
		face &&
		face.bold === !!e.bold &&
		Array.from(text).every(
			(c) =>
				c === "\n" ||
				face.ranges.some(
					([a, b]) => c.codePointAt(0)! >= a && c.codePointAt(0)! <= b,
				),
		)
			? face.name
			: fallback;
	const font = (e.bold ? "700 " : "400 ") + e.fontSize + "px " + family;
	const [, refresh] = useState(0);
	useEffect(() => {
		let active = true;
		void document.fonts.load(font, "国A").then(
			() => {
				if (active) refresh((n) => n + 1);
			},
			() => {},
		);
		return () => {
			active = false;
		};
	}, [font]);
	return { family, font };
}
