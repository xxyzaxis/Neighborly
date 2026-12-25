import { mkdir, writeFile } from "node:fs/promises";

import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";

import { LogoMark } from "@/ui/logo";

const Mark = renderToStaticMarkup(<LogoMark />).replace(/^<svg[^>]*>/, "").replace("</svg>", "");
const Colored = Mark.replace('class="fill-brand"', 'fill="#1f6b52"').replace('class="stroke-on-brand"', 'stroke="#ffffff"');
const Glyph = Colored.replace(/<rect[^>]*>(<\/rect>)?/, "");
const Wrap = (Content: string, Size = 32) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Size} ${Size}">${Content}</svg>`;
const Full = (Scale: number) => Wrap(`<rect width="32" height="32" fill="#1f6b52"/><g transform="translate(16 16) scale(${Scale}) translate(-16 -16.5)">${Glyph}</g>`);
const Render = (Svg: string, Size: number, File: string) => sharp(Buffer.from(Svg), { density: (72 * Size) / 32 }).resize(Size, Size).png({ compressionLevel: 9 }).toFile(File);

await mkdir("public/icons", { recursive: true });
await Render(Wrap(Colored), 192, "public/icons/icon-192.png");
await Render(Wrap(Colored), 512, "public/icons/icon-512.png");
await Render(Full(0.82), 192, "public/icons/maskable-192.png");
await Render(Full(0.82), 512, "public/icons/maskable-512.png");
await Render(Full(1), 180, "src/app/apple-icon.png");
await Render(Wrap(`<g transform="translate(16 16) scale(1.35) translate(-16 -16.5)">${Glyph}</g>`), 96, "public/icons/badge-96.png");
await writeFile("src/app/icon.svg", Wrap(Colored));
