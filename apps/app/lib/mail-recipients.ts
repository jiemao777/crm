export type MailRecipient = { email: string; name: string | null };

export function parseRecipientInput(value: string) {
	const entries: string[] = [];
	let quoted = false;
	let escaped = false;
	let current = "";
	for (const char of value) {
		if (escaped) {
			current += char;
			escaped = false;
			continue;
		}
		if (char === "\\" && quoted) {
			current += char;
			escaped = true;
			continue;
		}
		if (char === '"') quoted = !quoted;
		if (!quoted && /[,;\n]/.test(char)) {
			entries.push(current);
			current = "";
		} else current += char;
	}
	entries.push(current);
	const addresses: MailRecipient[] = [];
	const invalid: string[] = [];
	const seen = new Set<string>();
	if (quoted || escaped) return { addresses, invalid: [value] };
	for (const raw of entries) {
		const entry = raw.trim();
		if (!entry) continue;
		const angled = entry.match(/^(.*)<([^<>]+)>$/);
		const email = (angled?.[2] ?? entry).trim().toLowerCase();
		if (
			!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) ||
			/[\r\n]/.test(entry)
		) {
			invalid.push(entry);
			continue;
		}
		if (seen.has(email)) continue;
		seen.add(email);
		addresses.push({
			email,
			name:
				angled?.[1]
					?.trim()
					.replace(/^"(.*)"$/, "$1")
					.replace(/\\"/g, '"') || null,
		});
	}
	return { addresses, invalid };
}
