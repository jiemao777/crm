import { expect, test } from "bun:test";
import {
	departedSupplierCreatorMappings,
	hasUnmappedCreatorNote,
	legacyEmployeeCode,
	notesEmployeeCode,
	stripUnmappedCreatorNote,
	supplierCreatorMapping,
	supplierCreatorMappings,
	supplierEmployeeCode,
} from "../src/supplier-creator";

test("the confirmed mapping covers six active and fifteen departed recorders", () => {
	expect(supplierCreatorMappings).toHaveLength(6);
	expect(departedSupplierCreatorMappings).toHaveLength(15);
	expect(supplierCreatorMapping("001")).toMatchObject({
		kind: "active",
		name: "徐铭",
		email: "info@pangoogroup.com",
	});
	expect(supplierCreatorMapping("admin")).toMatchObject({
		kind: "active",
		name: "陈松",
		email: "peter@pangoogroup.com",
	});
	expect(supplierCreatorMapping("072")).toMatchObject({
		kind: "departed",
		name: "刘桂芳",
	});
	expect(supplierCreatorMapping("999")).toBeNull();
	expect(supplierCreatorMapping(null)).toBeNull();
});

test("employee codes come from legacyData first and notes as a fallback", () => {
	const legacyData = { fumengRefresh: { raw: { KeyInID: "021" } } };
	expect(legacyEmployeeCode(legacyData)).toBe("021");
	expect(legacyEmployeeCode(null)).toBeNull();
	expect(legacyEmployeeCode({ fumengRefresh: "bad" })).toBeNull();
	expect(
		notesEmployeeCode("备注\n录入人（员工编码，未能映射）：077\n其他"),
	).toBe("077");
	expect(notesEmployeeCode("没有标记")).toBeNull();
	expect(
		supplierEmployeeCode({
			legacyData,
			notes: "录入人（员工编码，未能映射）：002",
		}),
	).toBe("021");
	expect(
		supplierEmployeeCode({
			legacyData: null,
			notes: "录入人（员工编码，未能映射）：002",
		}),
	).toBe("002");
});

test("cleaning removes only the unmapped-creator line", () => {
	const notes = [
		"[孚盟迁移] 来源：孚盟供应商.xls 第 62 行",
		"供应商编号原样保留：GC12054",
		"",
		"录入人（员工编码，未能映射）：011",
		"保留这一行",
	].join("\n");
	expect(stripUnmappedCreatorNote(notes)).toBe(
		[
			"[孚盟迁移] 来源：孚盟供应商.xls 第 62 行",
			"供应商编号原样保留：GC12054",
			"",
			"保留这一行",
		].join("\n"),
	);
	expect(hasUnmappedCreatorNote(notes)).toBe(true);
	expect(hasUnmappedCreatorNote("普通备注")).toBe(false);
});

test("cleaning is idempotent and keeps CRLF content intact", () => {
	const notes = "第一行\r\n录入人（员工编码，未能映射）：002\r\n第三行";
	const cleaned = stripUnmappedCreatorNote(notes);
	expect(cleaned).toBe("第一行\r\n第三行");
	expect(stripUnmappedCreatorNote(cleaned)).toBe(cleaned);
	expect(stripUnmappedCreatorNote(null)).toBeNull();
	expect(stripUnmappedCreatorNote("")).toBeNull();
	expect(
		stripUnmappedCreatorNote("录入人（员工编码，未能映射）：002"),
	).toBeNull();
});

test("the confirmed mapping accounts for 330 imported suppliers", () => {
	const counts = new Map<string, number>([
		["001", 19],
		["009", 38],
		["019", 33],
		["021", 1],
		["077", 35],
		["admin", 18],
		["002", 50],
		["003", 29],
		["004", 5],
		["006", 17],
		["011", 38],
		["012", 21],
		["015", 1],
		["016", 5],
		["020", 10],
		["025", 1],
		["033", 1],
		["055", 1],
		["061", 1],
		["068", 1],
		["072", 5],
	]);
	const active = [...counts]
		.filter(([code]) => supplierCreatorMapping(code)?.kind === "active")
		.reduce((sum, [, count]) => sum + count, 0);
	const departed = [...counts]
		.filter(([code]) => supplierCreatorMapping(code)?.kind === "departed")
		.reduce((sum, [, count]) => sum + count, 0);
	expect(active).toBe(144);
	expect(departed).toBe(186);
	expect(active + departed + 1).toBe(331);
});
