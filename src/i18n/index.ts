import "server-only";

import { BuildT, type Language, type Translate } from "./core";
import { Slovak } from "./sk";

export type { Language, Params, Translate } from "./core";

export function MakeT(Language: Language, Dictionary: Record<string, string> = Language === "sk" ? Slovak : {}): Translate {
	return BuildT(Language, Dictionary);
}
