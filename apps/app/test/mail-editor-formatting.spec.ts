import { describe, expect, it } from "bun:test";
import { mailTypingStyle } from "@crm/ui/lib/mail-editor-formatting";

const defaults = { fontFamily: "Calibri", fontSize: 16, color: "#000000" };

describe("mail editor input formatting", () => {
	it("gives new input complete defaults after stored marks are cleared", () => {
		expect(mailTypingStyle(defaults, {})).toEqual({
			fontFamily: "Calibri",
			fontSize: "16px",
			color: "#000000",
		});
		expect(
			mailTypingStyle(defaults, {
				fontFamily: null,
				fontSize: null,
				color: null,
			}),
		).toEqual(mailTypingStyle(defaults, {}));
	});
	it("keeps explicit input formatting while filling missing supported properties", () => {
		expect(
			mailTypingStyle(defaults, { fontFamily: "Verdana", color: "#006B4F" }),
		).toEqual({ fontFamily: "Verdana", fontSize: "16px", color: "#006B4F" });
		expect(
			mailTypingStyle(
				{ fontFamily: "Arial", fontSize: 20, fontColor: "#CC0000" },
				{},
			),
		).toEqual({ fontFamily: "Arial", fontSize: "20px", color: "#CC0000" });
	});
	it("leaves protected signatures and quotes alone and rejects untrusted formatting", () => {
		for (const ancestors of [
			["blockquote", "paragraph"],
			["signature", "paragraph"],
		])
			expect(mailTypingStyle(defaults, {}, ancestors)).toBeNull();
		expect(mailTypingStyle(undefined, {})).toBeNull();
		expect(
			mailTypingStyle({ ...defaults, fontFamily: "Custom CSS" }, {}),
		).toBeNull();
		expect(
			mailTypingStyle(defaults, { color: "red;position:absolute" }),
		).toBeNull();
	});
});
