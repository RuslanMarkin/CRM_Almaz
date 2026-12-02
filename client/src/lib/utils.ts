import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { DEFAULT_CURRENCY } from "@/constants/defaults";

export {
  CONTRACT_STATUSES,
  SPEC_STATUSES,
  WAYBILL_STATUSES,
  COUNTERPARTY_TYPES,
  CONTRACT_TYPES,
} from "@/constants/domain";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  return new Date(date).toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function formatCurrency(amount: string | number | null | undefined, currency = DEFAULT_CURRENCY): string {
  if (!amount) return "—";
  const num = typeof amount === "string" ? parseFloat(amount) : amount;
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format(num);
}

export function formatWeight(weight: string | number | null | undefined): string {
  if (!weight) return "—";
  const num = typeof weight === "string" ? parseFloat(weight) : weight;
  return `${num.toLocaleString("ru-RU", { minimumFractionDigits: 3 })} т`;
}

export function formatVolume(volume: string | number | null | undefined): string {
  if (!volume) return "0";
  const num = typeof volume === "string" ? parseFloat(volume) : volume;
  return num.toLocaleString("ru-RU", { minimumFractionDigits: 0, maximumFractionDigits: 3 });
}
