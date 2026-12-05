const DIGITS = "零壹贰叁肆伍陆柒捌玖";
const PLACES = ["", "拾", "佰", "仟"];
const GROUPS = ["", "万", "亿", "万亿"];

function fourDigits(value: number) {
	let out = "";
	let zero = false;
	for (let place = 3; place >= 0; place--) {
		const digit = Math.floor(value / 10 ** place) % 10;
		if (digit === 0) {
			if (out) zero = true;
			continue;
		}
		if (zero) {
			out += "零";
			zero = false;
		}
		out += `${DIGITS[digit]}${PLACES[place] ?? ""}`;
	}
	return out;
}

function integerPart(value: bigint) {
	const groups: number[] = [];
	for (let rest = value; rest > BigInt(0); rest /= BigInt(10000))
		groups.push(Number(rest % BigInt(10000)));
	if (groups.length > GROUPS.length) return null;
	let out = "";
	for (let index = groups.length - 1; index >= 0; index--) {
		const group = groups[index] ?? 0;
		if (group === 0) {
			if (out && !out.endsWith("零")) out += "零";
			continue;
		}
		if (out && group < 1000 && !out.endsWith("零")) out += "零";
		out += fourDigits(group) + GROUPS[index];
	}
	return out.replace(/零+$/, "");
}

export function amountToChineseUppercase(amount: string | null | undefined) {
	const text = (amount ?? "").replace(/,/g, "").trim();
	if (!/^\d+(\.\d+)?$/.test(text)) return "";
	const [whole = "0", fraction = ""] = text.split(".");
	const padded = `${fraction}000`;
	let cents = BigInt(whole) * BigInt(100) + BigInt(padded.slice(0, 2) || "0");
	if (Number(padded[2]) >= 5) cents += BigInt(1);
	const yuan = cents / BigInt(100);
	const jiao = Number((cents / BigInt(10)) % BigInt(10));
	const fen = Number(cents % BigInt(10));
	const integer = integerPart(yuan);
	if (integer === null) return "";
	if (!integer && !jiao && !fen) return "零元整";
	let out = integer ? `${integer}元` : "";
	if (jiao) out += `${DIGITS[jiao]}角`;
	if (fen) out += `${integer && !jiao ? "零" : ""}${DIGITS[fen]}分`;
	else out += "整";
	return out;
}
