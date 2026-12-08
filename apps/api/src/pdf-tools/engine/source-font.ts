import { inflateSync } from "node:zlib";
import fontkit from "@pdf-lib/fontkit";
import {
	PDFArray,
	PDFDict,
	PDFName,
	PDFNumber,
	PDFRawStream,
	type PDFPage,
} from "pdf-lib";

const name = PDFName.of;
export function classifyFont(label: string, flags = 0, weight = 0, stem = 0) {
	const sans = /sans|simhei|hei|黑|雅黑|arial|helvetica/i.test(label);
	const serif = /simsun|宋|song|ming|明體|明体|serif|times|tinos/i.test(label);
	return {
		fontFamily:
			!sans && (serif || !!(flags & 2))
				? ("serif" as const)
				: ("sans" as const),
		bold:
			/bold|black|heavy|粗/i.test(label) ||
			weight >= 600 ||
			!!(flags & 262144) ||
			(!weight && stem >= 120),
	};
}

export function sourceFace(page: PDFPage, key: string) {
	const resources = page.node.Resources()?.lookupMaybe(name("Font"), PDFDict);
	const entry = resources?.keys().find((k) => k.toString().slice(1) === key);
	const resource = entry ? resources!.lookupMaybe(entry, PDFDict) : undefined;
	const descendant = resource
		?.lookupMaybe(name("DescendantFonts"), PDFArray)
		?.lookupMaybe(0, PDFDict);
	const font = descendant ?? resource;
	const descriptor = font?.lookupMaybe(name("FontDescriptor"), PDFDict);
	const number = (k: string) =>
		descriptor?.lookupMaybe(name(k), PDFNumber)?.asNumber() ?? 0;
	const labels = [resource, font, descriptor].map(
		(obj, i) =>
			obj
				?.lookupMaybe(name(i === 2 ? "FontName" : "BaseFont"), PDFName)
				?.decodeText() ?? "",
	);
	const raw = labels.join(" ");
	const bytes = Buffer.from(raw, "latin1");
	const label =
		raw +
		" " +
		new TextDecoder("utf-8").decode(bytes) +
		" " +
		new TextDecoder("gbk").decode(bytes);
	const style = classifyFont(
		label,
		number("Flags"),
		number("FontWeight"),
		number("StemV"),
	);
	const stream =
		descriptor?.lookup(name("FontFile2")) ??
		descriptor?.lookup(name("FontFile3"));
	const reusable =
		stream instanceof PDFRawStream &&
		!resource?.has(name("AIcrmSubset")) &&
		!/[A-Z]{6}\+/.test(label) &&
		!descriptor?.has(name("CharSet")) &&
		!descriptor?.has(name("CIDSet"));
	return { ...style, stream: reusable ? stream : undefined };
}

export function originalFace(page: PDFPage, key: string) {
	try {
		const { stream, bold } = sourceFace(page, key);
		if (!stream || stream.contents.length > 32 * 1024 * 1024) return;
		const filter = stream.dict.lookup(name("Filter"));
		const bytes = !filter
			? Buffer.from(stream.contents)
			: String(filter) === "/FlateDecode"
				? inflateSync(stream.contents, { maxOutputLength: 32 * 1024 * 1024 })
				: null;
		if (!bytes || bytes.readUInt32BE(0) !== 0x10000) return;
		const face = fontkit.create(bytes);
		const psName = face.postscriptName;
		if (!psName || !/^[a-zA-Z0-9_.-]{1,100}$/.test(psName)) return;
		const faceOS = face["OS/2"] as {
			fsType?: {
				noEmbedding?: boolean;
				viewOnly?: boolean;
				noSubsetting?: boolean;
				bitmapOnly?: boolean;
			};
		};
		const rights = faceOS?.fsType;
		if (
			rights?.noEmbedding ||
			rights?.viewOnly ||
			rights?.noSubsetting ||
			rights?.bitmapOnly
		)
			return;
		return { bytes, face, name: psName, bold, weight: bold ? 700 : 400 };
	} catch {
		return;
	}
}

export function coverage(points: number[]) {
	const ranges: [number, number][] = [];
	for (const code of [...points].sort((a, b) => a - b)) {
		const last = ranges.at(-1);
		if (last && last[1] + 1 === code) last[1] = code;
		else ranges.push([code, code]);
	}
	return ranges;
}
