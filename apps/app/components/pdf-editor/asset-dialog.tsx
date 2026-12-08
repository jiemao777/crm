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
import { useRef, useState, type PointerEvent } from "react";
import { useLanguage } from "@/lib/i18n";
import type { ImageAsset } from "./editor-state";
import { signatureAsset, uploadAsset } from "./image-asset";

export function AssetDialog({
	signature,
	onAccept,
	onClose,
}: {
	signature: boolean;
	onAccept: (asset: ImageAsset) => void;
	onClose: () => void;
}) {
	const { t } = useLanguage();
	const canvas = useRef<HTMLCanvasElement>(null);
	const pointer = useRef<number | null>(null);
	const [ink, setInk] = useState(false);
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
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
			onAccept(await uploadAsset(file, signature));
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
			<DialogContent showCloseButton={false} aria-busy={busy}>
				<DialogHeader>
					<DialogTitle>
						{t(signature ? "pdfEditor.signature" : "pdfEditor.upload")}
					</DialogTitle>
					<DialogDescription>
						{signature ? t("pdfEditor.draw") : "PNG / JPEG"}
					</DialogDescription>
				</DialogHeader>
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
								disabled={!ink || busy}
								onClick={() => {
									const node = canvas.current;
									node
										?.getContext("2d")
										?.clearRect(0, 0, node.width, node.height);
									setInk(false);
								}}
							>
								{t("common.clear")}
							</Button>
							<Button
								aria-label={t("pdfEditor.useSignature")}
								disabled={!ink || busy}
								onClick={() => {
									try {
										const asset =
											canvas.current && signatureAsset(canvas.current);
										if (asset) onAccept(asset);
										else setFailed(true);
									} catch {
										setFailed(true);
									}
								}}
							>
								{t("pdfEditor.useSignature")}
							</Button>
						</>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
