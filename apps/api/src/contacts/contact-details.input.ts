import { z } from "zod";

export const contactFacebookInput = z
	.string()
	.trim()
	.max(2000)
	.refine((value) => {
		if (!value) return true;
		try {
			const url = new URL(value);
			return (
				["http:", "https:"].includes(url.protocol) &&
				!url.username &&
				!url.password
			);
		} catch {
			return false;
		}
	}, "Facebook网址必须使用HTTP或HTTPS");
export const contactGenderInput = z.string().trim().max(32);
export const contactNotesInput = z.string().trim().max(10000);
