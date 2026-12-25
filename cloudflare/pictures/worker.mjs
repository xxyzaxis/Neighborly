import { DurableObject } from "cloudflare:workers";
import ReadJpeg from "@jsquash/jpeg/codec/dec/mozjpeg_dec.js";
import JpegModule from "@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm";
import StartPng, { decode as ReadPng } from "@jsquash/png/codec/pkg/squoosh_png.js";
import PngModule from "@jsquash/png/codec/pkg/squoosh_png_bg.wasm";
import StartResize, { resize as Resize } from "@jsquash/resize/lib/resize/pkg/squoosh_resize.js";
import ResizeModule from "@jsquash/resize/lib/resize/pkg/squoosh_resize_bg.wasm";
import ReadWebp from "@jsquash/webp/codec/dec/webp_dec.js";
import WebpReadModule from "@jsquash/webp/codec/dec/webp_dec.wasm";
import WriteWebp from "@jsquash/webp/codec/enc/webp_enc.js";
import WebpWriteModule from "@jsquash/webp/codec/enc/webp_enc.wasm";
import { defaultOptions as WebpOptions } from "@jsquash/webp/meta.js";

globalThis.ImageData ??= class {
	constructor(Data, Width, Height) {
		this.data = Data;
		this.width = Width;
		this.height = Height;
	}
};
const Load = (Factory, Module) => Factory({
	noInitialRun: true,
	instantiateWasm: (Imports, Done) => {
		const Instance = new WebAssembly.Instance(Module, Imports);
		Done(Instance);
		return Instance.exports;
	},
});

export class Converter extends DurableObject {
	async Convert(Input) {
		const Work = (this.Queue ?? Promise.resolve()).then(() => this.Process(Input));
		this.Queue = Work.catch(() => null);
		return Work;
	}

	async Process(Input) {
		try {
			let Picture = await this.Decode(Input);
			if (!Picture || Picture.width * Picture.height > 6_500_000) return null;
			const Scale = Math.min(1, 1600 / Math.max(Picture.width, Picture.height));
			if (Scale < 1) {
				await StartResize({ module_or_path: ResizeModule });
				const Width = Math.max(1, Math.round(Picture.width * Scale));
				const Height = Math.max(1, Math.round(Picture.height * Scale));
				Picture = new ImageData(new Uint8ClampedArray(Resize(new Uint8Array(Picture.data.buffer, Picture.data.byteOffset, Picture.data.byteLength), Picture.width, Picture.height, Width, Height, 3, true, true)), Width, Height);
			}
			const Writer = await Load(WriteWebp, WebpWriteModule);
			const Body = Writer.encode(Picture.data, Picture.width, Picture.height, { ...WebpOptions, quality: 78, method: 2 });
			return Body && { Body: new Uint8Array(Body), Width: Picture.width, Height: Picture.height };
		} catch (Caught) {
			console.error("[pictures]", Caught);
			return null;
		}
	}

	async Decode(Input) {
		if (Input[0] === 0xff && Input[1] === 0xd8) return (await Load(ReadJpeg, JpegModule)).decode(Input, true);
		if (Input[0] === 0x89 && Input[1] === 0x50) {
			await StartPng({ module_or_path: PngModule });
			return ReadPng(Input);
		}
		if (Input[0] === 0x52 && Input[8] === 0x57) return (await Load(ReadWebp, WebpReadModule)).decode(Input);
		return null;
	}
}

export default { fetch: () => new Response(null, { status: 404 }) };
