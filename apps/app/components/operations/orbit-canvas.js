import data from "./earth.json";
const { geography, land, countries } = data;
const coords = Object.fromEntries(
	countries.flatMap((c) =>
		c.names.map((n) => [n.trim().toLowerCase(), c.location]),
	),
);
export function mountOrbit(canvas) {
	let motionOn = true,
		eventColor = "#91eff1",
		reverse = false;
	const ctx = canvas.getContext("2d");
	const rad = Math.PI / 180,
		tau = 2 * Math.PI,
		tilt = 0.38,
		ct = Math.cos(tilt),
		st = Math.sin(tilt);
	const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
	const mix = (a, b, t) => a + (b - a) * t;
	let w = 0,
		h = 0,
		cx = 0,
		cy = 0,
		r = 0,
		elapsed = 0,
		raf = 0,
		last = null,
		painted = -1,
		visible = true,
		baseYaw = 67,
		drag = null,
		focus = null,
		signalCountry = "",
		signalTime = -10;
	const texture = document.createElement("canvas");
	texture.width = 1080;
	texture.height = 540;
	const tc = texture.getContext("2d", { willReadFrequently: true });
	tc.fillStyle = "#000";
	tc.fillRect(0, 0, 1080, 540);
	for (const rings of geography) {
		tc.beginPath();
		for (const ring of rings) {
			ring.forEach(([x, y], i) => {
				const a = (x + 180) * 3,
					b = (90 - y) * 3;
				if (i === 0) tc.moveTo(a, b);
				else tc.lineTo(a, b);
			});
			tc.closePath();
		}
		tc.fillStyle = "rgb(175,0,0)";
		tc.fill("evenodd");
		tc.strokeStyle = "rgb(215,195,0)";
		tc.lineWidth = 1.5;
		tc.stroke();
	}
	tc.fillStyle = "rgb(182,0,225)";
	for (const [lat, lon] of land)
		tc.fillRect((lon + 180) * 3, (90 - lat) * 3, 1.7, 1.7);
	const atlas = tc.getImageData(0, 0, 1080, 540).data;
	const surface = document.createElement("canvas"),
		sc = surface.getContext("2d");
	let look = [],
		pixels = null,
		n = 0;
	function prepareSurface() {
		n = Math.min(
			550,
			Math.ceil(r * 2 * (window.devicePixelRatio > 1.4 ? 1.35 : 1)),
		);
		surface.width = n;
		surface.height = n;
		pixels = sc.createImageData(n, n);
		look = [];
		for (let j = 0; j < n; j++)
			for (let i = 0; i < n; i++) {
				const x = (i + 0.5 - n / 2) / (n / 2),
					y = (n / 2 - j - 0.5) / (n / 2),
					z2 = 1 - x * x - y * y;
				if (z2 < 0) continue;
				const z = Math.sqrt(z2),
					lat = Math.asin(y * ct + z * st) / rad,
					lon = Math.atan2(x, z * ct - y * st) / rad;
				const edge = Math.pow(1 - z, 3.4),
					day = clamp(-0.72 * x + 0.5 * y + 0.43 * z + 0.2, 0, 1),
					warm = clamp(0.62 * x - 0.45 * y + 0.28, 0, 1);
				const sea = [
					8 + 18 * day + edge * 64 + warm * 11,
					11 + 29 * day + edge * 109,
					28 + 45 * day + edge * 124 + warm * 12,
				];
				const coast = [
					75 + 72 * day + 82 * warm,
					120 + 114 * day - 26 * warm,
					182 + 70 * day,
				];
				const ground = [
					17 + 55 * day + 55 * warm,
					25 + 90 * day - 10 * warm,
					51 + 91 * day + 25 * warm,
				];
				const dot = [
					49 + 65 * day + 48 * warm,
					70 + 122 * day - 10 * warm,
					119 + 110 * day + 15 * warm,
				];
				look.push({
					p: (j * n + i) * 4,
					base: clamp(Math.floor((90 - lat) * 3), 0, 539) * 1080,
					u: Math.floor((180 + lon) * 3) + 1080,
					sea,
					coast,
					ground,
					dot,
				});
			}
	}
	function planet(yaw) {
		const shift = Math.round(yaw * 3),
			arr = pixels.data;
		for (const s of look) {
			const k = 4 * (s.base + ((((s.u + shift) % 1080) + 1080) % 1080)),
				col =
					atlas[k + 1] > 55
						? s.coast
						: atlas[k + 2] > 65
							? s.dot
							: atlas[k] > 69
								? s.ground
								: s.sea;
			arr[s.p] = col[0];
			arr[s.p + 1] = col[1];
			arr[s.p + 2] = col[2];
			arr[s.p + 3] = 255;
		}
		sc.putImageData(pixels, 0, 0);
		ctx.drawImage(surface, cx - r, cy - r, 2 * r, 2 * r);
	}
	function vec(lat, lon) {
		const c = Math.cos(lat * rad);
		return [
			c * Math.sin(lon * rad),
			Math.sin(lat * rad),
			c * Math.cos(lon * rad),
		];
	}
	let sinV = 0,
		cosV = 1;
	function project(v, alt = 1) {
		const x = v[0] * cosV - v[2] * sinV,
			z = v[2] * cosV + v[0] * sinV;
		return [
			cx + r * x * alt,
			cy - r * (v[1] * ct - z * st) * alt,
			z * ct + v[1] * st,
		];
	}
	function line(points, color, weight = 1) {
		ctx.beginPath();
		let visibleSegment = false;
		for (const a of points) {
			if (a[2] < -0.015) {
				visibleSegment = false;
				continue;
			}
			if (visibleSegment) ctx.lineTo(a[0], a[1]);
			else ctx.moveTo(a[0], a[1]);
			visibleSegment = true;
		}
		ctx.strokeStyle = color;
		ctx.lineWidth = weight;
		ctx.stroke();
	}
	const home = vec(31.2, 121.5),
		routeColors = ["#a6ffef", "#ed90ff", "#95b6ff", "#ffe1a3"];
	const paths = {};
	for (const [country, pair] of Object.entries(coords)) {
		const a = vec(...pair),
			ang = Math.acos(
				clamp(
					a.reduce((n, v, i) => n + v * home[i], 0),
					-1,
					1,
				),
			);
		paths[country] = Array.from({ length: 72 }, (_, i) => {
			const f = i / 71,
				a1 = Math.sin((1 - f) * ang) / Math.sin(ang),
				b1 = Math.sin(f * ang) / Math.sin(ang);
			return [
				a.map((v, j) => v * a1 + home[j] * b1),
				1 + Math.sin(f * Math.PI) * (0.085 + Math.min(0.32, ang * 0.16)),
			];
		});
	}
	const mesh = [
		...[-60, -30, 0, 30, 60].map((lat) =>
			Array.from({ length: 91 }, (_, i) => vec(lat, -180 + i * 4)),
		),
		...Array.from({ length: 12 }, (_, k) =>
			Array.from({ length: 51 }, (_, i) => vec(-90 + i * 3.6, k * 30)),
		),
	];
	function flare(x, y, size, color) {
		const grad = ctx.createRadialGradient(x, y, 0, x, y, size);
		grad.addColorStop(0, color);
		grad.addColorStop(1, "transparent");
		ctx.fillStyle = grad;
		ctx.fillRect(x - size, y - size, size * 2, size * 2);
	}
	function orbitPoint(angle, offset = 0) {
		const a = r * (1.62 + offset),
			b = r * (0.32 + offset * 0.28),
			tilt = -0.276;
		const u = a * Math.cos(angle),
			v = b * Math.sin(angle);
		return [
			cx + u * Math.cos(tilt) - v * Math.sin(tilt),
			cy + u * Math.sin(tilt) + v * Math.cos(tilt),
			Math.sin(angle),
		];
	}
	function rings(front, t) {
		ctx.save();
		const grad = ctx.createLinearGradient(cx - r * 1.6, 0, cx + r * 1.6, 0);
		grad.addColorStop(0, "#65ecff");
		grad.addColorStop(0.28, "#57b4e9");
		grad.addColorStop(0.55, "#d4c1ff");
		grad.addColorStop(0.82, "#f491e8");
		grad.addColorStop(1, "#d9a7ff");
		const a = front ? 0 : Math.PI;
		for (const [off, alpha, lw] of [
			[-0.08, 0.22, 1],
			[-0.042, 0.12, 4],
			[-0.018, 0.1, 8],
			[0, 0.88, 1.4],
			[0.028, 0.55, 0.65],
			[0.078, 0.25, 1],
			[0.097, 0.12, 0.8],
		]) {
			ctx.globalAlpha = alpha;
			ctx.strokeStyle = grad;
			ctx.lineWidth = lw;
			ctx.beginPath();
			for (let i = 0; i <= 120; i++) {
				const p = orbitPoint(a + (Math.PI * i) / 120, off);
				if (i) ctx.lineTo(p[0], p[1]);
				else ctx.moveTo(p[0], p[1]);
			}
			ctx.stroke();
		}
		for (let k = 0; k < 96; k++) {
			const angle = (k * 2.39996 + t * 0.07) % tau;
			if (angle < Math.PI !== front) continue;
			const p = orbitPoint(angle, Math.sin(k * 47) * 0.072);
			ctx.globalAlpha = 0.22 + (k % 7) / 14;
			ctx.fillStyle = k % 4 === 0 ? "#d6faff" : "#dcb2fc";
			ctx.fillRect(p[0], p[1], k % 6 === 0 ? 1.8 : 1, 1);
		}
		ctx.globalAlpha = 1;
		const moving = (t * 0.43 + 1.9) % tau;
		if (moving < Math.PI === front) {
			const p = orbitPoint(moving);
			flare(p[0], p[1], 12, "#d1b1ffba");
			ctx.fillStyle = "#fff2ff";
			ctx.fillRect(p[0] - 1, p[1] - 1, 3, 2);
		}
		ctx.restore();
	}
	function background(t) {
		ctx.clearRect(0, 0, w, h);
		ctx.save();
		const fade = ctx.createLinearGradient(w * 0.06, 0, w * 0.97, 0);
		fade.addColorStop(0, "rgba(131,94,224,0)");
		fade.addColorStop(0.32, "rgba(109,89,222,.24)");
		fade.addColorStop(0.58, "rgba(124,127,255,.48)");
		fade.addColorStop(0.78, "rgba(210,117,242,.61)");
		fade.addColorStop(1, "rgba(141,108,236,.04)");
		ctx.strokeStyle = fade;
		const small = w < 600;
		for (let k = 0; k < 27; k++) {
			ctx.lineWidth = k % 5 === 0 ? 1.1 : 0.55;
			ctx.beginPath();
			for (let i = 0; i <= 113; i++) {
				const q = i / 113,
					x = w * q,
					amp = small ? 0.085 : 0.15;
				const y =
					h *
					(0.6 +
						0.2 * Math.sin(q * 5.2 + t * 0.09) +
						amp * Math.sin(q * 13.8 + k * 0.038 + t * 0.13) +
						(k - 13) * 0.0048 * Math.cos(q * 5.1 - t * 0.15));
				if (i) ctx.lineTo(x, y);
				else ctx.moveTo(x, y);
			}
			ctx.stroke();
		}
		for (let i = 0; i < 110; i++) {
			const x = ((((i * 7.9831) % 1) + 1) % 1) * w,
				y = ((((i * i * 0.19413 + i * 0.4431) % 1) + 1) % 1) * h;
			if (x < w * 0.28 && !small) continue;
			const f = 0.28 + 0.38 * (0.5 + 0.5 * Math.sin(i * 31 + t * 0.62));
			ctx.fillStyle = "rgba(209,216,255," + f + ")";
			ctx.fillRect(x, y, i % 9 === 0 ? 1.7 : 1, 1);
			if (i % 22 === 0) {
				ctx.fillStyle = "#cec5ff36";
				ctx.fillRect(x - 2, y, 5, 1);
				ctx.fillRect(x, y - 2, 1, 5);
			}
		}
		ctx.restore();
	}
	function label(text, point, dx, dy) {
		if (w < 650 || point[2] < 0.15) return;
		const x = point[0] + dx,
			y = point[1] + dy;
		ctx.beginPath();
		ctx.moveTo(point[0], point[1]);
		ctx.lineTo(x, y);
		ctx.lineTo(x + (dx < 0 ? -12 : 12), y);
		ctx.strokeStyle = "#c7dafa9c";
		ctx.lineWidth = 0.75;
		ctx.stroke();
		ctx.fillStyle = "#e1edff";
		ctx.font = '10px "Microsoft YaHei UI", sans-serif';
		ctx.textAlign = dx < 0 ? "right" : "left";
		ctx.fillText(text, x + (dx < 0 ? -1 : 1), y - 4);
		ctx.textAlign = "left";
	}
	function paint() {
		if (!ctx || !n) return;
		const t = elapsed / 1000;
		let yaw = baseYaw + Math.sin(t / 16) * 6;
		if (focus && !drag) {
			const f = clamp((elapsed - focus.t) / 730, 0, 1);
			const easing = 1 - Math.pow(1 - f, 3);
			yaw = mix(focus.from, focus.to, motionOn ? easing : 1);
			baseYaw = yaw - Math.sin(t / 16) * 6;
			if (f >= 1 || !motionOn) focus = null;
		}
		sinV = Math.sin(yaw * rad);
		cosV = Math.cos(yaw * rad);
		background(t);
		fiber(t);
		ctx.save();
		const glow = ctx.createRadialGradient(cx, cy, r * 0.8, cx, cy, r * 1.57);
		glow.addColorStop(0, "#7888ff00");
		glow.addColorStop(0.26, "#9480ff32");
		glow.addColorStop(0.48, "#6f82ea18");
		glow.addColorStop(1, "#7477ff00");
		ctx.fillStyle = glow;
		ctx.fillRect(cx - r * 1.6, cy - r * 1.59, r * 3.2, r * 3.19);
		rings(false, t);
		planet(yaw);
		for (const g of mesh)
			line(
				g.map((v) => project(v)),
				"#b5dcff21",
				0.6,
			);
		const rim = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
		rim.addColorStop(0, "#aefafa");
		rim.addColorStop(0.38, "#a1b9fa");
		rim.addColorStop(0.74, "#bd89cd");
		rim.addColorStop(1, "#5f5793");
		ctx.strokeStyle = rim;
		ctx.lineWidth = 1.25;
		ctx.beginPath();
		ctx.arc(cx, cy, r, 0, tau);
		ctx.stroke();
		const active = elapsed - signalTime < 4100 ? signalCountry : "";
		const countries = active && paths[active] ? [active] : [];
		for (const [i, k] of countries.entries()) {
			const pts = paths[k].map(([v, alt]) => project(v, alt)),
				special = active === k,
				c = eventColor;
			ctx.globalAlpha = special ? 0.95 : 0.64;
			line(pts, c, special ? 1.9 : 1);
			ctx.globalAlpha = 1;
			const distance = Math.min(0.999, (elapsed - signalTime) / 1700);
			const q = reverse ? 1 - distance : distance;
			const end = Math.floor(q * 71);
			const part = reverse
				? pts.slice(end, end + 10)
				: pts.slice(Math.max(0, end - 9), end + 1);
			line(part, c, 2.1);
			const p = pts[end];
			if (p && p[2] > 0) {
				flare(
					p[0],
					p[1],
					special ? 14 : 7,
					special ? "#ffeaa7d9" : "#baf4ffa8",
				);
				ctx.fillStyle = "#fff";
				ctx.beginPath();
				ctx.arc(p[0], p[1], special ? 2.5 : 1.5, 0, tau);
				ctx.fill();
			}
			if (pts[0][2] > 0.02) {
				ctx.strokeStyle = c;
				ctx.lineWidth = 1;
				ctx.beginPath();
				ctx.arc(pts[0][0], pts[0][1], 3, 0, tau);
				ctx.stroke();
			}
		}
		rings(true, t);
		const sh = project(home);
		if (sh[2] > 0) {
			const pulse = (t * 0.63) % 1;
			flare(sh[0], sh[1], 11, "#9cffefcf");
			ctx.strokeStyle = "rgba(142,255,240," + (1 - pulse) * 0.8 + ")";
			ctx.lineWidth = 1;
			ctx.beginPath();
			ctx.arc(sh[0], sh[1], 3 + pulse * 13, 0, tau);
			ctx.stroke();
			ctx.fillStyle = "#e2fff6";
			ctx.beginPath();
			ctx.arc(sh[0], sh[1], 2.2, 0, tau);
			ctx.fill();
			label("Pangoo", sh, 14, -18);
		}
		const country = active;
		if (coords[country])
			label(country, project(vec(...coords[country])), -19, -12);
		ctx.restore();
	}
	function refreshWorld() {
		if (raf) cancelAnimationFrame(raf);
		raf = 0;
		last = null;
		paint();
		if (motionOn && !document.hidden && visible)
			raf = requestAnimationFrame(frame);
	}
	function frame(now) {
		raf = 0;
		if (!motionOn || !visible || document.hidden) {
			last = null;
			return;
		}
		if (last !== null) elapsed += Math.min(85, now - last);
		last = now;
		if (now - painted >= 30) {
			paint();
			painted = now;
		}
		raf = requestAnimationFrame(frame);
	}
	function size() {
		const rect = canvas.getBoundingClientRect(),
			dpr = Math.min(devicePixelRatio || 1, 2);
		w = rect.width;
		h = rect.height;
		if (!w || !h || !ctx) return;
		canvas.width = Math.round(w * dpr);
		canvas.height = Math.round(h * dpr);
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		const mobile = w < 570;
		r = Math.min(h * (mobile ? 0.33 : 0.435), w * (mobile ? 0.2 : 0.18));
		cx = w * (mobile ? 0.72 : 0.703);
		cy = h * (mobile ? 0.44 : 0.505);
		prepareSurface();
		refreshWorld();
	}
	function aim(country) {
		if (!coords[country]) return;
		const from = baseYaw + Math.sin(elapsed / 16000) * 6;
		const delta = ((coords[country][1] - 121.5 + 540) % 360) - 180;
		const mid = 121.5 + delta / 2,
			rotate = ((mid - from + 540) % 360) - 180;
		focus = { from, to: from + rotate, t: elapsed };
		signalCountry = country;
		signalTime = elapsed;
		paint();
	}
	function fiber(t) {
		const tone = eventColor,
			burst = clamp(1 - (t - signalTime / 1000) / 2.4, 0, 1),
			sign = reverse ? -1 : 1;
		const small = w < 600;
		const x0 = w * (small ? 0.43 : 0.23),
			x1 = cx - r * 0.14;
		const cy0 = h * (small ? 0.71 : 0.65),
			cy1 = cy + r * 0.24;
		const pointAt = (q, angle) => {
			const envelope = Math.sin(q * Math.PI);
			const spine =
				cy0 * (1 - q) +
				cy1 * q +
				Math.sin(5.7 * q + t * 0.57) * h * 0.083 * envelope;
			return [
				x0 + (x1 - x0) * q,
				spine +
					Math.sin(11.2 * q - sign * t * 1.23 + angle) *
						envelope *
						h *
						(small ? 0.041 : 0.064) *
						(1 + burst * 0.45),
			];
		};
		ctx.save();
		const grad = ctx.createLinearGradient(x0, 0, x1, 0);
		grad.addColorStop(0, tone + "00");
		grad.addColorStop(0.17, tone + "42");
		grad.addColorStop(0.53, tone + "d5");
		grad.addColorStop(0.79, "#d6c3ffa0");
		grad.addColorStop(1, tone + "00");
		for (let strand = 0; strand < 12; strand++) {
			const a = (tau * strand) / 12;
			ctx.beginPath();
			for (let j = 0; j <= 88; j++) {
				const point = pointAt(j / 88, a);
				if (j) ctx.lineTo(...point);
				else ctx.moveTo(...point);
			}
			ctx.globalAlpha = strand % 4 === 0 ? 0.65 : 0.37;
			ctx.strokeStyle = grad;
			ctx.lineWidth = strand % 4 === 0 ? 1.05 : 0.65;
			ctx.stroke();
		}
		for (let i = 0; i < 5; i++) {
			let q = (t * (0.17 + 0.012 * i) + i * 0.211) % 1;
			if (sign < 0) q = 1 - q;
			const a = (tau * i) / 5,
				at = pointAt(q, a),
				fade = Math.sin(q * Math.PI);
			ctx.globalAlpha = fade * 0.89;
			ctx.strokeStyle = tone;
			ctx.lineWidth = 1.6;
			ctx.beginPath();
			for (let j = 0; j <= 6; j++) {
				const v = pointAt(clamp(q - sign * (6 - j) * 0.0034, 0, 1), a);
				if (j) ctx.lineTo(...v);
				else ctx.moveTo(...v);
			}
			ctx.stroke();
			flare(at[0], at[1], 7 + burst * 3, tone + "94");
			ctx.fillStyle = "#f6ffff";
			ctx.beginPath();
			ctx.arc(at[0], at[1], 1.35, 0, tau);
			ctx.fill();
		}
		ctx.restore();
	}

	const resize = new ResizeObserver(size);
	const intersection = new IntersectionObserver((entries) => {
		visible = entries[0].isIntersecting;
		refreshWorld();
	});
	const controller = new AbortController();
	const options = { signal: controller.signal };
	canvas.addEventListener(
		"pointerdown",
		(event) => {
			if (event.button !== 0) return;
			focus = null;
			drag = { x: event.clientX };
			canvas.setPointerCapture(event.pointerId);
		},
		options,
	);
	canvas.addEventListener(
		"pointermove",
		(event) => {
			if (!drag) return;
			baseYaw = (baseYaw + (drag.x - event.clientX) * 0.55) % 360;
			drag.x = event.clientX;
			paint();
		},
		options,
	);
	canvas.addEventListener("lostpointercapture", () => (drag = null), options);
	canvas.addEventListener(
		"keydown",
		(event) => {
			if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
			event.preventDefault();
			focus = null;
			baseYaw += event.key === "ArrowLeft" ? -12 : 12;
			paint();
		},
		options,
	);
	document.addEventListener("visibilitychange", refreshWorld, options);
	resize.observe(canvas);
	intersection.observe(canvas);
	size();
	return {
		motion(enabled) {
			motionOn = enabled;
			refreshWorld();
		},
		event(country, kind) {
			eventColor = {
				arrival: "#84f7e6",
				assign: "#d6adff",
				alert: "#ffac91",
				reply: "#9cf6b4",
			}[kind];
			reverse = kind === "reply";
			const key = country?.trim().toLowerCase();
			signalCountry = "";
			signalTime = elapsed;
			if (key && Object.hasOwn(paths, key)) aim(key);
			else paint();
		},
		dispose() {
			controller.abort();
			resize.disconnect();
			intersection.disconnect();
			cancelAnimationFrame(raf);
		},
	};
}
