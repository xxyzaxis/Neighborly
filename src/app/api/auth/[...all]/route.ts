import { toNextJsHandler } from "better-auth/next-js";

import { Auth } from "@/server/auth";

export const { GET, POST } = toNextJsHandler(Auth);
