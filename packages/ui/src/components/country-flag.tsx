import countries from "flag-icons/country.json";
import { resolveCustomerImportCountry } from "@crm/db/customer-import-countries";
import "flag-icons/css/flag-icons.min.css";

const codes = new Set(countries.map((country) => country.code));

export function CountryFlag({ code, name }: { code: string | null; name?: string }) {
	const normalized = code?.trim().toLowerCase();
	if (name !== undefined) return <span className="inline-flex min-w-0 items-center gap-1">{normalized && codes.has(normalized) ? <span aria-hidden className={`fi fi-${normalized} shrink-0`} /> : null}<span className="truncate">{name}</span></span>;
	if (!normalized || !codes.has(normalized)) return <span>{code ?? "—"}</span>;
	return <span role="img" aria-label={`国家或地区 ${normalized.toUpperCase()}`} title={normalized.toUpperCase()} className={`fi fi-${normalized}`} />;
}

export function CountryNameFlag({ value }: { value: string }) {
	return <CountryFlag code={resolveCustomerImportCountry(value)?.iso2 ?? null} name={value} />;
}
