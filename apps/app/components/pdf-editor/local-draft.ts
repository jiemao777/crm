import {
	PDF_EDIT_MAX_ELEMENTS,
	PDF_EDIT_MAX_TEXT_LENGTH,
	pdfFormValue,
	PDF_FORM_MAX_FIELDS,
	pdfEditElement,
	pdfEditText,
	type PdfEditElement,
} from "@crm/db/pdf-tools-contracts";
import { useEffect, useState } from "react";
import { z } from "zod";

import type { FormValues } from "./phase-four-client";

const draft = z.object({
	version: z.literal(1),
	formValues: z
		.record(z.string().min(1).max(500), pdfFormValue)
		.refine((v) => Object.keys(v).length <= PDF_FORM_MAX_FIELDS)
		.optional(),
	flattenForm: z.boolean().optional(),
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
	formValues: FormValues,
	flattenForm: boolean,
) {
	const storageKey = key ? "crm:pdf-editor:" + key : null;
	const [pending, setPending] = useState<
		z.infer<typeof draft> | null | undefined
	>(undefined);
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		try {
			const raw = storageKey && localStorage.getItem(storageKey);
			setPending(raw ? draft.parse(JSON.parse(raw)) : null);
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
					JSON.stringify({ version: 1, elements, formValues, flattenForm }),
				);
			else localStorage.removeItem(storageKey);
			setFailed(false);
		} catch {
			setFailed(true);
		}
	}, [storageKey, pending, elements, formValues, flattenForm, dirty]);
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
