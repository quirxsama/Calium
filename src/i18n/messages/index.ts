import { en } from "./en";
import { tr, type Messages } from "./tr";
import type { Locale } from "../config";

export const messages: Record<Locale, Messages> = { tr, en };

export { tr, en };
export type { Messages };
