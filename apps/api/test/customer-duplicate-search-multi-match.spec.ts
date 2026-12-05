import { expect, test } from "bun:test";
import { projectDuplicateSearchContacts } from "../src/companies/customer-duplicate-search-projection";

test("domain matches select a matching contact even when a different contact is primary", () => {
	const contacts = Array.from({ length: 6 }, (_, index) => ({
		id: `owned-${index}`,
		firstName: index === 5 ? "Different" : "Repeated",
		lastName: "Owned",
		email:
			index === 1
				? "elevenchars@match.example.test"
				: index === 5
					? "other@match.example.test"
					: `owned${index}@other.example.test`,
		phone: null,
		linkedinUrl: null,
		twitterUrl: null,
		facebookUrl: null,
		githubUrl: null,
	}));
	for (const field of ["ALL", "EMAIL_SUFFIX"] as const) {
		const result = projectDuplicateSearchContacts(
			contacts,
			"owned-0",
			field,
			"match.example.test",
		);
		expect(result).toHaveLength(1);
		expect(result[0]?.id).toBe("owned-1");
		expect(result[0]?.email).toBe("***********@match.example.test");
	}
});
