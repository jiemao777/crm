import { inflateSync } from "node:zlib";
import { PdfToolError } from "./errors";

type Token = { value: string; start: number; end: number };
const space = /[\0\t\n\f\r ]/;
const boundary = /[\0\t\n\f\r ()<>\[\]{}/%]/;
const numeric = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;
function damaged(): never {
	throw new PdfToolError("PDF_DAMAGED");
}

function jpegLength(code: string, start: number) {
	let next = start;
	while (next < code.length) {
		const prefix = code.indexOf("\xff", next);
		if (prefix < 0) break;
		next = prefix + 1;
		while (code.charCodeAt(next) === 255) next++;
		const marker = code.charCodeAt(next++);
		if (marker === 0xd9) return next - start;
		if (marker === 0 || marker === 1 || (marker >= 0xd0 && marker <= 0xd8))
			continue;
		const length = code.charCodeAt(next) * 256 + code.charCodeAt(next + 1);
		if (!(length >= 2)) damaged();
		next += length;
	}
	return damaged();
}

function runLengthBytes(code: string, start: number) {
	let next = start;
	while (next < code.length) {
		const length = code.charCodeAt(next++);
		if (length === 128) return next - start;
		next += length < 128 ? length + 1 : 1;
	}
	return damaged();
}

class ContentReader {
	position = 0;
	constructor(readonly code: string) {}
	token(depth = 0): Token | undefined {
		if (depth > 100) damaged();
		const code = this.code;
		while (this.position < code.length) {
			const c = code[this.position]!;
			if (space.test(c)) this.position++;
			else if (c === "%") {
				while (
					this.position < code.length &&
					!/[\r\n]/.test(code[this.position]!)
				)
					this.position++;
			} else break;
		}
		const start = this.position;
		if (start === code.length) return;
		const first = code[this.position++]!;
		if (first === "(") {
			let level = 1;
			while (this.position < code.length && level) {
				const ch = code[this.position++];
				if (ch === "\\") this.position++;
				else if (ch === "(") level++;
				else if (ch === ")") level--;
			}
			if (level) damaged();
		} else if (code.startsWith("<<", start) || first === "[") {
			const dict = first === "<";
			if (dict) this.position++;
			const close = dict ? ">>" : "]";
			for (;;) {
				const next = this.token(depth + 1);
				if (!next) damaged();
				if (next.value === close) break;
			}
		} else if (first === "<") {
			const end = code.indexOf(">", this.position);
			if (end < 0) damaged();
			this.position = end + 1;
		} else if (code.startsWith(">>", start)) this.position++;
		else if (!boundary.test(first) || first === "/") {
			while (
				this.position < code.length &&
				!boundary.test(code[this.position]!)
			)
				this.position++;
		}
		return {
			value: code.slice(start, this.position),
			start,
			end: this.position,
		};
	}
	inlineEnd() {
		const params = new Map<string, string>();
		for (;;) {
			const key = this.token();
			if (key?.value === "ID") break;
			if (!key?.value.startsWith("/")) damaged();
			const value = this.token();
			if (!value) damaged();
			params.set(key.value.slice(1), value.value);
		}
		if (!space.test(this.code[this.position] ?? "!")) damaged();
		this.position += this.code.startsWith("\r\n", this.position) ? 2 : 1;
		const start = this.position;
		const filter = (params.get("F") ?? params.get("Filter"))?.match(
			/\/(\w+)/,
		)?.[1];
		const color = params.get("CS") ?? params.get("ColorSpace");
		const channels =
			color === "/RGB" || color === "/DeviceRGB"
				? 3
				: color === "/CMYK" || color === "/DeviceCMYK"
					? 4
					: !color || ["/G", "/DeviceGray", "/I"].includes(color)
						? 1
						: 0;
		const bits = Number(
			params.get("BPC") ?? params.get("BitsPerComponent") ?? 1,
		);
		const width = Number(params.get("W") ?? params.get("Width"));
		const height = Number(params.get("H") ?? params.get("Height"));
		let size: number | undefined;
		if (!filter && channels && width > 0 && height > 0)
			size = Math.ceil((width * channels * bits) / 8) * height;
		else if (filter === "DCT" || filter === "DCTDecode")
			size = jpegLength(this.code, start);
		else if (filter === "RL" || filter === "RunLengthDecode")
			size = runLengthBytes(this.code, start);
		else if (filter === "Fl" || filter === "FlateDecode") {
			const decoded = inflateSync(
				Buffer.from(this.code.slice(start), "latin1"),
				{ info: true, maxOutputLength: 128 * 1024 * 1024 },
			) as unknown as { engine: { bytesWritten: number } };
			size = decoded.engine.bytesWritten;
		} else {
			const marker =
				filter === "A85" || filter === "ASCII85Decode"
					? "~>"
					: filter === "AHx" || filter === "ASCIIHexDecode"
						? ">"
						: undefined;
			if (marker) {
				const index = this.code.indexOf(marker, start);
				if (index < 0) damaged();
				size = index + marker.length - start;
			}
		}
		if (size !== undefined) {
			if (!Number.isSafeInteger(size) || size <= 0) damaged();
			this.position = start + size;
			if (this.position >= this.code.length || this.token()?.value !== "EI")
				damaged();
			return { end: this.position, certain: true };
		}
		const terminator = /[\0\t\n\f\r ]EI(?=[\0\t\n\f\r ]|$)/g;
		terminator.lastIndex = start;
		for (
			let hit = terminator.exec(this.code);
			hit;
			hit = terminator.exec(this.code)
		) {
			if (
				/[\x00-\x08\x0e-\x1f\x7f-\xff]/.test(
					this.code.slice(terminator.lastIndex, terminator.lastIndex + 16),
				)
			)
				continue;
			this.position = terminator.lastIndex;
			return { end: this.position, certain: false };
		}
		return damaged();
	}
}

export function* contentOperations(code: string) {
	const reader = new ContentReader(code);
	let operands: Token[] = [];
	for (let token = reader.token(); token; token = reader.token()) {
		if (
			/^[/(<\[]/.test(token.value) ||
			numeric.test(token.value) ||
			["true", "false", "null"].includes(token.value)
		) {
			operands.push(token);
			continue;
		}
		const inline = token.value === "BI" ? reader.inlineEnd() : undefined;
		yield {
			operator: token.value,
			operands,
			start: operands[0]?.start ?? token.start,
			end: inline?.end ?? token.end,
			certain: inline?.certain ?? true,
		};
		operands = [];
	}
}
