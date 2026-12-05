import { expect, test } from "bun:test";
import { mergeTemplateDraft } from "../lib/followup-template";

test("an empty composer takes the template as is", () => {
	expect(mergeTemplateDraft("", "您好，跟进一下报价")).toBe(
		"您好，跟进一下报价",
	);
	expect(mergeTemplateDraft("   ", " 您好 ")).toBe("您好");
});

test("a typed draft keeps its text and appends the template on a new line", () => {
	expect(mergeTemplateDraft("已电话沟通", "下一步：发送样品")).toBe(
		"已电话沟通\n下一步：发送样品",
	);
	expect(mergeTemplateDraft("已电话沟通  ", "  下一步  ")).toBe(
		"已电话沟通\n下一步",
	);
});

test("an empty template never clears the draft", () => {
	expect(mergeTemplateDraft("保留内容", "")).toBe("保留内容");
	expect(mergeTemplateDraft("保留内容", "   ")).toBe("保留内容");
});
