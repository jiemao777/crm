import { PDF_TOOL_MAX_SIGNATURE_BYTES } from "@crm/db/pdf-tools-contracts";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Field,
	FieldLabel,
	FieldLegend,
	FieldSet,
} from "@crm/ui/components/field";
import { SignatureThumbnail } from "@crm/ui/components/pdf-field-frame";
import { imageBytes } from "./editor-state";
import { signatureLimitReached } from "./pdf-field-state";
import {
	readSignature,
	signatureUrl,
	type SavedSignature,
	type SignatureLibrary,
} from "./phase-four-client";
import { failureMessage } from "./pdf-tool-client";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Input } from "@crm/ui/components/input";
import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { useLanguage } from "@/lib/i18n";
import type { ImageAsset } from "./editor-state";
import { signatureAsset, uploadAsset } from "./image-asset";

export function AssetDialog({
	signature,
	library,
	onAccept,
	onClose,
}: {
	signature: boolean;
	library?: SignatureLibrary;
	onAccept: (asset: ImageAsset, insertNow?: boolean) => void;
	onClose: () => void;
}) {
	const { t, language } = useLanguage();
	const id = useId();
	const canvas = useRef<HTMLCanvasElement>(null);
	const pointer = useRef<number | null>(null);
	const [ink, setInk] = useState(false);
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const [signatures, setSignatures] = useState<SavedSignature[]>();
	const [revision, setRevision] = useState(0);
	const [listError, setListError] = useState(false);
	const [message, setMessage] = useState("");
	const [keep, setKeep] = useState(false);
	const [name, setName] = useState("");
	const [uploaded, setUploaded] = useState<ImageAsset>();
	useEffect(() => {
		if (!library) return;
		let active = true;
		setListError(false);
		void library.list().then(
			(rows) => {
				if (active) setSignatures(rows);
			},
			() => {
				if (active) setListError(true);
			},
		);
		return () => {
			active = false;
		};
	}, [library, revision]);
	const full = signatureLimitReached(signatures?.length ?? 0);
	async function run(action: () => Promise<void>) {
		setBusy(true);
		setFailed(false);
		setMessage("");
		try {
			await action();
		} catch (cause) {
			setMessage(failureMessage(cause, language));
		} finally {
			setBusy(false);
		}
	}
	async function accept() {
		const asset =
			uploaded ?? (canvas.current && signatureAsset(canvas.current));
		if (!asset) {
			setFailed(true);
			return;
		}
		if (library && keep) {
			if (full) {
				setMessage(t("pdfEditor.SIGNATURE_LIMIT"));
				return;
			}
			if (imageBytes(asset.dataUrl) > PDF_TOOL_MAX_SIGNATURE_BYTES) {
				setMessage(t("pdfEditor.signatureSize"));
				return;
			}
			try {
				await library.create({
					name: name.trim(),
					dataUrl: asset.dataUrl,
				});
			} catch (cause) {
				if (cause instanceof Error && cause.message === "SIGNATURE_LIMIT") {
					setKeep(false);
					setRevision((v) => v + 1);
				}
				throw cause;
			}
		}
		onAccept(asset);
	}
	function draw(event: PointerEvent<HTMLCanvasElement>, start: boolean) {
		const node = event.currentTarget;
		const context = node.getContext("2d");
		if (
			!context ||
			(start
				? pointer.current !== null || event.button !== 0
				: pointer.current !== event.pointerId)
		)
			return;
		const rect = node.getBoundingClientRect();
		const x = ((event.clientX - rect.left) * node.width) / rect.width;
		const y = ((event.clientY - rect.top) * node.height) / rect.height;
		if (start) {
			setUploaded(undefined);
			pointer.current = event.pointerId;
			node.setPointerCapture(event.pointerId);
			context.lineWidth = 4;
			context.lineCap = "round";
			context.beginPath();
			context.arc(x, y, 2, 0, 2 * Math.PI);
			context.fill();
			context.beginPath();
			context.moveTo(x, y);
			setInk(true);
		} else {
			context.lineTo(x, y);
			context.stroke();
			context.beginPath();
			context.moveTo(x, y);
		}
	}
	async function read(file: File) {
		setBusy(true);
		setFailed(false);
		try {
			const image = await uploadAsset(file, signature);
			if (library) {
				setUploaded(image);
				setBusy(false);
			} else onAccept(image);
		} catch {
			setFailed(true);
			setBusy(false);
		}
	}
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !busy) onClose();
			}}
		>
			<DialogContent showCloseButton={false} scrollable aria-busy={busy}>
				<DialogHeader>
					<DialogTitle>
						{t(signature ? "pdfEditor.signature" : "pdfEditor.upload")}
					</DialogTitle>
					<DialogDescription>
						{signature ? t("pdfEditor.draw") : "PNG / JPEG"}
					</DialogDescription>
				</DialogHeader>
				{library && (
					<FieldSet disabled={busy}>
						<FieldLegend>{t("pdfEditor.mySignatures")}</FieldLegend>
						{listError ? (
							<Button
								aria-label={t("common.retry")}
								variant="outline"
								onClick={() => setRevision((v) => v + 1)}
							>
								{t("common.retry")}
							</Button>
						) : !signatures ? (
							<p role="status">{t("common.loading")}</p>
						) : (
							!signatures.length && <p>{t("pdfEditor.noSignatures")}</p>
						)}
						{signatures?.map((row) => (
							<Field key={row.id} orientation="horizontal">
								<Button
									variant="outline"
									aria-label={t("pdfEditor.insertSignature", {
										name: row.name,
									})}
									onClick={() =>
										void run(async () =>
											onAccept(await readSignature(row), true),
										)
									}
								>
									<SignatureThumbnail src={signatureUrl(row.id)} />
									{row.name}
								</Button>
								<Button
									variant="ghost"
									aria-label={t("pdfEditor.deleteSignature", {
										name: row.name,
									})}
									onClick={() =>
										void run(async () => {
											await library.remove(row.id);
											setSignatures((rows) =>
												rows?.filter((s) => s.id !== row.id),
											);
											setRevision((v) => v + 1);
										})
									}
								>
									{t("common.delete")}
								</Button>
							</Field>
						))}
					</FieldSet>
				)}
				{signature && (
					<canvas
						ref={canvas}
						width={960}
						height={360}
						className="block w-full touch-none bg-white outline outline-input"
						aria-label={t("pdfEditor.signature")}
						onPointerDown={(e) => draw(e, true)}
						onPointerMove={(e) => draw(e, false)}
						onLostPointerCapture={() => {
							pointer.current = null;
						}}
					/>
				)}
				<Input
					type="file"
					accept="image/png,image/jpeg"
					disabled={busy}
					aria-label={t("pdfEditor.upload")}
					onChange={(event) => {
						const file = event.target.files?.[0];
						event.target.value = "";
						if (file) void read(file);
					}}
				/>
				{uploaded && <SignatureThumbnail src={uploaded.dataUrl} />}
				{library && (
					<FieldSet disabled={busy}>
						<Field orientation="horizontal">
							<Checkbox
								id={id}
								checked={keep}
								disabled={!signatures || full}
								aria-label={t("pdfEditor.saveSignature")}
								onCheckedChange={(v) => setKeep(v === true)}
							/>
							<FieldLabel htmlFor={id}>
								{t("pdfEditor.saveSignature")}
							</FieldLabel>
						</Field>
						{full && <p role="status">{t("pdfEditor.SIGNATURE_LIMIT")}</p>}
						{keep && (
							<Field>
								<FieldLabel htmlFor={id + "-name"}>
									{t("pdfEditor.signatureName")}
								</FieldLabel>
								<Input
									id={id + "-name"}
									maxLength={50}
									value={name}
									onChange={(e) => setName(e.target.value)}
								/>
							</Field>
						)}
					</FieldSet>
				)}
				{message && <p role="alert">{message}</p>}
				{failed && <p role="alert">{t("pdfEditor.IMAGE_INVALID")}</p>}
				<DialogFooter>
					<Button
						variant="ghost"
						aria-label={t("common.cancel")}
						disabled={busy}
						onClick={onClose}
					>
						{t("common.cancel")}
					</Button>
					{signature && (
						<>
							<Button
								variant="outline"
								aria-label={t("common.clear")}
								disabled={(!ink && !uploaded) || busy}
								onClick={() => {
									const node = canvas.current;
									node
										?.getContext("2d")
										?.clearRect(0, 0, node.width, node.height);
									setInk(false);
									setUploaded(undefined);
								}}
							>
								{t("common.clear")}
							</Button>
							<Button
								aria-label={t(
									uploaded
										? "pdfEditor.useUploadedSignature"
										: "pdfEditor.useSignature",
								)}
								disabled={
									(!ink && !uploaded) ||
									busy ||
									(keep && (!name.trim() || full))
								}
								onClick={() => void run(accept)}
							>
								{t(
									uploaded
										? "pdfEditor.useUploadedSignature"
										: "pdfEditor.useSignature",
								)}
							</Button>
						</>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
