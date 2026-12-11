"use client";

import { Button } from "@crm/ui/components/button";
import { useState } from "react";
import { toast } from "sonner";

export function PartnerBankNumber({
	masked,
	canReveal,
	reveal,
}: {
	masked: string | null;
	canReveal: boolean;
	reveal: () => Promise<string | null>;
}) {
	const [revealed, setRevealed] = useState<string | null>(null);
	const [pending, setPending] = useState(false);
	return (
		<div className="flex flex-wrap items-center gap-2">
			<span>{canReveal ? (revealed ?? masked) : masked}</span>
			{canReveal ? (
				<Button
					variant="outline"
					size="sm"
					disabled={pending}
					onClick={async () => {
						if (revealed) {
							setRevealed(null);
							return;
						}
						setPending(true);
						try {
							setRevealed(await reveal());
						} catch {
							toast.error("无法查看完整银行账号");
						} finally {
							setPending(false);
						}
					}}
				>
					{revealed ? "隐藏账号" : "查看完整账号"}
				</Button>
			) : null}
		</div>
	);
}
