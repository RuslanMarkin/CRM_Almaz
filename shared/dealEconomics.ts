export interface DealLike {
  id: number;
  number: string;
  saleSpecificationId?: number | null;
  sellerId?: number | null;
  sellerIds?: string | null;
  buyerId: number;
  carrierId?: number | null;
  carrierIds?: string | null;
  plannedVolume?: string | number | null;
  purchasePrice?: string | number | null;
  salePrice?: string | number | null;
  notes?: string | null;
}

export interface SpecLike {
  id: number;
  number: string;
  contractId: number;
  counterpartyId: number;
  dealId?: number | null;
  cargoName?: string | null;
  pricePerUnit?: string | number | null;
  vatRate?: string | number | null;
  volumeTotal?: string | number | null;
  volumeShipped?: string | number | null;
  loadingAddress?: string | null;
  unloadingAddress?: string | null;
}

export interface ContractLike {
  id: number;
  number: string;
  counterpartyId: number;
  contractKind?: "purchase" | "sale" | "carriage" | string | null;
}

export interface CounterpartyLike {
  id: number;
  name: string;
  shortName?: string | null;
}

export interface WaybillEconomicsLike {
  id: number;
  number: string;
  specificationId?: number | null;
  contractId?: number | null;
  purchaseSpecificationId?: number | null;
  purchaseContractId?: number | null;
  supplierId?: number | null;
  supplierName?: string | null;
  buyerId?: number | null;
  buyerName?: string | null;
  carrierId?: number | null;
  carrierName?: string | null;
  carrierTariff?: string | number | null;
  quantity?: string | number | null;
  netWeight?: string | number | null;
  dispatchedWeight?: string | number | null;
  receivedWeight?: string | number | null;
  status: string;
}

export interface WaybillEconomicsBreakdown {
  waybillId: number;
  waybillNumber: string;
  status: string;
  tonnage: number;
  salePricePerTon: number;
  purchasePricePerTon: number;
  carrierTariffPerTon: number;
  hasCarrierTariff: boolean;
  hasPurchaseSpec: boolean;
  marginPerTon: number;
  revenue: number;
  purchaseCost: number;
  carrierCost: number;
  profit: number;
  sellerId: number | null;
  sellerName: string | null;
  purchaseSpecificationId: number | null;
  purchaseSpecificationNumber: string | null;
  purchaseContractId: number | null;
  purchaseContractNumber: string | null;
  carrierId: number | null;
  carrierName: string | null;
}

export interface StitchedSellerSummary {
  key: string;
  sellerId: number | null;
  sellerName: string;
  purchaseContractId: number | null;
  purchaseContractNumber: string | null;
  purchaseSpecificationId: number | null;
  purchaseSpecificationNumber: string | null;
  purchasePricePerTon: number;
  waybillCount: number;
  totalTons: number;
  totalAmount: number;
}

export interface StitchedCarrierSummary {
  key: string;
  carrierId: number | null;
  carrierName: string;
  waybillCount: number;
  totalTons: number;
  avgTariffPerTon: number;
  tariffs: number[];
  totalCost: number;
}

export interface DealEconomicsResult {
  salePricePerTon: number;
  plannedVolumeTons: number;
  plannedFullRevenue: number;
  shippedOrAssignedTons: number;
  deliveredTons: number;
  remainingVolumeTons: number;
  avgPurchasePricePerTon: number;
  avgCarrierTariffPerTon: number;
  marginPerTon: number;
  totalRevenue: number;
  totalPurchaseCost: number;
  totalCarrierCost: number;
  actualProfit: number;
  projectedFullProfit: number;
  isAwaitingWaybills: boolean;
  waybillBreakdowns: WaybillEconomicsBreakdown[];
  sellers: StitchedSellerSummary[];
  carriers: StitchedCarrierSummary[];
}

function toNum(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function extractLegacyTariffFromNotes(notes?: string | null): number {
  if (!notes) return 0;
  const match = notes.match(/Тариф перевозки:\s*(\d+(?:\.\d+)?)/i);
  return match ? toNum(match[1]) : 0;
}

export function getWaybillEffectiveTonnage(waybill: Pick<WaybillEconomicsLike, "status" | "receivedWeight" | "dispatchedWeight" | "netWeight" | "quantity">): number {
  if (waybill.status === "delivered") {
    return (
      toNum(waybill.receivedWeight) ||
      toNum(waybill.dispatchedWeight) ||
      toNum(waybill.netWeight) ||
      toNum(waybill.quantity)
    );
  }
  return (
    toNum(waybill.netWeight) ||
    toNum(waybill.quantity) ||
    toNum(waybill.dispatchedWeight) ||
    toNum(waybill.receivedWeight)
  );
}

export function computeDealEconomics(params: {
  deal: DealLike;
  saleSpec?: SpecLike | null;
  waybills: WaybillEconomicsLike[];
  specificationsById: Map<number, SpecLike>;
  contractsById: Map<number, ContractLike>;
  counterpartiesById: Map<number, CounterpartyLike>;
}): DealEconomicsResult {
  const { deal, saleSpec, waybills, specificationsById, contractsById, counterpartiesById } = params;

  const salePricePerTon = toNum(saleSpec?.pricePerUnit) || toNum(deal.salePrice);
  const plannedVolumeTons = toNum(saleSpec?.volumeTotal) || toNum(deal.plannedVolume);
  const plannedFullRevenue = plannedVolumeTons * salePricePerTon;
  const legacyTariff = extractLegacyTariffFromNotes(deal.notes);

  const activeWaybills = waybills.filter((w) => w.status !== "cancelled");

  const sellerMap = new Map<string, StitchedSellerSummary>();
  const carrierMap = new Map<string, StitchedCarrierSummary & { weightedTariffSum: number; simpleTariffSum: number }>();

  let shippedOrAssignedTons = 0;
  let deliveredTons = 0;
  let totalRevenue = 0;
  let totalPurchaseCost = 0;
  let totalCarrierCost = 0;

  const waybillBreakdowns: WaybillEconomicsBreakdown[] = activeWaybills.map((w) => {
    const tonnage = getWaybillEffectiveTonnage(w);
    const purchaseSpec = w.purchaseSpecificationId ? specificationsById.get(w.purchaseSpecificationId) ?? null : null;
    const purchaseContract =
      (w.purchaseContractId ? contractsById.get(w.purchaseContractId) ?? null : null) ??
      (purchaseSpec ? contractsById.get(purchaseSpec.contractId) ?? null : null);

    const resolvedSellerId = w.supplierId ?? purchaseSpec?.counterpartyId ?? null;
    const sellerParty = resolvedSellerId ? counterpartiesById.get(resolvedSellerId) : undefined;
    const sellerName =
      sellerParty?.shortName ||
      sellerParty?.name ||
      w.supplierName ||
      null;

    const resolvedCarrierId = w.carrierId ?? null;
    const carrierParty = resolvedCarrierId ? counterpartiesById.get(resolvedCarrierId) : undefined;
    const carrierName =
      carrierParty?.shortName ||
      carrierParty?.name ||
      w.carrierName ||
      null;

    const purchasePricePerTon = toNum(purchaseSpec?.pricePerUnit) || toNum(deal.purchasePrice);
    const hasExplicitTariff = w.carrierTariff !== null && w.carrierTariff !== undefined && String(w.carrierTariff).trim() !== "";
    const carrierTariffPerTon = hasExplicitTariff ? toNum(w.carrierTariff) : legacyTariff;

    const marginPerTon = salePricePerTon - purchasePricePerTon - carrierTariffPerTon;
    const revenue = tonnage * salePricePerTon;
    const purchaseCost = tonnage * purchasePricePerTon;
    const carrierCost = tonnage * carrierTariffPerTon;
    const profit = tonnage * marginPerTon;

    shippedOrAssignedTons += tonnage;
    if (w.status === "delivered") {
      deliveredTons += tonnage;
    }
    totalRevenue += revenue;
    totalPurchaseCost += purchaseCost;
    totalCarrierCost += carrierCost;

    if (sellerName || purchaseSpec) {
      const sKey = `${resolvedSellerId ?? sellerName ?? "unknown"}:${purchaseSpec?.id ?? "none"}`;
      const existingSeller = sellerMap.get(sKey);
      if (existingSeller) {
        existingSeller.waybillCount += 1;
        existingSeller.totalTons += tonnage;
        existingSeller.totalAmount += purchaseCost;
      } else {
        sellerMap.set(sKey, {
          key: sKey,
          sellerId: resolvedSellerId,
          sellerName: sellerName ?? "СХТП не указан",
          purchaseContractId: purchaseContract?.id ?? null,
          purchaseContractNumber: purchaseContract?.number ?? null,
          purchaseSpecificationId: purchaseSpec?.id ?? null,
          purchaseSpecificationNumber: purchaseSpec?.number ?? null,
          purchasePricePerTon,
          waybillCount: 1,
          totalTons: tonnage,
          totalAmount: purchaseCost,
        });
      }
    }

    if (carrierName) {
      const cKey = resolvedCarrierId ? `id:${resolvedCarrierId}` : `name:${carrierName}`;
      const existingCarrier = carrierMap.get(cKey);
      if (existingCarrier) {
        existingCarrier.waybillCount += 1;
        existingCarrier.totalTons += tonnage;
        existingCarrier.totalCost += carrierCost;
        existingCarrier.weightedTariffSum += tonnage * carrierTariffPerTon;
        existingCarrier.simpleTariffSum += carrierTariffPerTon;
        if (carrierTariffPerTon > 0 && !existingCarrier.tariffs.includes(carrierTariffPerTon)) {
          existingCarrier.tariffs.push(carrierTariffPerTon);
        }
      } else {
        carrierMap.set(cKey, {
          key: cKey,
          carrierId: resolvedCarrierId,
          carrierName,
          waybillCount: 1,
          totalTons: tonnage,
          avgTariffPerTon: carrierTariffPerTon,
          tariffs: carrierTariffPerTon > 0 ? [carrierTariffPerTon] : [],
          totalCost: carrierCost,
          weightedTariffSum: tonnage * carrierTariffPerTon,
          simpleTariffSum: carrierTariffPerTon,
        });
      }
    }

    return {
      waybillId: w.id,
      waybillNumber: w.number,
      status: w.status,
      tonnage,
      salePricePerTon,
      purchasePricePerTon,
      carrierTariffPerTon,
      hasCarrierTariff: hasExplicitTariff,
      hasPurchaseSpec: Boolean(purchaseSpec),
      marginPerTon,
      revenue,
      purchaseCost,
      carrierCost,
      profit,
      sellerId: resolvedSellerId,
      sellerName,
      purchaseSpecificationId: purchaseSpec?.id ?? null,
      purchaseSpecificationNumber: purchaseSpec?.number ?? null,
      purchaseContractId: purchaseContract?.id ?? null,
      purchaseContractNumber: purchaseContract?.number ?? null,
      carrierId: resolvedCarrierId,
      carrierName,
    };
  });

  const carriers: StitchedCarrierSummary[] = Array.from(carrierMap.values()).map((c) => ({
    key: c.key,
    carrierId: c.carrierId,
    carrierName: c.carrierName,
    waybillCount: c.waybillCount,
    totalTons: c.totalTons,
    avgTariffPerTon: c.totalTons > 0 ? c.weightedTariffSum / c.totalTons : c.waybillCount > 0 ? c.simpleTariffSum / c.waybillCount : 0,
    tariffs: c.tariffs,
    totalCost: c.totalCost,
  }));

  let avgPurchasePricePerTon = 0;
  let avgCarrierTariffPerTon = 0;

  if (shippedOrAssignedTons > 0) {
    avgPurchasePricePerTon = totalPurchaseCost / shippedOrAssignedTons;
    avgCarrierTariffPerTon = totalCarrierCost / shippedOrAssignedTons;
  } else if (waybillBreakdowns.length > 0) {
    avgPurchasePricePerTon =
      waybillBreakdowns.reduce((sum, item) => sum + item.purchasePricePerTon, 0) / waybillBreakdowns.length;
    avgCarrierTariffPerTon =
      waybillBreakdowns.reduce((sum, item) => sum + item.carrierTariffPerTon, 0) / waybillBreakdowns.length;
  } else {
    avgPurchasePricePerTon = toNum(deal.purchasePrice);
    avgCarrierTariffPerTon = legacyTariff;
  }

  const isAwaitingWaybills = waybillBreakdowns.length === 0 && avgPurchasePricePerTon === 0;
  const marginPerTon = isAwaitingWaybills ? 0 : salePricePerTon - avgPurchasePricePerTon - avgCarrierTariffPerTon;
  const actualProfit = totalRevenue - totalPurchaseCost - totalCarrierCost;
  const projectedFullProfit = isAwaitingWaybills ? 0 : marginPerTon * plannedVolumeTons;
  const remainingVolumeTons = Math.max(0, plannedVolumeTons - shippedOrAssignedTons);

  return {
    salePricePerTon,
    plannedVolumeTons,
    plannedFullRevenue,
    shippedOrAssignedTons,
    deliveredTons,
    remainingVolumeTons,
    avgPurchasePricePerTon,
    avgCarrierTariffPerTon,
    marginPerTon,
    totalRevenue,
    totalPurchaseCost,
    totalCarrierCost,
    actualProfit,
    projectedFullProfit,
    isAwaitingWaybills,
    waybillBreakdowns,
    sellers: Array.from(sellerMap.values()),
    carriers,
  };
}
