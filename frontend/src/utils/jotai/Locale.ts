import { atom } from "jotai";
import type { Locale } from "@/i18n/translations";

export const LocaleAtom = atom<Locale>("en");
