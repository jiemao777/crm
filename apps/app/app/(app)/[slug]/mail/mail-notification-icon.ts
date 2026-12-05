const SIZE = 192;
const icons = new Map<number, string>();

function roundedRect(
	context: CanvasRenderingContext2D,
	x: number,
	y: number,
	width: number,
	height: number,
	radius: number,
) {
	context.beginPath();
	context.moveTo(x + radius, y);
	context.lineTo(x + width - radius, y);
	context.quadraticCurveTo(x + width, y, x + width, y + radius);
	context.lineTo(x + width, y + height - radius);
	context.quadraticCurveTo(
		x + width,
		y + height,
		x + width - radius,
		y + height,
	);
	context.lineTo(x + radius, y + height);
	context.quadraticCurveTo(x, y + height, x, y + height - radius);
	context.lineTo(x, y + radius);
	context.quadraticCurveTo(x, y, x + radius, y);
	context.closePath();
}

function label(value: number) {
	return value > 99 ? "99+" : String(value);
}

function fontSize(value: number) {
	const text = label(value);
	if (text.length > 2) return 28;
	return text.length > 1 ? 40 : 46;
}

export function mailNotificationIcon(count: number): string | undefined {
	if (typeof document === "undefined") return undefined;
	const value = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
	const cached = icons.get(value);
	if (cached) return cached;
	const canvas = document.createElement("canvas");
	canvas.width = SIZE;
	canvas.height = SIZE;
	const context = canvas.getContext("2d");
	if (!context) return undefined;
	context.fillStyle = "#ffffff";
	roundedRect(context, 0, 0, SIZE, SIZE, 44);
	context.fill();
	context.strokeStyle = "#1a73e8";
	context.lineWidth = 11;
	context.lineJoin = "round";
	context.lineCap = "round";
	roundedRect(context, 34, 58, 124, 82, 14);
	context.stroke();
	context.beginPath();
	context.moveTo(44, 70);
	context.lineTo(96, 106);
	context.lineTo(148, 70);
	context.stroke();
	if (value > 0) {
		context.beginPath();
		context.arc(144, 48, 44, 0, Math.PI * 2);
		context.fillStyle = "#ffffff";
		context.fill();
		context.beginPath();
		context.arc(144, 48, 37, 0, Math.PI * 2);
		context.fillStyle = "#ef4444";
		context.fill();
		context.fillStyle = "#ffffff";
		context.textAlign = "center";
		context.textBaseline = "middle";
		context.font = `600 ${fontSize(value)}px "Segoe UI", -apple-system, Roboto, sans-serif`;
		context.fillText(label(value), 144, 49);
	}
	const url = canvas.toDataURL("image/png");
	if (icons.size >= 32) icons.clear();
	icons.set(value, url);
	return url;
}
