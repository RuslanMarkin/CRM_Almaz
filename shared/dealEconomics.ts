import { DEFAULT_CARGO_NAME, type ContractKind } from "./const";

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
  contractKind?: ContractKind | string | null;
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
  cargoName?: string | null;
  status: string;
}

export interface WaybillEconomicsBreakdown {
  waybillId: number;
  waybillNumber: string;
  status: string;
  tonnage: number;
  saleSpecificationId: number | null;
  saleSpecificationNumber: string | null;
  cargoName: string | null;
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

export interface SaleSpecSummary {
  specificationId: number;
  number: string;
  contractId: number;
  contractNumber: string | null;
  cargoName: string;
  pricePerUnit: number;
  plannedTons: number;
  shippedTons: number;
  deliveredTons: number;
  remainingTons: number;
  waybillCount: number;
  plannedRevenue: number;
  actualRevenue: number;
  actualProfit: number;
  avgMarginPerTon: number;
}

export interface PurchaseSpecSummary {
  specificationId: number;
  number: string;
  contractId: number;
  contractNumber: string | null;
  sellerId: number | null;
  sellerName: string;
  cargoName: string;
  pricePerUnit: number;
  plannedTons: number;
  shippedTons: number;
  deliveredTons: number;
  remainingTons: number;
  waybillCount: number;
  plannedCost: number;
  actualCost: number;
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
  saleSpecs: SaleSpecSummary[];
  purchaseSpecs: PurchaseSpecSummary[];
  crops: string[];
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
  saleSpecs?: SpecLike[];
  purchaseSpecs?: SpecLike[];
  waybills: WaybillEconomicsLike[];
  specificationsById: Map<number, SpecLike>;
  contractsById: Map<number, ContractLike>;
  counterpartiesById: Map<number, CounterpartyLike>;
}): DealEconomicsResult {
  const { deal, saleSpec, saleSpecs, purchaseSpecs, waybills, specificationsById, contractsById, counterpartiesById } = params;

  const effectiveSaleSpecsMap = new Map<number, SpecLike>();
  if (saleSpecs) {
    for (const s of saleSpecs) {
      if (s && !effectiveSaleSpecsMap.has(s.id)) {
        effectiveSaleSpecsMap.set(s.id, s);
      }
    }
  }
  if (saleSpec && !effectiveSaleSpecsMap.has(saleSpec.id)) {
    effectiveSaleSpecsMap.set(saleSpec.id, saleSpec);
  }
  const effectiveSaleSpecs = Array.from(effectiveSaleSpecsMap.values());

  const effectivePurchaseSpecsMap = new Map<number, SpecLike>();
  if (purchaseSpecs) {
    for (const p of purchaseSpecs) {
      if (p && !effectivePurchaseSpecsMap.has(p.id)) {
        effectivePurchaseSpecsMap.set(p.id, p);
      }
    }
  }
  const effectivePurchaseSpecs = Array.from(effectivePurchaseSpecsMap.values());

  const specsPlannedVolume = effectiveSaleSpecs.reduce((sum, s) => sum + toNum(s.volumeTotal), 0);
  const specsPlannedRevenue = effectiveSaleSpecs.reduce(
    (sum, s) => sum + toNum(s.volumeTotal) * toNum(s.pricePerUnit),
    0,
  );
  const nonZeroSpecPrices = effectiveSaleSpecs.map((s) => toNum(s.pricePerUnit)).filter((p) => p > 0);
  const avgNonZeroSpecPrice =
    nonZeroSpecPrices.length > 0
      ? nonZeroSpecPrices.reduce((sum, p) => sum + p, 0) / nonZeroSpecPrices.length
      : 0;

  const plannedVolumeTons = specsPlannedVolume > 0 ? specsPlannedVolume : toNum(deal.plannedVolume);
  const salePricePerTon =
    specsPlannedVolume > 0 && specsPlannedRevenue > 0
      ? specsPlannedRevenue / specsPlannedVolume
      : avgNonZeroSpecPrice > 0
        ? avgNonZeroSpecPrice
        : toNum(deal.salePrice);
  const plannedFullRevenue =
    specsPlannedRevenue > 0 ? specsPlannedRevenue : plannedVolumeTons * salePricePerTon;
  const legacyTariff = extractLegacyTariffFromNotes(deal.notes);

  const activeWaybills = waybills.filter((w) => w.status !== "cancelled");

  const sellerMap = new Map<string, StitchedSellerSummary>();
  const carrierMap = new Map<string, StitchedCarrierSummary & { weightedTariffSum: number; simpleTariffSum: number }>();
  const saleSpecSummaryMap = new Map<number, SaleSpecSummary & { simpleMarginSum: number }>();
  const purchaseSpecSummaryMap = new Map<number, PurchaseSpecSummary>();

  for (const s of effectiveSaleSpecs) {
    const contract = contractsById.get(s.contractId);
    const price = toNum(s.pricePerUnit);
    const plannedTons = toNum(s.volumeTotal);
    saleSpecSummaryMap.set(s.id, {
      specificationId: s.id,
      number: s.number,
      contractId: s.contractId,
      contractNumber: contract?.number ?? null,
      cargoName: s.cargoName?.trim() || DEFAULT_CARGO_NAME,
      pricePerUnit: price,
      plannedTons,
      shippedTons: 0,
      deliveredTons: 0,
      remainingTons: plannedTons,
      waybillCount: 0,
      plannedRevenue: plannedTons * price,
      actualRevenue: 0,
      actualProfit: 0,
      avgMarginPerTon: 0,
      simpleMarginSum: 0,
    });
  }

  for (const p of effectivePurchaseSpecs) {
    const contract = contractsById.get(p.contractId);
    const sellerId = p.counterpartyId ?? contract?.counterpartyId ?? null;
    const sellerParty = sellerId ? counterpartiesById.get(sellerId) : undefined;
    const sellerName = sellerParty?.shortName || sellerParty?.name || "СХТП не указан";
    const price = toNum(p.pricePerUnit);
    const plannedTons = toNum(p.volumeTotal);
    purchaseSpecSummaryMap.set(p.id, {
      specificationId: p.id,
      number: p.number,
      contractId: p.contractId,
      contractNumber: contract?.number ?? null,
      sellerId,
      sellerName,
      cargoName: p.cargoName?.trim() || DEFAULT_CARGO_NAME,
      pricePerUnit: price,
      plannedTons,
      shippedTons: 0,
      deliveredTons: 0,
      remainingTons: plannedTons,
      waybillCount: 0,
      plannedCost: plannedTons * price,
      actualCost: 0,
    });
  }

  let shippedOrAssignedTons = 0;
  let deliveredTons = 0;
  let totalRevenue = 0;
  let totalPurchaseCost = 0;
  let totalCarrierCost = 0;

  const waybillBreakdowns: WaybillEconomicsBreakdown[] = activeWaybills.map((w) => {
    const tonnage = getWaybillEffectiveTonnage(w);
    const wbSaleSpec =
      (w.specificationId ? specificationsById.get(w.specificationId) ?? null : null) ??
      saleSpec ??
      effectiveSaleSpecs[0] ??
      null;
    const wbSalePricePerTon = toNum(wbSaleSpec?.pricePerUnit) || salePricePerTon;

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

    const marginPerTon = wbSalePricePerTon - purchasePricePerTon - carrierTariffPerTon;
    const revenue = tonnage * wbSalePricePerTon;
    const purchaseCost = tonnage * purchasePricePerTon;
    const carrierCost = tonnage * carrierTariffPerTon;
    const profit = tonnage * marginPerTon;
    const wbCargoName =
      w.cargoName?.trim() ||
      purchaseSpec?.cargoName?.trim() ||
      wbSaleSpec?.cargoName?.trim() ||
      null;

    shippedOrAssignedTons += tonnage;
    if (w.status === "delivered") {
      deliveredTons += tonnage;
    }
    totalRevenue += revenue;
    totalPurchaseCost += purchaseCost;
    totalCarrierCost += carrierCost;

    if (wbSaleSpec) {
      let summary = saleSpecSummaryMap.get(wbSaleSpec.id);
      if (!summary) {
        const contract = contractsById.get(wbSaleSpec.id ? wbSaleSpec.contractId : 0);
        const price = toNum(wbSaleSpec.pricePerUnit);
        const plannedTons = toNum(wbSaleSpec.volumeTotal);
        summary = {
          specificationId: wbSaleSpec.id,
          number: wbSaleSpec.number,
          contractId: wbSaleSpec.contractId,
          contractNumber: contract?.number ?? null,
          cargoName: wbSaleSpec.cargoName?.trim() || DEFAULT_CARGO_NAME,
          pricePerUnit: price,
          plannedTons,
          shippedTons: 0,
          deliveredTons: 0,
          remainingTons: plannedTons,
          waybillCount: 0,
          plannedRevenue: plannedTons * price,
          actualRevenue: 0,
          actualProfit: 0,
          avgMarginPerTon: 0,
          simpleMarginSum: 0,
        };
        saleSpecSummaryMap.set(wbSaleSpec.id, summary);
      }
      summary.waybillCount += 1;
      summary.shippedTons += tonnage;
      if (w.status === "delivered") {
        summary.deliveredTons += tonnage;
      }
      summary.remainingTons = Math.max(0, summary.plannedTons - summary.shippedTons);
      summary.actualRevenue += revenue;
      summary.actualProfit += profit;
      summary.simpleMarginSum += marginPerTon;
    }

    if (purchaseSpec) {
      let pSummary = purchaseSpecSummaryMap.get(purchaseSpec.id);
      if (!pSummary) {
        const price = toNum(purchaseSpec.pricePerUnit);
        const plannedTons = toNum(purchaseSpec.volumeTotal);
        pSummary = {
          specificationId: purchaseSpec.id,
          number: purchaseSpec.number,
          contractId: purchaseSpec.contractId,
          contractNumber: purchaseContract?.number ?? null,
          sellerId: resolvedSellerId,
          sellerName: sellerName ?? "СХТП не указан",
          cargoName: purchaseSpec.cargoName?.trim() || wbCargoName || DEFAULT_CARGO_NAME,
          pricePerUnit: price,
          plannedTons,
          shippedTons: 0,
          deliveredTons: 0,
          remainingTons: plannedTons,
          waybillCount: 0,
          plannedCost: plannedTons * price,
          actualCost: 0,
        };
        purchaseSpecSummaryMap.set(purchaseSpec.id, pSummary);
      }
      pSummary.waybillCount += 1;
      pSummary.shippedTons += tonnage;
      if (w.status === "delivered") {
        pSummary.deliveredTons += tonnage;
      }
      pSummary.remainingTons = Math.max(0, pSummary.plannedTons - pSummary.shippedTons);
      pSummary.actualCost += purchaseCost;
    }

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
      saleSpecificationId: wbSaleSpec?.id ?? null,
      saleSpecificationNumber: wbSaleSpec?.number ?? null,
      cargoName: wbCargoName,
      salePricePerTon: wbSalePricePerTon,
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

  const saleSpecSummaries: SaleSpecSummary[] = Array.from(saleSpecSummaryMap.values()).map((s) => ({
    specificationId: s.specificationId,
    number: s.number,
    contractId: s.contractId,
    contractNumber: s.contractNumber,
    cargoName: s.cargoName,
    pricePerUnit: s.pricePerUnit,
    plannedTons: s.plannedTons,
    shippedTons: s.shippedTons,
    deliveredTons: s.deliveredTons,
    remainingTons: s.remainingTons,
    waybillCount: s.waybillCount,
    plannedRevenue: s.plannedRevenue,
    actualRevenue: s.actualRevenue,
    actualProfit: s.actualProfit,
    avgMarginPerTon:
      s.shippedTons > 0
        ? s.actualProfit / s.shippedTons
        : s.waybillCount > 0
          ? s.simpleMarginSum / s.waybillCount
          : 0,
  }));

  const crops: string[] = [];
  const seenCrops = new Set<string>();
  const addCrop = (raw?: string | null) => {
    const trimmed = raw?.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (!seenCrops.has(key)) {
      seenCrops.add(key);
      crops.push(trimmed);
    }
  };
  for (const p of effectivePurchaseSpecs) {
    addCrop(p.cargoName);
  }
  for (const wb of waybillBreakdowns) {
    addCrop(wb.cargoName);
  }
  for (const s of effectiveSaleSpecs) {
    addCrop(s.cargoName);
  }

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
    const pVol = effectivePurchaseSpecs.reduce((sum, p) => sum + toNum(p.volumeTotal), 0);
    const pCost = effectivePurchaseSpecs.reduce((sum, p) => sum + toNum(p.volumeTotal) * toNum(p.pricePerUnit), 0);
    const pPrices = effectivePurchaseSpecs.map((p) => toNum(p.pricePerUnit)).filter((val) => val > 0);
    avgPurchasePricePerTon =
      pVol > 0 && pCost > 0
        ? pCost / pVol
        : pPrices.length > 0
          ? pPrices.reduce((sum, val) => sum + val, 0) / pPrices.length
          : toNum(deal.purchasePrice);
    avgCarrierTariffPerTon = legacyTariff;
  }

  const actualProfit = totalRevenue - totalPurchaseCost - totalCarrierCost;
  const isAwaitingWaybills = waybillBreakdowns.length === 0 && avgPurchasePricePerTon === 0;
  const marginPerTon = isAwaitingWaybills
    ? 0
    : shippedOrAssignedTons > 0
      ? actualProfit / shippedOrAssignedTons
      : waybillBreakdowns.length > 0
        ? waybillBreakdowns.reduce((sum, item) => sum + item.marginPerTon, 0) / waybillBreakdowns.length
        : salePricePerTon - avgPurchasePricePerTon - avgCarrierTariffPerTon;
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
    saleSpecs: saleSpecSummaries,
    purchaseSpecs: Array.from(purchaseSpecSummaryMap.values()),
    crops,
  };
}
