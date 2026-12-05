import { pinyin } from "pinyin-pro";

export function customerMatchingSearchKeywords(
	label: string,
	aliases: string[] = [],
) {
	const syllables = pinyin(label, { toneType: "none", type: "array" });
	return [
		...new Set([label, ...aliases, syllables.join(""), syllables.join(" ")]),
	].filter(Boolean);
}
