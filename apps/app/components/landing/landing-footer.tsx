import Link from "next/link";
import { Wordmark } from "./wordmark";

export function LandingFooter() {
	return (
		<footer className="relative flex w-full shrink-0 justify-center border-border border-t">
			<div className="flex w-full max-w-6xl flex-wrap items-center justify-between gap-6 px-6 py-8">
				<Wordmark />
				<Link
					href="/sign-in"
					className="text-sm text-muted-foreground hover:text-foreground"
				>
					Sign in to PANGOO
				</Link>
			</div>
		</footer>
	);
}
