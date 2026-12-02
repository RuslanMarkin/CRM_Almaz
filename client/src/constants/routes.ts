export const ROUTES = {
  HOME: "/",
  DASHBOARD: "/dashboard",
  DEALS: "/deals",
  COUNTERPARTIES: "/counterparties",
  CONTRACTORS: "/contractors",
  COUNTERPARTY_DETAIL_PARAM: "/counterparties/:id",
  CONTRACTOR_DETAIL_PARAM: "/contractors/:id",
  counterpartyDetail: (id: number | string) => `/counterparties/${id}`,
  CONTRACTS: "/contracts",
  SPECIFICATIONS: "/specifications",
  TTN: "/ttn",
  WAYBILLS: "/waybills",
  RECYCLE_BIN: "/recycle-bin",
  NOT_FOUND: "/404",
  LEGACY_COUNTERPARTIES: "/legacy-counterparties",
  LEGACY_COUNTERPARTY_DETAIL: "/legacy-counterparties/:id",
  LEGACY_CONTRACTS: "/legacy-contracts",
  LEGACY_SPECIFICATIONS: "/legacy-specifications",
  LEGACY_DASHBOARD: "/legacy-dashboard",
  LEGACY_WAYBILLS: "/legacy-waybills",
} as const;

export const STORAGE_KEYS = {
  THEME: "theme",
} as const;
