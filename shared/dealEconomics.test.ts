import { describe, expect, it } from "vitest";
import {
  computeDealEconomics,
  type ContractLike,
  type CounterpartyLike,
  type DealLike,
  type SpecLike,
  type WaybillEconomicsLike,
} from "./dealEconomics";

describe("computeDealEconomics", () => {
  const buyer: CounterpartyLike = { id: 100, name: "ООО ЭкспортТрейд", shortName: "ЭкспортТрейд" };
  const seller1: CounterpartyLike = { id: 1, name: "СХТП Рассвет", shortName: "Рассвет" };
  const seller2: CounterpartyLike = { id: 2, name: "КФХ Нива", shortName: "Нива" };
  const carrier1: CounterpartyLike = { id: 10, name: "ИП Иванов", shortName: "ИП Иванов" };
  const carrier2: CounterpartyLike = { id: 11, name: "ООО АвтоТранс", shortName: "АвтоТранс" };

  const saleContract: ContractLike = { id: 1000, number: "ДП-01", counterpartyId: 100, contractKind: "sale" };
  const purchaseContract1: ContractLike = { id: 2001, number: "ДЗ-01", counterpartyId: 1, contractKind: "purchase" };
  const purchaseContract2: ContractLike = { id: 2002, number: "ДЗ-02", counterpartyId: 2, contractKind: "purchase" };

  const saleSpec: SpecLike = {
    id: 500,
    number: "СПП-1",
    contractId: 1000,
    counterpartyId: 100,
    cargoName: "Пшеница 3 класс",
    pricePerUnit: "17500",
    volumeTotal: "100",
  };
  const purchaseSpec1: SpecLike = {
    id: 601,
    number: "СПЗ-1",
    contractId: 2001,
    counterpartyId: 1,
    cargoName: "Пшеница 3 класс",
    pricePerUnit: "14000",
    volumeTotal: "60",
  };
  const purchaseSpec2: SpecLike = {
    id: 602,
    number: "СПЗ-2",
    contractId: 2002,
    counterpartyId: 2,
    cargoName: "Пшеница 3 класс",
    pricePerUnit: "14500",
    volumeTotal: "80",
  };

  const deal: DealLike = {
    id: 1,
    number: "СД-2026/01",
    saleSpecificationId: 500,
    buyerId: 100,
    plannedVolume: "100",
    salePrice: "17500",
  };

  const specificationsById = new Map<number, SpecLike>([
    [saleSpec.id, saleSpec],
    [purchaseSpec1.id, purchaseSpec1],
    [purchaseSpec2.id, purchaseSpec2],
  ]);
  const contractsById = new Map<number, ContractLike>([
    [saleContract.id, saleContract],
    [purchaseContract1.id, purchaseContract1],
    [purchaseContract2.id, purchaseContract2],
  ]);
  const counterpartiesById = new Map<number, CounterpartyLike>([
    [buyer.id, buyer],
    [seller1.id, seller1],
    [seller2.id, seller2],
    [carrier1.id, carrier1],
    [carrier2.id, carrier2],
  ]);

  it("handles a newly created deal from a sale specification with zero waybills", () => {
    const result = computeDealEconomics({
      deal,
      saleSpec,
      waybills: [],
      specificationsById,
      contractsById,
      counterpartiesById,
    });

    expect(result.isAwaitingWaybills).toBe(true);
    expect(result.salePricePerTon).toBe(17500);
    expect(result.plannedVolumeTons).toBe(100);
    expect(result.plannedFullRevenue).toBe(1750000);
    expect(result.sellers).toEqual([]);
    expect(result.carriers).toEqual([]);
    expect(result.waybillBreakdowns).toEqual([]);
  });

  it("stitches multiple СХТП purchase specs and multiple carriers with per-truck and weighted margin", () => {
    const waybills: WaybillEconomicsLike[] = [
      {
        id: 1,
        number: "2026-001",
        specificationId: 500,
        contractId: 1000,
        purchaseSpecificationId: 601,
        purchaseContractId: 2001,
        supplierId: 1,
        buyerId: 100,
        carrierId: 10,
        carrierTariff: "1500",
        netWeight: "30",
        quantity: "30",
        status: "in_transit",
      },
      {
        id: 2,
        number: "2026-002",
        specificationId: 500,
        contractId: 1000,
        purchaseSpecificationId: 602,
        purchaseContractId: 2002,
        supplierId: 2,
        buyerId: 100,
        carrierId: 11,
        carrierTariff: "2000",
        netWeight: "20",
        quantity: "20",
        status: "in_transit",
      },
    ];

    const result = computeDealEconomics({
      deal,
      saleSpec,
      waybills,
      specificationsById,
      contractsById,
      counterpartiesById,
    });

    expect(result.isAwaitingWaybills).toBe(false);
    expect(result.shippedOrAssignedTons).toBe(50);
    expect(result.remainingVolumeTons).toBe(50);

    // Waybill 1: 30 t * (17500 - 14000 - 1500) = 30 * 2000 = 60,000
    // Waybill 2: 20 t * (17500 - 14500 - 2000) = 20 * 1000 = 20,000
    expect(result.waybillBreakdowns[0]?.marginPerTon).toBe(2000);
    expect(result.waybillBreakdowns[0]?.profit).toBe(60000);
    expect(result.waybillBreakdowns[1]?.marginPerTon).toBe(1000);
    expect(result.waybillBreakdowns[1]?.profit).toBe(20000);

    // Weighted averages across 50 tons:
    // Purchase: (30*14000 + 20*14500) / 50 = 14200
    // Carrier:  (30*1500 + 20*2000) / 50 = 1700
    // Margin/t: 17500 - 14200 - 1700 = 1600
    expect(result.avgPurchasePricePerTon).toBe(14200);
    expect(result.avgCarrierTariffPerTon).toBe(1700);
    expect(result.marginPerTon).toBe(1600);
    expect(result.actualProfit).toBe(80000);
    expect(result.projectedFullProfit).toBe(160000);

    expect(result.sellers).toHaveLength(2);
    expect(result.sellers.map((s) => s.sellerName)).toEqual(["Рассвет", "Нива"]);
    expect(result.carriers).toHaveLength(2);
    expect(result.carriers.map((c) => c.carrierName)).toEqual(["ИП Иванов", "АвтоТранс"]);
  });

  it("uses receivedWeight for delivered waybills and excludes cancelled waybills", () => {
    const waybills: WaybillEconomicsLike[] = [
      {
        id: 1,
        number: "2026-001",
        specificationId: 500,
        purchaseSpecificationId: 601,
        supplierId: 1,
        carrierId: 10,
        carrierTariff: "1500",
        quantity: "25",
        netWeight: "25",
        dispatchedWeight: "25",
        receivedWeight: "24",
        status: "delivered",
      },
      {
        id: 2,
        number: "2026-002",
        specificationId: 500,
        purchaseSpecificationId: 602,
        supplierId: 2,
        carrierId: 11,
        carrierTariff: "2000",
        quantity: "30",
        netWeight: "30",
        status: "cancelled",
      },
    ];

    const result = computeDealEconomics({
      deal,
      saleSpec,
      waybills,
      specificationsById,
      contractsById,
      counterpartiesById,
    });

    expect(result.waybillBreakdowns).toHaveLength(1);
    expect(result.shippedOrAssignedTons).toBe(24);
    expect(result.deliveredTons).toBe(24);
    expect(result.actualProfit).toBe(24 * 2000);
    expect(result.sellers).toHaveLength(1);
    expect(result.sellers[0]?.sellerName).toBe("Рассвет");
  });
});
