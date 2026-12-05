import { describe, expect, it } from "bun:test";
import {
	assertSubmissionAccepted,
	classifySubmissionError,
	MailSubmissionError,
} from "../src/zoho/mail-submission";

describe("SMTP outcome classification", () => {
	for (const command of ["AUTH LOGIN", "MAIL FROM", "RCPT TO"]) {
		it(`permits retry after a failure before DATA at ${command}`, () => {
			expect(classifySubmissionError({ command, code: "ESOCKET" })).toBe(
				"rejected",
			);
		});
	}
	it("does not assume the generic CONN marker means failure before transmission", () => {
		expect(
			classifySubmissionError({ command: "CONN", code: "ECONNECTION" }),
		).toBe("uncertain");
		expect(
			classifySubmissionError({ command: "CONN", code: "ETIMEDOUT" }),
		).toBe("uncertain");
	});
	it("recognizes explicit negative DATA responses", () => {
		expect(
			classifySubmissionError({ command: "DATA", responseCode: 451 }),
		).toBe("rejected");
		expect(
			classifySubmissionError({ command: "DATA", responseCode: 550 }),
		).toBe("rejected");
	});
	it("does not turn timeout, stream or post-DATA disconnect into definite rejection", () => {
		for (const error of [
			new Error("socket closed"),
			{ code: "ETIMEDOUT" },
			{ code: "ESTREAM", command: "API" },
			{ code: "ESOCKET", command: "DATA" },
			{ command: "DATA", responseCode: 250 },
			{ command: "QUIT", responseCode: 500 },
		]) {
			expect(classifySubmissionError(error)).toBe("uncertain");
		}
	});
	it("accepts complete recipient acceptance without claiming delivery", () => {
		expect(() =>
			assertSubmissionAccepted({ accepted: ["a@example.test"], rejected: [] }),
		).not.toThrow();
	});
	it("treats a successful callback with rejected recipients as partial acceptance", () => {
		try {
			assertSubmissionAccepted({
				accepted: ["a@example.test"],
				rejected: ["b@example.test"],
			});
			throw new Error("expected partial");
		} catch (error) {
			expect(classifySubmissionError(error)).toBe("partial");
		}
	});
	it("treats malformed results as uncertain rather than successful", () => {
		for (const info of [
			undefined,
			{},
			{ accepted: [], rejected: [] },
			{ accepted: [null], rejected: [] },
		]) {
			try {
				assertSubmissionAccepted(info);
				throw new Error("expected uncertainty");
			} catch (error) {
				expect(error).toBeInstanceOf(MailSubmissionError);
				expect(classifySubmissionError(error)).toBe("uncertain");
			}
		}
	});
});
