import { resolveCustomerImportCountry } from "@crm/db/customer-import-countries";
import { parsePhoneNumberFromString } from "libphonenumber-js/min";

const genericSuffixes = new Set(
	"ac ad ai as bz cc cd co dj fm io la me ms nu sc sr su tk tv vc vg ws".split(
		" ",
	),
);

function domainCountry(domain?: string) {
	const suffix = domain?.toLowerCase().split(".").at(-1);
	if (suffix?.length !== 2 || genericSuffixes.has(suffix)) return;
	return resolveCustomerImportCountry(suffix === "uk" ? "GB" : suffix)?.chinese;
}

export function suggestCustomerCountry(
	websiteDomain: string | null,
	companyPhone: string,
	contacts: { email: string; phone: string }[],
): string {
	const evidence = new Set<string>();
	const add = (country?: string) => {
		if (country) evidence.add(country);
	};
	add(domainCountry(websiteDomain ?? undefined));
	for (const { email } of contacts) {
		const match = /^[^\s@]+@([^\s@]+\.[a-z]{2,})$/i.exec(email.trim());
		if (match) add(domainCountry(match[1]));
	}
	for (const phone of [companyPhone, ...contacts.map(({ phone }) => phone)]) {
		const international = phone.trim().replace(/^00(?=\d)/, "+");
		if (!international.startsWith("+")) continue;
		const parsed = parsePhoneNumberFromString(international, {
			extract: false,
		});
		if (parsed?.country && parsed.isValid())
			add(resolveCustomerImportCountry(parsed.country)?.chinese);
	}
	return evidence.size === 1 ? ([...evidence][0] ?? "") : "";
}
