import "server-only";

import { CurrentScope } from "./scope";

function ReadJpeg(View: DataView) {
	for (let At = 2; At + 9 < View.byteLength; ) {
		if (View.getUint8(At) !== 0xff) return null;
		const Kind = View.getUint8(At + 1);
		if (Kind >= 0xc0 && Kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(Kind)) return { Width: View.getUint16(At + 7), Height: View.getUint16(At + 5) };
		At += Kind === 0xff ? 1 : 2 + View.getUint16(At + 2);
	}
	return null;
}

function ReadWebp(View: DataView) {
	const Kind = View.getUint8(15);
	if (Kind === 0x58) return { Width: 1 + (View.getUint32(24, true) & 0xffffff), Height: 1 + (View.getUint32(26, true) >>> 8) };
	if (Kind === 0x4c) return { Width: 1 + (View.getUint32(21, true) & 0x3fff), Height: 1 + ((View.getUint32(21, true) >>> 14) & 0x3fff) };
	return { Width: View.getUint16(26, true) & 0x3fff, Height: View.getUint16(28, true) & 0x3fff };
}

export async function InspectImage(Input: Uint8Array) {
	if (Input.byteLength < 40) return null;
	const View = new DataView(Input.buffer, Input.byteOffset, Input.byteLength);
	const Found = View.getUint16(0) === 0xffd8 ? ReadJpeg(View) : View.getUint32(0) === 0x89504e47 ? { Width: View.getUint32(16), Height: View.getUint32(20) } : View.getUint32(0) === 0x52494646 && View.getUint32(8) === 0x57454250 ? ReadWebp(View) : null;
	return Found && Found.Width > 0 && Found.Height > 0 ? Found : null;
}

export async function ConvertImage(Input: Uint8Array) {
	const Output = await CurrentScope().Convert(new Uint8Array(Input));
	if (!Output) throw new Error("The picture could not be converted.");
	return { ...Output, Body: Buffer.from(Output.Body.buffer, Output.Body.byteOffset, Output.Body.byteLength) };
}

export async function ShrinkImage(_Input: Uint8Array, _Width: number): Promise<Buffer | null> {
	return null;
}
