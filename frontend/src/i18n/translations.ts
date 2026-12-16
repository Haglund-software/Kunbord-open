import { en } from "./english";
import { no } from "./norsk.ts";

export type { ITranslations, Locale } from "./ITranslations";
export { VALID_LOCALES } from "./ITranslations";

export const translations = { en, no } as const;
