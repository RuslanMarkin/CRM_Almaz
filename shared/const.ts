export const COOKIE_NAME = "app_session_id";
export const ONE_YEAR_MS = 1000 * 60 * 60 * 24 * 365;
export const AXIOS_TIMEOUT_MS = 30_000;
export const UNAUTHED_ERR_MSG = 'Please login (10001)';
export const NOT_ADMIN_ERR_MSG = 'You do not have required permission (10002)';

// ─── Attachment & Upload Limits ──────────────────────────────────────────────
export const MAX_ATTACHMENT_SIZE_BYTES = 15 * 1024 * 1024;
export const MAX_ATTACHMENT_FILENAME_LENGTH = 512;
export const MAX_ATTACHMENT_CONTENT_TYPE_LENGTH = 128;

// ─── Search & Pagination Defaults ────────────────────────────────────────────
export const DEFAULT_COUNTERPARTY_MATCH_LIMIT = 50;
export const DEFAULT_STRING_MATCH_LIMIT = 30;

// ─── Domain Enums & Status Values ────────────────────────────────────────────
export const COUNTERPARTY_TYPE_VALUES = ["legal", "individual", "sole_trader"] as const;
export type CounterpartyType = (typeof COUNTERPARTY_TYPE_VALUES)[number];

export const COUNTERPARTY_ROLE_VALUES = ["seller", "buyer", "carrier"] as const;
export type CounterpartyBusinessRole = (typeof COUNTERPARTY_ROLE_VALUES)[number];

export const COUNTERPARTY_ROLE_LABELS: Record<CounterpartyBusinessRole, string> = {
  seller: "продавец",
  buyer: "покупатель",
  carrier: "перевозчик",
};

export const CONTRACT_KIND_VALUES = ["purchase", "sale", "carriage"] as const;
export type ContractKind = (typeof CONTRACT_KIND_VALUES)[number];

export const CONTRACT_KIND_LABELS: Record<ContractKind, string> = {
  purchase: "Покупка",
  sale: "Продажа",
  carriage: "Перевозка",
};

export const CONTRACT_TYPE_VALUES = ["framework", "one_time", "service"] as const;
export type ContractType = (typeof CONTRACT_TYPE_VALUES)[number];

export const CONTRACT_TYPE_LABELS: Record<ContractType, string> = {
  framework: "Рамочный",
  one_time: "Разовый",
  service: "Услуги",
};

export const CONTRACT_STATUS_VALUES = [
  "draft",
  "active",
  "suspended",
  "completed",
  "terminated",
] as const;
export type ContractStatus = (typeof CONTRACT_STATUS_VALUES)[number];

export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  draft: "Черновик",
  active: "Активный",
  suspended: "Приостановлен",
  completed: "Завершён",
  terminated: "Расторгнут",
};

export const SPECIFICATION_STATUS_VALUES = [
  "draft",
  "active",
  "completed",
  "cancelled",
] as const;
export type SpecificationStatus = (typeof SPECIFICATION_STATUS_VALUES)[number];

export const DEAL_STATUS_VALUES = [
  "planning",
  "active",
  "closing",
  "completed",
  "cancelled",
] as const;
export type DealStatus = (typeof DEAL_STATUS_VALUES)[number];

export const WAYBILL_STATUS_VALUES = [
  "draft",
  "in_transit",
  "delivered",
  "cancelled",
] as const;
export type WaybillStatus = (typeof WAYBILL_STATUS_VALUES)[number];

export const PRINT_BASIS_KIND_VALUES = ["sale", "purchase", "carriage"] as const;
export type PrintBasisKind = (typeof PRINT_BASIS_KIND_VALUES)[number];

export const ATTACHMENT_ENTITY_TYPE_VALUES = [
  "contract",
  "specification",
  "counterparty",
  "organization",
] as const;
export type AttachmentEntityType = (typeof ATTACHMENT_ENTITY_TYPE_VALUES)[number];

export const ATTACHMENT_DOCUMENT_KIND_VALUES = [
  "contract_scan",
  "specification_scan",
  "statutory_document",
  "other",
] as const;
export type AttachmentDocumentKind = (typeof ATTACHMENT_DOCUMENT_KIND_VALUES)[number];

export const RECOVERABLE_ENTITY_VALUES = [
  "counterparty",
  "contract",
  "deal",
  "specification",
  "waybill",
  "attachment",
] as const;
export type RecoverableEntityType = (typeof RECOVERABLE_ENTITY_VALUES)[number];

// ─── VAT & Domain Defaults ───────────────────────────────────────────────────
export const SPECIFICATION_VAT_RATE_VALUES = ["0", "10", "20", "without_vat"] as const;
export const DEFAULT_SPECIFICATION_VAT_RATE = "10";
export const DEFAULT_CURRENCY = "RUB";
export const DEFAULT_WEIGHT_UNIT = "т";
export const DEFAULT_PACKAGE_TYPE = "н/у";
export const DEFAULT_CARGO_NAME = "Зерно";
export const DEFAULT_PREFILL_CARGO_NAME = "Пшеница продовольственная 3 класс";
export const DEFAULT_CARGO_GRADE = "ГОСТ 9353-2016";
export const DEFAULT_CARRIER_TARIFF = "1500";
export const DEAL_NUMBER_PREFIX = "СД-";
export const DEFAULT_LOCALE = "ru-RU";
