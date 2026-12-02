import {
  DEFAULT_CARGO_GRADE,
  DEFAULT_CARRIER_TARIFF,
  DEFAULT_CURRENCY,
  DEFAULT_PREFILL_CARGO_NAME,
  type ContractKind,
  type DealStatus,
} from "./const";

export type DealContractKind = ContractKind;

export interface CreatedSpecificationPayload {
  id: number;
  number: string;
  contractId: number;
  contractNumber?: string;
  contractKind?: DealContractKind | null;
  counterpartyId: number;
  cargoName?: string | null;
  volumeTotal?: string | null;
  pricePerUnit?: string | null;
  loadingAddress?: string | null;
  unloadingAddress?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  notes?: string | null;
}

export interface DealDeskSourceSpecification {
  id: number;
  number: string;
  contractId: number;
  contractNumber?: string;
  contractKind: DealContractKind | null;
  counterpartyId: number;
}

export interface DealDeskInitialData {
  number: string;
  sellerId: string;
  buyerId: string;
  carrierId: string;
  carrierIds?: string[];
  cargoName: string;
  cargoGrade: string;
  plannedVolume: string;
  purchasePrice: string;
  salePrice: string;
  carrierTariff?: string;
  currency: string;
  startDate: string;
  endDate: string;
  status: DealStatus;
  notes: string;
  specificationIds?: number[];
  loadingAddress?: string;
  unloadingAddress?: string;
  sourceSpecification?: DealDeskSourceSpecification | null;
}

function inferKindFromRole(businessRole?: string | null): DealContractKind | null {
  if (businessRole === "seller") return "purchase";
  if (businessRole === "buyer") return "sale";
  if (businessRole === "carrier") return "carriage";
  return null;
}

/**
 * Builds DealDeskModal initial state from a newly created contract specification.
 */
export function buildDealDeskInitialFromSpecification(
  spec: CreatedSpecificationPayload,
  ctx?: {
    contractNumber?: string;
    contractKind?: DealContractKind | null;
    counterparty?: {
      businessRole?: string | null;
      loadingAddress?: string | null;
      actualAddress?: string | null;
    } | null;
    today?: string;
  },
): DealDeskInitialData {
  const resolvedKind =
    spec.contractKind ??
    ctx?.contractKind ??
    inferKindFromRole(ctx?.counterparty?.businessRole);

  const partyIdStr = String(spec.counterpartyId);
  const priceStr = spec.pricePerUnit?.trim() ? String(spec.pricePerUnit.trim()) : "";
  const today = ctx?.today ?? new Date().toISOString().split("T")[0];

  const sellerId = resolvedKind === "purchase" ? partyIdStr : "";
  const buyerId = resolvedKind === "sale" ? partyIdStr : "";
  const carrierId = resolvedKind === "carriage" ? partyIdStr : "";
  const carrierIds = resolvedKind === "carriage" ? [partyIdStr] : [];

  const loadingAddress =
    spec.loadingAddress?.trim() ||
    (resolvedKind === "purchase"
      ? ctx?.counterparty?.loadingAddress || ctx?.counterparty?.actualAddress || ""
      : "");

  const unloadingAddress =
    spec.unloadingAddress?.trim() ||
    (resolvedKind === "sale"
      ? ctx?.counterparty?.actualAddress || ctx?.counterparty?.loadingAddress || ""
      : "");

  return {
    number: "",
    sellerId,
    buyerId,
    carrierId,
    carrierIds,
    cargoName: spec.cargoName?.trim() || DEFAULT_PREFILL_CARGO_NAME,
    cargoGrade: DEFAULT_CARGO_GRADE,
    plannedVolume: spec.volumeTotal?.trim() ?? "",
    purchasePrice: resolvedKind === "purchase" ? priceStr : "",
    salePrice: resolvedKind === "sale" ? priceStr : "",
    carrierTariff: resolvedKind === "carriage" && priceStr ? priceStr : DEFAULT_CARRIER_TARIFF,
    currency: DEFAULT_CURRENCY,
    startDate: spec.startDate || today,
    endDate: spec.endDate || "",
    status: "active",
    notes: spec.notes?.trim() ?? "",
    specificationIds: [spec.id],
    loadingAddress,
    unloadingAddress,
    sourceSpecification: {
      id: spec.id,
      number: spec.number,
      contractId: spec.contractId,
      contractNumber: spec.contractNumber ?? ctx?.contractNumber,
      contractKind: resolvedKind,
      counterpartyId: spec.counterpartyId,
    },
  };
}
