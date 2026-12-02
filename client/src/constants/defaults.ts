export const DEFAULT_CURRENCY = "RUB";
export const DEFAULT_WEIGHT_UNIT = "т";
export const DEFAULT_VAT_RATE = "10";
export const DEFAULT_PACKAGE_TYPE = "н/у";
export const DEFAULT_AUTHORITY_BASIS = "Устав";
export const DEFAULT_ORGANIZATION_NAME = "Алмаз Агро";

export const DEFAULT_CARGO_NAME = "Пшеница продовольственная 3 класс";
export const DEFAULT_CARGO_GRADE = "ГОСТ 9353-2016";

export const DEFAULT_DEAL_PLANNED_VOLUME = "200";
export const DEFAULT_DEAL_PURCHASE_PRICE = "14000";
export const DEFAULT_DEAL_SALE_PRICE = "17000";
export const DEFAULT_DEAL_CARRIER_TARIFF = "1500";
export const DEFAULT_SPEC_NEXT_NUMBER = "1";

export const WEIGHT_TOLERANCE_TONS = 0.001;

export const VAT_RATE_PRESETS = [
  { label: "Без НДС (0%)", value: "0" },
  { label: "5%", value: "5" },
  { label: "10%", value: "10" },
  { label: "20%", value: "20" },
  { label: "22%", value: "22" },
] as const;

export const COMMON_SPEC_CROPS = [
  "Пшеница продовольственная 3 класс",
  "Пшеница 4 класс",
  "Ячмень яровой",
  "Кукуруза",
  "Подсолнечник",
  "Соя",
  "Рапс",
  "Горох",
] as const;

export const COMMON_DEAL_CROPS = [
  "Пшеница продовольственная 3 класс",
  "Пшеница продовольственная 4 класс",
  "Пшеница фуражная",
  "Ячмень пивоваренный",
  "Ячмень фуражный",
  "Кукуруза фуражная",
  "Горох продовольственный",
  "Подсолнечник масличный",
  "Соя товарная",
  "Рапс яровой",
] as const;

export const ATTACHMENT_UPLOAD_CONFIG = {
  MAX_FILE_SIZE_MB: 15,
  MAX_FILE_SIZE_BYTES: 15 * 1024 * 1024,
  ACCEPTED_EXTENSIONS: ".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx",
  DEFAULT_CONTENT_TYPE: "application/octet-stream",
} as const;

export const COMBOBOX_LIMITS = {
  COUNTERPARTY_MAX_RESULTS: 50,
  EXACT_CHECK_LIMIT: 5,
  CROP_MAX_RESULTS: 30,
} as const;

export const UI_FALLBACKS = {
  EMPTY_VALUE: "—",
  NO_CARGO: "Груз не указан",
  NO_ROLE: "Роль не назначена",
  NO_KIND: "Тип не назначен",
  NO_PARTY: "Не указан",
  DEFAULT_ADMIN_NAME: "Администратор",
  CROP_PLACEHOLDER: "Например, Пшеница 3 класс",
} as const;

export function getTodayIsoDate(): string {
  return new Date().toISOString().split("T")[0];
}

export function toIsoDateInput(value?: Date | string | null, fallback = ""): string {
  if (!value) return fallback;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return date.toISOString().split("T")[0];
}
