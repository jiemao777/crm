export function syntheticEml(
	id: string,
	subject = "Synthetic import fixture",
	sender = "buyer@example.test",
	references?: string,
) {
	return Buffer.from(
		[
			`Message-ID: <${id}>`,
			`From: Buyer <${sender}>`,
			"To: Sales <sales@example.test>",
			`Subject: ${subject}`,
			"Date: Wed, 7 Oct 2026 12:00:00 +0000",
			...(references ? [`References: <${references}>`] : []),
			"MIME-Version: 1.0",
			"Content-Type: text/plain; charset=utf-8",
			"",
			"Synthetic historical mail body.",
		].join("\r\n"),
	);
}
function crc32(buffer: Buffer) {
	let crc = 0xffffffff;
	for (const byte of buffer) {
		crc ^= byte;
		for (let bit = 0; bit < 8; bit++)
			crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
	}
	return (crc ^ 0xffffffff) >>> 0;
}
export function syntheticZip(entries: { path: string; data: Buffer }[]) {
	const contents: Buffer[] = [];
	const directory: Buffer[] = [];
	let offset = 0;
	for (const entry of entries) {
		const name = Buffer.from(entry.path);
		const checksum = crc32(entry.data);
		const local = Buffer.alloc(30);
		local.writeUInt32LE(0x04034b50, 0);
		local.writeUInt16LE(20, 4);
		local.writeUInt32LE(checksum, 14);
		local.writeUInt32LE(entry.data.length, 18);
		local.writeUInt32LE(entry.data.length, 22);
		local.writeUInt16LE(name.length, 26);
		const central = Buffer.alloc(46);
		central.writeUInt32LE(0x02014b50, 0);
		central.writeUInt16LE(20, 4);
		central.writeUInt16LE(20, 6);
		central.writeUInt32LE(checksum, 16);
		central.writeUInt32LE(entry.data.length, 20);
		central.writeUInt32LE(entry.data.length, 24);
		central.writeUInt16LE(name.length, 28);
		central.writeUInt32LE(offset, 42);
		contents.push(local, name, entry.data);
		directory.push(central, name);
		offset += local.length + name.length + entry.data.length;
	}
	const central = Buffer.concat(directory);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(entries.length, 8);
	end.writeUInt16LE(entries.length, 10);
	end.writeUInt32LE(central.length, 12);
	end.writeUInt32LE(offset, 16);
	return Buffer.concat([...contents, central, end]);
}
export function syntheticMultipart(
	data: Buffer,
	filename: string,
	boundary = "crm-import-fixture",
) {
	return {
		buffer: Buffer.concat([
			Buffer.from(
				`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`,
			),
			data,
			Buffer.from(`\r\n--${boundary}--\r\n`),
		]),
		headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
	};
}
