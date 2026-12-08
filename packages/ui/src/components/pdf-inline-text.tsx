import type { ComponentProps } from "react";
import { cn } from "@crm/ui/lib/utils";

export function PdfInlineBackground(props:ComponentProps<"span">){return <span {...props} aria-hidden="true" className="pointer-events-none absolute inset-0 bg-white"/>;}
export function PdfInlineInput({pending,...props}:ComponentProps<"textarea"> & {pending:boolean}) {
	return <textarea {...props} className={cn("pdf-editor-line absolute z-20 m-0 resize-none appearance-none overflow-hidden border-0 p-0 outline outline-1 outline-ring",pending?"bg-white":"bg-transparent")} />;
}
export function PdfInlineValue(props:ComponentProps<"span">) {
	return <span {...props} className="pdf-editor-line absolute block whitespace-pre"/>;
}
