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

  it("supports multiple sale specifications and multiple crops in one deal with per-spec economics", () => {
    const saleSpecWheat: SpecLike = {
      id: 701,
      number: "СПП-10",
      contractId: 1000,
      counterpartyId: 100,
      cargoName: "Пшеница 3 класс",
      pricePerUnit: "17500",
      volumeTotal: "500",
    };
    const saleSpecBarley: SpecLike = {
      id: 702,
      number: "СПП-11",
      contractId: 1000,
      counterpartyId: 100,
      cargoName: "Ячмень фуражный",
      pricePerUnit: "14500",
      volumeTotal: "300",
    };
    const purchaseSpecBarley: SpecLike = {
      id: 703,
      number: "СПЗ-11",
      contractId: 2002,
      counterpartyId: 2,
      cargoName: "Ячмень фуражный",
      pricePerUnit: "11000",
      volumeTotal: "300",
    };

    const multiSpecMap = new Map<number, SpecLike>([
      [saleSpecWheat.id, saleSpecWheat],
      [saleSpecBarley.id, saleSpecBarley],
      [purchaseSpec1.id, purchaseSpec1],
      [purchaseSpecBarley.id, purchaseSpecBarley],
    ]);

    const multiDeal: DealLike = {
      id: 2,
      number: "СД-2026/02",
      saleSpecificationId: 701,
      buyerId: 100,
      plannedVolume: "800",
    };

    const waybills: WaybillEconomicsLike[] = [
      {
        id: 11,
        number: "2026-011",
        specificationId: 701,
        contractId: 1000,
        purchaseSpecificationId: 601,
        purchaseContractId: 2001,
        supplierId: 1,
        carrierId: 10,
        carrierTariff: "1500",
        netWeight: "40",
        quantity: "40",
        status: "delivered",
        receivedWeight: "40",
      },
      {
        id: 12,
        number: "2026-012",
        specificationId: 702,
        contractId: 1000,
        purchaseSpecificationId: 703,
        purchaseContractId: 2002,
        supplierId: 2,
        carrierId: 11,
        carrierTariff: "1200",
        netWeight: "60",
        quantity: "60",
        status: "in_transit",
      },
    ];

    const result = computeDealEconomics({
      deal: multiDeal,
      saleSpecs: [saleSpecWheat, saleSpecBarley],
      waybills,
      specificationsById: multiSpecMap,
      contractsById,
      counterpartiesById,
    });

    // Planned totals: 500 + 300 = 800 t, planned revenue = 500*17500 + 300*14500 = 8,750,000 + 4,350,000 = 13,100,000
    expect(result.plannedVolumeTons).toBe(800);
    expect(result.plannedFullRevenue).toBe(13100000);
    expect(result.salePricePerTon).toBe(13100000 / 800);
    expect(result.crops).toEqual(["Пшеница 3 класс", "Ячмень фуражный"]);

    // Waybill 1 (Wheat): 40 t * (17500 - 14000 - 1500) = 40 * 2000 = 80,000
    // Waybill 2 (Barley): 60 t * (14500 - 11000 - 1200) = 60 * 2300 = 138,000
    expect(result.waybillBreakdowns[0]?.saleSpecificationNumber).toBe("СПП-10");
    expect(result.waybillBreakdowns[0]?.cargoName).toBe("Пшеница 3 класс");
    expect(result.waybillBreakdowns[0]?.salePricePerTon).toBe(17500);
    expect(result.waybillBreakdowns[0]?.profit).toBe(80000);

    expect(result.waybillBreakdowns[1]?.saleSpecificationNumber).toBe("СПП-11");
    expect(result.waybillBreakdowns[1]?.cargoName).toBe("Ячмень фуражный");
    expect(result.waybillBreakdowns[1]?.salePricePerTon).toBe(14500);
    expect(result.waybillBreakdowns[1]?.profit).toBe(138000);

    expect(result.shippedOrAssignedTons).toBe(100);
    expect(result.deliveredTons).toBe(40);
    expect(result.remainingVolumeTons).toBe(700);
    expect(result.totalRevenue).toBe(40 * 17500 + 60 * 14500);
    expect(result.actualProfit).toBe(218000);
    expect(result.marginPerTon).toBe(2180);

    expect(result.saleSpecs).toHaveLength(2);
    expect(result.saleSpecs[0]).toMatchObject({
      specificationId: 701,
      number: "СПП-10",
      cargoName: "Пшеница 3 класс",
      plannedTons: 500,
      shippedTons: 40,
      deliveredTons: 40,
      remainingTons: 460,
      waybillCount: 1,
      actualProfit: 80000,
      avgMarginPerTon: 2000,
    });
    expect(result.saleSpecs[1]).toMatchObject({
      specificationId: 702,
      number: "СПП-11",
      cargoName: "Ячмень фуражный",
      plannedTons: 300,
      shippedTons: 60,
      deliveredTons: 0,
      remainingTons: 240,
      waybillCount: 1,
      actualProfit: 138000,
      avgMarginPerTon: 2300,
    });
  });

  it("supports 1 sale spec linked with multiple purchase specs on different crops (before and after TTNs)", () => {
    const commonSaleSpec: SpecLike = {
      id: 800,
      number: "СПП-ОБЩ-1",
      contractId: 1000,
      counterpartyId: 100,
      cargoName: "Зерновые (сборная)",
      pricePerUnit: "17000",
      volumeTotal: "500",
    };
    const pSpecWheat: SpecLike = {
      id: 801,
      number: "СПЗ-ПШ",
      contractId: 2001,
      counterpartyId: 1,
      cargoName: "Пшеница 3 класс",
      pricePerUnit: "13000",
      volumeTotal: "300",
    };
    const pSpecBarley: SpecLike = {
      id: 802,
      number: "СПЗ-ЯЧ",
      contractId: 2002,
      counterpartyId: 2,
      cargoName: "Ячмень фуражный",
      pricePerUnit: "11000",
      volumeTotal: "200",
    };

    const specsMap = new Map<number, SpecLike>([
      [commonSaleSpec.id, commonSaleSpec],
      [pSpecWheat.id, pSpecWheat],
      [pSpecBarley.id, pSpecBarley],
    ]);

    const multiPurchaseDeal: DealLike = {
      id: 3,
      number: "СД-2026/03",
      saleSpecificationId: 800,
      buyerId: 100,
      plannedVolume: "500",
      salePrice: "17000",
    };

    // 1) Before TTNs exist: planned purchase specs give weighted purchase price & crop list
    const beforeTtns = computeDealEconomics({
      deal: multiPurchaseDeal,
      saleSpecs: [commonSaleSpec],
      purchaseSpecs: [pSpecWheat, pSpecBarley],
      waybills: [],
      specificationsById: specsMap,
      contractsById,
      counterpartiesById,
    });

    // Weighted planned purchase price: (300*13000 + 200*11000) / 500 = 6,100,000 / 500 = 12,200
    expect(beforeTtns.isAwaitingWaybills).toBe(false);
    expect(beforeTtns.avgPurchasePricePerTon).toBe(12200);
    expect(beforeTtns.marginPerTon).toBe(17000 - 12200);
    expect(beforeTtns.purchaseSpecs).toHaveLength(2);
    expect(beforeTtns.purchaseSpecs[0]).toMatchObject({
      specificationId: 801,
      sellerName: "Рассвет",
      cargoName: "Пшеница 3 класс",
      plannedTons: 300,
      plannedCost: 3900000,
    });
    expect(beforeTtns.purchaseSpecs[1]).toMatchObject({
      specificationId: 802,
      sellerName: "Нива",
      cargoName: "Ячмень фуражный",
      plannedTons: 200,
      plannedCost: 2200000,
    });
    expect(beforeTtns.crops).toEqual(["Пшеница 3 класс", "Ячмень фуражный", "Зерновые (сборная)"]);

    // 2) After TTNs on both purchase specs under the 1 sale spec: each TTN retains its own crop & cost
    const waybills: WaybillEconomicsLike[] = [
      {
        id: 21,
        number: "2026-021",
        specificationId: 800,
        contractId: 1000,
        purchaseSpecificationId: 801,
        purchaseContractId: 2001,
        supplierId: 1,
        carrierId: 10,
        carrierTariff: "1500",
        cargoName: "Пшеница 3 класс",
        netWeight: "100",
        quantity: "100",
        status: "delivered",
        receivedWeight: "100",
      },
      {
        id: 22,
        number: "2026-022",
        specificationId: 800,
        contractId: 1000,
        purchaseSpecificationId: 802,
        purchaseContractId: 2002,
        supplierId: 2,
        carrierId: 11,
        carrierTariff: "1000",
        cargoName: "Ячмень фуражный",
        netWeight: "100",
        quantity: "100",
        status: "in_transit",
      },
    ];

    const afterTtns = computeDealEconomics({
      deal: multiPurchaseDeal,
      saleSpecs: [commonSaleSpec],
      purchaseSpecs: [pSpecWheat, pSpecBarley],
      waybills,
      specificationsById: specsMap,
      contractsById,
      counterpartiesById,
    });

    expect(afterTtns.waybillBreakdowns[0]?.cargoName).toBe("Пшеница 3 класс");
    expect(afterTtns.waybillBreakdowns[1]?.cargoName).toBe("Ячмень фуражный");
    // TTN1 profit: 100 * (17000 - 13000 - 1500) = 250,000
    // TTN2 profit: 100 * (17000 - 11000 - 1000) = 500,000
    expect(afterTtns.actualProfit).toBe(750000);
    expect(afterTtns.marginPerTon).toBe(3750);
    expect(afterTtns.purchaseSpecs[0]?.shippedTons).toBe(100);
    expect(afterTtns.purchaseSpecs[0]?.remainingTons).toBe(200);
    expect(afterTtns.purchaseSpecs[1]?.shippedTons).toBe(100);
    expect(afterTtns.purchaseSpecs[1]?.remainingTons).toBe(100);
  });
});
