import { expect, test } from "bun:test";
import { contactDisplayName } from "../src/contact-display-name";

test("legacy names remain intact when no nickname is stored", () => {
	expect(contactDisplayName({ firstName: "Ada", lastName: "Lovelace" })).toBe(
		"Ada Lovelace",
	);
	expect(
		contactDisplayName({
			firstName: "Ada",
			lastName: "Lovelace",
			nickname: null,
		}),
	).toBe("Ada Lovelace");
});

test("an explicit nickname and its empty value do not overwrite person names", () => {
	const contact = { firstName: "Ada", lastName: "Lovelace" };
	expect(
		contactDisplayName({ ...contact, nickname: "  Fixture alias  " }),
	).toBe("Fixture alias");
	expect(contactDisplayName({ ...contact, nickname: "" })).toBe("");
	expect(contactDisplayName({ ...contact, nickname: "  " })).toBe("");
	expect(contact).toEqual({ firstName: "Ada", lastName: "Lovelace" });
});
