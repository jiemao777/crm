import { z } from "zod";
import {
	contactFacebookInput,
	contactGenderInput,
	contactNotesInput,
} from "../contacts/contact-details.input";
import { companyCreateInput } from "./companies.contracts";
import { customerFieldSnapshot } from "./customer-field-transfer";

const webAddress = z
	.url()
	.max(2000)
	.refine(
		(value) => ["http:", "https:"].includes(new URL(value).protocol),
		"网址必须使用HTTP或HTTPS",
	);
export const customerImportRecordInput = companyCreateInput.extend({
	customFields: z
		.record(
			z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
			z.union([z.string(), z.number(), z.null()]),
		)
		.optional(),
	customFieldDefinitions: z.array(customerFieldSnapshot).max(1000).optional(),
	organizationPoolSelection: z
		.object({
			groupId: z.string().min(1).max(100),
			settingsVersion: z.number().int().positive(),
			groupVersion: z.number().int().positive(),
		})
		.strict()
		.nullable()
		.optional(),
	importTarget: z.enum(["PRIVATE", "PUBLIC"]).default("PRIVATE"),
	poolGroupName: z.string().trim().max(50).nullable().optional(),
	poolGroupSelection: z
		.object({
			id: z.string().min(1).max(100),
			name: z.string().min(1).max(50),
			parentId: z.string().nullable(),
			version: z.number().int().positive(),
		})
		.nullable()
		.optional(),
	groupRootRecordNumber: z.number().int().min(2).optional(),
	tagNames: z.string().trim().max(10100).nullable().optional(),
	tagSelections: z
		.array(
			z.object({
				id: z.string().min(1).max(100),
				name: z.string().min(1).max(100),
				version: z.number().int().positive(),
				scope: z.enum(["COMPANY", "PRIVATE"]),
				ownerId: z.string().nullable(),
			}),
		)
		.max(100)
		.refine((tags) => new Set(tags.map((tag) => tag.id)).size === tags.length)
		.default([]),
	customerStageName: z.string().trim().max(32).nullable().optional(),
	customerStageVersion: z.number().int().positive().nullable().optional(),
	website: webAddress.nullable().optional(),
	country: z.string().trim().max(100).nullable().optional(),
	phone: z.string().trim().max(200).nullable().optional(),
	description: z.string().trim().max(10000).nullable().optional(),
	contact: companyCreateInput.shape.contact
		.unwrap()
		.extend({
			facebookUrl: contactFacebookInput.optional(),
			gender: contactGenderInput.optional(),
			notes: contactNotesInput.optional(),
			title: z.string().trim().max(200).optional(),
			linkedinUrl: webAddress.optional(),
			twitterUrl: webAddress.optional(),
		})
		.optional(),
});

export function customerImportWebsite(value: string | undefined) {
	if (!value?.trim()) return undefined;
	try {
		const url = new URL(
			/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`,
		);
		if (
			!webAddress.safeParse(url.toString()).success ||
			url.username ||
			url.password
		)
			return null;
		return url.toString();
	} catch {
		return null;
	}
}
