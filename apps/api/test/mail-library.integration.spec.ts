import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { db } from "@crm/db";
import {
	type MailDocument,
	mailDocumentAssetIds,
	plainMailDocument,
} from "@crm/db/mail-content";
import { mailFixture } from "./support/mail-fixture";

const fixture = mailFixture();
const png = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=",
	"base64",
);
let personal: { id: string; version: number };
let signature: { id: string; version: number };
let image: { id: string };
let team: { id: string; version: number };
beforeAll(() => fixture.start(), 30000);
afterAll(() => fixture.stop());
function actor(index: number) {
	const id = fixture.current.actors[index];
	if (!id) throw new Error("Missing fixture actor.");
	return id;
}
async function role(index: number, value: string) {
	await db.member.updateMany({
		where: { userId: actor(index) },
		data: { role: value },
	});
}
function logoDocument(id: string) {
	const document = plainMailDocument("Eric Chen — Ingcho Glass");
	document.content[0]!.content!.push({
		type: "image",
		attrs: { assetId: id, alt: "标志" },
	});
	return document;
}

describe("authenticated personal signature and template library", () => {
	it("keeps personal templates private even from workspace admins and paginates metadata without bodies", async () => {
		const created = await fixture.rpc<typeof personal>(
			"mailLibrary.saveTemplate",
			{
				name: "玻璃报价",
				subject: "Quote for {{companyName}}",
				document: plainMailDocument(
					"Hello {{customerName}},\nRegards, {{senderName}}",
				),
			},
			true,
		);
		expect(created.status).toBe(200);
		personal = created.data;
		await role(1, "admin");
		expect(
			(await fixture.rpc("mailLibrary.template", { id: personal.id }, false, 1))
				.status,
		).toBe(404);
		const listing = await fixture.rpc<{
			rows: { id: string; document?: unknown }[];
		}>("mailLibrary.templates", {});
		expect(listing.data.rows.some((row) => row.id === personal.id)).toBe(true);
		expect(listing.data.rows.every((row) => row.document === undefined)).toBe(
			true,
		);
		const other = await fixture.rpc<{ rows: { id: string }[] }>(
			"mailLibrary.templates",
			{},
			false,
			1,
		);
		expect(other.data.rows.some((row) => row.id === personal.id)).toBe(false);
		await role(1, "member");
	});
	it("requires explicit placeholder values and escapes inserted text instead of creating HTML", async () => {
		expect(
			(
				await fixture.rpc(
					"mailLibrary.previewTemplate",
					{ id: personal.id, values: {} },
					true,
				)
			).status,
		).toBe(400);
		const preview = await fixture.rpc<{
			subject: string;
			html: string;
			text: string;
		}>(
			"mailLibrary.previewTemplate",
			{
				id: personal.id,
				values: {
					customerName: "<script>buyer</script>",
					companyName: "Glass & Co",
				},
			},
			true,
		);
		expect(preview.status).toBe(200);
		expect(preview.data.subject).toBe("Quote for Glass & Co");
		expect(preview.data.html).toContain("&lt;script&gt;buyer&lt;/script&gt;");
		expect(preview.data.html).not.toContain("<script>");
		expect(preview.data.text).not.toContain("{{");
	});
	it("validates private logo bytes, denies foreign downloads, and prevents deleting an in-use signature image", async () => {
		expect(
			(
				await fixture.rpc(
					"mailLibrary.uploadImage",
					{
						filename: "fake.png",
						mimeType: "image/png",
						contentBase64: Buffer.from("not an image").toString("base64"),
					},
					true,
				)
			).status,
		).toBe(400);
		const uploaded = await fixture.rpc<typeof image>(
			"mailLibrary.uploadImage",
			{
				filename: "标志.png",
				mimeType: "image/png",
				contentBase64: png.toString("base64"),
			},
			true,
		);
		expect(uploaded.status).toBe(200);
		image = uploaded.data;
		expect(
			(await fixture.file(`/api/mail/library/assets/${image.id}`, 1)).status,
		).toBe(404);
		const download = await fixture.file(`/api/mail/library/assets/${image.id}`);
		expect(download.headers.get("cache-control")).toBe("private, no-store");
		expect(Buffer.from(await download.arrayBuffer())).toEqual(png);
		const saved = await fixture.rpc<typeof signature>(
			"mailLibrary.saveSignature",
			{ document: logoDocument(image.id) },
			true,
		);
		expect(saved.status).toBe(200);
		signature = saved.data;
		expect(
			(await fixture.rpc("mailLibrary.removeImage", { id: image.id }, true))
				.status,
		).toBe(409);
		expect(
			(
				await fixture.rpc(
					"mailLibrary.saveSignature",
					{
						expectedVersion: signature.version + 1,
						document: plainMailDocument("Overwrite"),
					},
					true,
				)
			).status,
		).toBe(409);
	});
	it("publishes only explicitly confirmed admin team copies, never exposing the original private asset", async () => {
		const input = {
			name: "Team quote",
			scope: "TEAM",
			document: logoDocument(image.id),
		};
		await role(0, "member");
		expect(
			(
				await fixture.rpc(
					"mailLibrary.saveTemplate",
					{ ...input, confirmTeamSharing: true },
					true,
				)
			).status,
		).toBe(403);
		await role(0, "admin");
		expect(
			(await fixture.rpc("mailLibrary.saveTemplate", input, true)).status,
		).toBe(400);
		const created = await fixture.rpc<typeof team>(
			"mailLibrary.saveTemplate",
			{ ...input, confirmTeamSharing: true },
			true,
		);
		expect(created.status).toBe(200);
		team = created.data;
		const viewed = await fixture.rpc<{ document: MailDocument }>(
			"mailLibrary.template",
			{ id: team.id },
			false,
			1,
		);
		expect(viewed.status).toBe(200);
		const teamImage = mailDocumentAssetIds(viewed.data.document)[0]!;
		expect(teamImage).not.toBe(image.id);
		expect(
			(await fixture.file(`/api/mail/library/assets/${teamImage}`, 1)).status,
		).toBe(200);
		expect(
			(await fixture.file(`/api/mail/library/assets/${image.id}`, 1)).status,
		).toBe(404);
		expect(
			(
				await fixture.rpc(
					"mailLibrary.saveTemplate",
					{
						id: team.id,
						expectedVersion: team.version,
						...input,
						confirmTeamSharing: true,
					},
					true,
					1,
				)
			).status,
		).toBe(403);
	});
	it("rejects a stale concurrent team-editor decision and releases only unused private images", async () => {
		await role(1, "admin");
		const input = {
			id: team.id,
			expectedVersion: team.version,
			scope: "TEAM",
			subject: "",
			document: plainMailDocument("Versioned team update"),
			confirmTeamSharing: true,
		};
		const updates = await Promise.all([
			fixture.rpc(
				"mailLibrary.saveTemplate",
				{ ...input, name: "Admin A" },
				true,
			),
			fixture.rpc(
				"mailLibrary.saveTemplate",
				{ ...input, name: "Admin B" },
				true,
				1,
			),
		]);
		expect(updates.map((result) => result.status).sort()).toEqual([200, 409]);
		expect(
			(
				await fixture.rpc(
					"mailLibrary.removeSignature",
					{ expectedVersion: signature.version },
					true,
				)
			).status,
		).toBe(200);
		expect(
			(await fixture.rpc("mailLibrary.removeImage", { id: image.id }, true))
				.status,
		).toBe(200);
		expect(
			(await fixture.file(`/api/mail/library/assets/${image.id}`)).status,
		).toBe(404);
	});
});
