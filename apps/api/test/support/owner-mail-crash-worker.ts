import { writeFileSync } from "node:fs";
import { db } from "@crm/db";
import { OwnerMailAtomicPrototype } from "./owner-mail-atomic-prototype";

const request = JSON.parse(process.env.OWNED_TRANSFER_REQUEST ?? "null");
const signal = process.env.OWNED_TRANSFER_SIGNAL;
if (!request || !signal) throw Error("Missing isolated worker input");
await new OwnerMailAtomicPrototype(db).execute(request, async () => {
	writeFileSync(signal, "transaction-open");
	await new Promise(() => {});
});
