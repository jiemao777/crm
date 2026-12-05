import { createHash } from "node:crypto";
import type { z } from "zod";
import type { customerImportInput } from "./customer-import.contracts";

export function customerImportHash(
	input: z.infer<typeof customerImportInput> & {
		expectedCustomFieldDefinitions?: unknown;
		expectedValidRecordNumbers?: number[];
		expectedOrganizationPoolSelection?: {
			groupId: string;
			settingsVersion: number;
			groupVersion: number;
		} | null;
	},
) {
	const mapping = [...input.mapping].sort(
		(a, b) => a.column - b.column || a.field.localeCompare(b.field),
	);
	return createHash("sha256")
		.update(
			JSON.stringify({
				...(input.target === "PUBLIC" ? { target: "PUBLIC" } : {}),
				...(input.poolGroupId ? { poolGroupId: input.poolGroupId } : {}),
				...(input.expectedOrganizationPoolSelection
					? {
							organizationPoolSelection:
								input.expectedOrganizationPoolSelection,
						}
					: {}),
				csv: input.csv,
				file: input.file,
				mapping,
				...(input.expectedCustomFieldDefinitions
					? { customFieldDefinitions: input.expectedCustomFieldDefinitions }
					: {}),
				expectedValidRecordNumbers: input.expectedValidRecordNumbers
					? [...input.expectedValidRecordNumbers].sort((a, b) => a - b)
					: undefined,
			}),
		)
		.digest("hex");
}
