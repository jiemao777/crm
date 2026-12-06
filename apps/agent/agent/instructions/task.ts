import { defineDynamic, defineInstructions } from "eve/instructions";
import { sessionContext } from "../lib/session-context";

export default defineDynamic(async (ctx) => {
	const markdown = await ctx.memo(
		["scoped-session-preamble", ctx.turn?.id ?? null],
		async () => {
			const { markdown } = await sessionContext(ctx.session);
			return markdown;
		},
	);
	return markdown ? defineInstructions({ content: markdown }) : null;
});
