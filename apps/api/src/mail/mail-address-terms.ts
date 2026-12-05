export function mailSearchWords(value?: string | null) {
	const words = (value ?? "")
		.toLowerCase()
		.replace(/([^0-9])([0-9])/gu, "$1 $2")
		.replace(/([0-9])([^0-9])/gu, "$1 $2")
		.replace(
			/[\s!-/:-@[-`{-\u00BF\u00D7\u00F7\u2000-\u206F\u3000-\u303F\uFF00-\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65]+/gu,
			" ",
		)
		.trim();
	return words ? ` ${words}` : "";
}

export function mailPartyPhrase(value?: string | null) {
	if (!value?.trim()) return undefined;
	return mailSearchWords(value) || null;
}

export function mailPartySearch(email?: string | null, name?: string | null) {
	return [mailSearchWords(email), mailSearchWords(name)]
		.filter(Boolean)
		.join("\n");
}

export function mailPartyMatches(
	parties: { email?: string | null; name?: string | null }[],
	query?: string | null,
) {
	const phrase = mailPartyPhrase(query);
	if (phrase === undefined) return true;
	if (phrase === null) return false;
	return parties.some((party) =>
		mailPartySearch(party.email, party.name)
			.split("\n")
			.some((line) => line.includes(phrase)),
	);
}
