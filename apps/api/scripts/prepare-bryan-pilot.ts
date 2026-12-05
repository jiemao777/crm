import { readFileSync, writeFileSync } from "node:fs";
import {
	pilotItemsFromPreview,
	pilotPlanHash,
} from "../src/mail/mail-distribution-pilot-batch";

const path =
	"F:/AIcrm/.scratch/pangoo-reconciliation-20261026/bryan-distribution-preview-20261027.json";
const previewHash =
	"6ce8fbd70ba4c5bf152d8f9898dd1590e1da685635be295d3efb2751e61e6a95";
const batchId = "bryan-history-20261027-01";
const items = pilotItemsFromPreview(readFileSync(path, "utf8"), previewHash, {
	batchId,
	actorId: "cdc99726-72d9-4fee-a4ed-06e3e1a23317",
	recipientId: "okki_full_actor_674c1f08fac053e604366eb2",
	sourceAccountId: "cmimpacc0001pangooinfo01",
});
if (items.length !== 254) throw new Error("Expected 254 approved entries.");
const result = {
	batchId,
	previewHash,
	planHash: pilotPlanHash(items),
	count: items.length,
	items,
};
const target =
	"F:/AIcrm/.scratch/pangoo-reconciliation-20261026/bryan-distribution-plan-20261027.json";
writeFileSync(target, `${JSON.stringify(result, null, 2)}\n`, { flag: "wx" });
process.stdout.write(
	`${JSON.stringify({ target, batchId, previewHash, planHash: result.planHash, count: result.count })}\n`,
);
