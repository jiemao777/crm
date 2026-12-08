import {
	PDF_EDIT_MAX_ELEMENTS,
	PDF_EDIT_MAX_TEXT_LENGTH,
	pdfEditElement,
	pdfEditText,
	type PdfEditElement,
} from "@crm/db/pdf-tools-contracts";
import { useEffect, useState } from "react";
import { z } from "zod";

const draft = z.object({
	version: z.literal(1),
	elements: z
		.array(
			z.union([
				pdfEditElement,
				pdfEditText.extend({ text: z.string().max(PDF_EDIT_MAX_TEXT_LENGTH) }),
			]),
		)
		.max(PDF_EDIT_MAX_ELEMENTS),
});

export function useLocalDraft(
	key: string | undefined,
	elements: PdfEditElement[],
	dirty: boolean,
) {
	const storageKey = key ? "crm:pdf-editor:" + key : null;
	const [pending, setPending] = useState<PdfEditElement[] | null | undefined>(
		undefined,
	);
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		try {
			const raw = storageKey && localStorage.getItem(storageKey);
			setPending(raw ? draft.parse(JSON.parse(raw)).elements : null);
		} catch {
			setPending(null);
			setFailed(true);
		}
	}, [storageKey]);
	useEffect(() => {
		if (!storageKey || pending !== null) return;
		try {
			if (dirty)
				localStorage.setItem(
					storageKey,
					JSON.stringify({ version: 1, elements }),
				);
			else localStorage.removeItem(storageKey);
			setFailed(false);
		} catch {
			setFailed(true);
		}
	}, [storageKey, pending, elements, dirty]);
	useEffect(() => {
		if (!dirty) return;
		function warn(event: BeforeUnloadEvent) {
			event.preventDefault();
			event.returnValue = "";
		}
		window.addEventListener("beforeunload", warn);
		return () => window.removeEventListener("beforeunload", warn);
	}, [dirty]);
	return {
		pending,
		failed,
		dismiss: () => setPending(null),
		clearSaved: () => {
			try {
				if (storageKey) localStorage.removeItem(storageKey);
			} catch {
				setFailed(true);
			}
		},
	};
}
