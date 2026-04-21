import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** SGD cents ↔ decimal helpers. Never use floats for math; parse/format only. */
export function centsToSgd(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}${dollars}.${rem.toString().padStart(2, "0")}`;
}

export function sgdStringToCents(input: string): number | null {
  const trimmed = input.trim().replace(/,/g, "").replace(/^\$/, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, frac = ""] = trimmed.split(".");
  const sign = whole!.startsWith("-") ? -1 : 1;
  const wholeAbs = whole!.replace(/^-/, "");
  const fracPadded = (frac + "00").slice(0, 2);
  return sign * (Number(wholeAbs) * 100 + Number(fracPadded));
}
