import type { EventKind } from "@/lib/operations/model";
export interface Orbit {
	motion(enabled: boolean): void;
	event(country: string | null, kind: EventKind): void;
	dispose(): void;
}
export function mountOrbit(canvas: HTMLCanvasElement): Orbit;
