import { cpSync } from "node:fs";
import { join } from "node:path";

const Root = import.meta.dirname;
for (const Name of ["index.html", "style.css", "fonts"]) cpSync(join(Root, Name), join(Root, "dist", Name), { recursive: true });
