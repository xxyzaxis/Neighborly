import "server-only";

import sharp from "sharp";

export async function InspectImage(Input: Uint8Array) {
	const Decoded = await sharp(Input, { limitInputPixels: false, failOn: "error" }).metadata().catch(() => null);
	return Decoded && ["jpeg", "png", "webp", "heif", "gif"].includes(Decoded.format ?? "") ? { Width: Decoded.width, Height: Decoded.height } : null;
}

export async function ConvertImage(Input: Uint8Array) {
	const Output = await sharp(Input, { limitInputPixels: 60_000_000 }).rotate().resize(2000, 2000, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
	return { Body: Output.data, Width: Output.info.width, Height: Output.info.height };
}

export async function ShrinkImage(Input: Uint8Array, Width: number): Promise<Buffer | null> {
	return sharp(Input).resize(Width).webp({ quality: 78 }).toBuffer();
}
