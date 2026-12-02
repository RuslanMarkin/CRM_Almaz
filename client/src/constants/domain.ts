export { COUNTERPARTY_STATUSES, COUNTERPARTY_STATUS_VALUES, type CounterpartyStatus } from "@shared/counterpartyStatus";
export { COUNTERPARTY_VAT_TYPES, COUNTERPARTY_VAT_VALUES, type CounterpartyVatType } from "@shared/counterpartyVat";

export type CounterpartyRole = "seller" | "buyer" | "carrier";
export type CounterpartyOrgType = "legal" | "individual" | "sole_trader";
export type ContractStatus = "draft" | "active" | "suspended" | "completed" | "terminated";
export type ContractType = "framework" | "one_time" | "service";
export type ContractKind = "purchase" | "sale" | "carriage";
export type SpecStatus = "draft" | "active" | "completed" | "cancelled";
export type DealStatus = "planning" | "active" | "closing" | "completed" | "cancelled";
export type WaybillStatus = "draft" | "in_transit" | "delivered" | "cancelled";
export type PrintBasisKind = "sale" | "purchase" | "carriage";
export type WaybillPartyRole = "supplier" | "buyer" | "carrier" | "vehicleOwner" | "payer";
export type RecycleBinEntityType =
  | "counterparty"
  | "contract"
  | "deal"
  | "specification"
  | "waybill"
  | "attachment";

export const CONTRACT_STATUSES: Record<ContractStatus, { label: string; color: string }> = {
  draft: { label: "Черновик", color: "bg-slate-100 text-slate-600" },
  active: { label: "Активен", color: "bg-emerald-100 text-emerald-700" },
  suspended: { label: "Приостановлен", color: "bg-amber-100 text-amber-700" },
  completed: { label: "Завершён", color: "bg-blue-100 text-blue-700" },
  terminated: { label: "Расторгнут", color: "bg-red-100 text-red-700" },
};

export const SPEC_STATUSES: Record<SpecStatus, { label: string; color: string }> = {
  draft: { label: "Черновик", color: "bg-slate-100 text-slate-600" },
  active: { label: "Активна", color: "bg-emerald-100 text-emerald-700" },
  completed: { label: "Выполнена", color: "bg-blue-100 text-blue-700" },
  cancelled: { label: "Отменена", color: "bg-red-100 text-red-700" },
};

export const WAYBILL_STATUSES: Record<WaybillStatus, { label: string; color: string }> = {
  draft: { label: "Черновик", color: "bg-slate-100 text-slate-600" },
  in_transit: { label: "В пути", color: "bg-amber-100 text-amber-700" },
  delivered: { label: "Доставлено", color: "bg-emerald-100 text-emerald-700" },
  cancelled: { label: "Отменена", color: "bg-red-100 text-red-700" },
};

export const DEAL_STATUS_LABELS: Record<DealStatus, string> = {
  planning: "Подготовка",
  active: "В работе",
  closing: "Закрытие",
  completed: "Завершена",
  cancelled: "Отменена",
};

export const DEAL_STAGE_STATE_LABELS = {
  complete: "Готово",
  attention: "Внимание",
  waiting: "Ожидается",
} as const;

export const COUNTERPARTY_TYPES: Record<CounterpartyOrgType, string> = {
  legal: "ООО / АО / ПАО",
  individual: "Физическое лицо",
  sole_trader: "ИП",
};

export const COUNTERPARTY_ROLE_LABELS: Record<CounterpartyRole, string> = {
  seller: "Продавец",
  buyer: "Покупатель",
  carrier: "Перевозчик",
};

export const CONTRACT_TYPES: Record<ContractType, string> = {
  framework: "Рамочный",
  one_time: "Разовый",
  service: "Услуги",
};

export const CONTRACT_KIND_LABELS: Record<ContractKind, string> = {
  purchase: "Покупка",
  sale: "Продажа",
  carriage: "Перевозка",
};

export const REQUIRED_ROLE_BY_CONTRACT_KIND: Record<ContractKind, CounterpartyRole> = {
  purchase: "seller",
  sale: "buyer",
  carriage: "carrier",
};

export const WAYBILL_PARTY_LABELS: Record<WaybillPartyRole, string> = {
  supplier: "Поставщик / грузоотправитель",
  buyer: "Грузополучатель",
  carrier: "Перевозчик / составитель ТТН",
  vehicleOwner: "Владелец автотранспорта",
  payer: "Заказчик / плательщик",
};

export const PRINT_BASIS_LABELS: Record<PrintBasisKind, string> = {
  sale: "Продажный договор и спецификация (с экспортером) — по умолчанию",
  purchase: "Закупочный договор и спецификация (с СХТП)",
  carriage: "Договор перевозки (с перевозчиком)",
};

export const RECYCLE_BIN_ENTITY_LABELS: Record<RecycleBinEntityType, string> = {
  counterparty: "Контрагент",
  contract: "Договор",
  deal: "Сделка",
  specification: "Спецификация",
  waybill: "ТТН",
  attachment: "Файл",
};

export const PARTY_LOOKUP_SOURCE_LABELS = {
  dadata: "DaData API",
  egrul: "ЕГРЮЛ ФНС",
  catalog: "Справочник ИНН",
} as const;

export const BANK_LOOKUP_SOURCE_LABELS = {
  dadata: "DaData API",
  catalog: "Справочник БИК",
} as const;

export const PARTY_LOOKUP_STATUS_LABELS: Record<string, string> = {
  LIQUIDATING: "в стадии ликвидации",
  LIQUIDATED: "ликвидирована",
  BANKRUPT: "банкротство",
  REORGANIZING: "реорганизация",
};
