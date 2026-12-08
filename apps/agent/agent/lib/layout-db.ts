type Point = { x: number; y: number };
const cross = (a: Point, b: Point, c: Point) =>
	(b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

function convexHull(points: Point[]) {
	points.sort((a, b) => a.x - b.x || a.y - b.y);
	const half = (ordered: Point[]) => {
		const side: Point[] = [];
		for (const p of ordered) {
			while (
				side.length >= 2 &&
				cross(side[side.length - 2]!, side[side.length - 1]!, p) <= 0
			)
				side.pop();
			side.push(p);
		}
		side.pop();
		return side;
	};
	return [...half(points), ...half(points.reverse())];
}

function expandedRectangle(points: Point[], width: number, height: number) {
	const hull = convexHull(points);
	let best = Infinity,
		result;
	for (let i = 0; i < hull.length; i++) {
		const p = hull[i]!,
			q = hull[(i + 1) % hull.length]!;
		const length = Math.hypot(q.x - p.x, q.y - p.y);
		if (!length) continue;
		const ux = (q.x - p.x) / length,
			uy = (q.y - p.y) / length;
		let left = Infinity,
			top = Infinity,
			right = -Infinity,
			bottom = -Infinity;
		for (const v of hull) {
			const x = v.x * ux + v.y * uy,
				y = v.y * ux - v.x * uy;
			left = Math.min(left, x);
			right = Math.max(right, x);
			top = Math.min(top, y);
			bottom = Math.max(bottom, y);
		}
		const w = right - left + 1,
			h = bottom - top + 1,
			area = w * h;
		if (area >= best) continue;
		best = area;
		const pad = (1.5 * area) / (2 * (w + h));
		const cx = ((right + left) / 2) * ux - ((bottom + top) / 2) * uy;
		const cy = ((right + left) / 2) * uy + ((bottom + top) / 2) * ux;
		const dx =
			(Math.abs(ux) * (w + 2 * pad) + Math.abs(uy) * (h + 2 * pad)) / 2;
		const dy =
			(Math.abs(uy) * (w + 2 * pad) + Math.abs(ux) * (h + 2 * pad)) / 2;
		const x = Math.max(0, Math.floor(cx - dx)),
			y = Math.max(0, Math.floor(cy - dy));
		result = {
			x,
			y,
			width: Math.min(width, Math.ceil(cx + dx)) - x,
			height: Math.min(height, Math.ceil(cy + dy)) - y,
		};
	}
	return result;
}

export function dbBoxes(scores: Float32Array, width: number, height: number) {
	const seen = new Uint8Array(scores.length),
		queue = new Int32Array(scores.length);
	const boxes = [];
	for (let index = 0; index < scores.length; index++) {
		if (seen[index] || scores[index]! < 0.3) continue;
		let start = 0,
			end = 1,
			sum = 0;
		queue[0] = index;
		seen[index] = 1;
		const edges = new Map<number, [number, number]>();
		while (start < end) {
			const i = queue[start++]!,
				y = Math.floor(i / width),
				x = i - y * width;
			sum += scores[i]!;
			const row = edges.get(y);
			if (row) {
				row[0] = Math.min(row[0], x);
				row[1] = Math.max(row[1], x);
			} else edges.set(y, [x, x]);
			for (
				let yy = Math.max(0, y - 1);
				yy <= Math.min(height - 1, y + 1);
				yy++
			) {
				for (
					let xx = Math.max(0, x - 1);
					xx <= Math.min(width - 1, x + 1);
					xx++
				) {
					const j = yy * width + xx;
					if (!seen[j] && scores[j]! >= 0.3) {
						seen[j] = 1;
						queue[end++] = j;
					}
				}
			}
		}
		if (end < 6 || sum / end < 0.55 || edges.size < 2) continue;
		const points = Array.from(edges, ([y, [a, b]]) => [
			{ x: a, y },
			{ x: b, y },
		]).flat();
		const rect = expandedRectangle(points, width, height);
		if (rect) boxes.push(rect);
		if (boxes.length > 2000) throw new Error("OBJECT_LIMIT");
	}
	return boxes;
}
