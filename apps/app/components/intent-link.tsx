"use client";

import Link from "next/link";
import { type ComponentProps, useState } from "react";

export function IntentLink({
	onPointerEnter,
	onFocus,
	prefetch,
	...props
}: ComponentProps<typeof Link>) {
	const [active, setActive] = useState(false);
	return (
		<Link
			{...props}
			prefetch={active ? prefetch : false}
			onPointerEnter={(event) => {
				setActive(true);
				onPointerEnter?.(event);
			}}
			onFocus={(event) => {
				setActive(true);
				onFocus?.(event);
			}}
		/>
	);
}
