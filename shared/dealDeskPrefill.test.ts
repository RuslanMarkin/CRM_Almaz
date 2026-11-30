import { describe, expect, it } from "vitest";
import { buildDealDeskInitialFromSpecification } from "./dealDeskPrefill";

describe("buildDealDeskInitialFromSpecification", () => {
  it("prefills seller, purchasePrice, and loadingAddress for purchase specification", () => {
    const res = buildDealDeskInitialFromSpecification(
      {
        id: 10,
        number: "СПЗ-1",
        contractId: 100,
        contractNumber: "ДЗ-100",
        contractKind: "purchase",
        counterpartyId: 7,
        cargoName: "Ячмень фуражный",
        volumeTotal: "500",
        pricePerUnit: "13500",
      },
      {
        counterparty: {
          businessRole: "seller",
          loadingAddress: "Элеватор №1",
          actualAddress: "ул. Степная, 5",
        },
        today: "2026-11-30",
      },
    );

    expect(res.number).toBe("");
    expect(res.sellerId).toBe("7");
    expect(res.buyerId).toBe("");
    expect(res.carrierIds).toEqual([]);
    expect(res.cargoName).toBe("Ячмень фуражный");
    expect(res.plannedVolume).toBe("500");
    expect(res.purchasePrice).toBe("13500");
    expect(res.salePrice).toBe("");
    expect(res.carrierTariff).toBe("1500");
    expect(res.loadingAddress).toBe("Элеватор №1");
    expect(res.unloadingAddress).toBe("");
    expect(res.specificationIds).toEqual([10]);
    expect(res.startDate).toBe("2026-11-30");
    expect(res.sourceSpecification).toEqual({
      id: 10,
      number: "СПЗ-1",
      contractId: 100,
      contractNumber: "ДЗ-100",
      contractKind: "purchase",
      counterpartyId: 7,
    });
  });

  it("prefills buyer, salePrice, and unloadingAddress for sale specification", () => {
    const res = buildDealDeskInitialFromSpecification(
      {
        id: 22,
        number: "СПП-2",
        contractId: 200,
        contractKind: "sale",
        counterpartyId: 15,
        cargoName: "Пшеница продовольственная 4 класс",
        volumeTotal: "1200",
        pricePerUnit: "17200",
        loadingAddress: "Склад СХТП",
      },
      {
        contractNumber: "ДП-200",
        counterparty: {
          businessRole: "buyer",
          actualAddress: "Портовый терминал Новороссийск",
        },
      },
    );

    expect(res.sellerId).toBe("");
    expect(res.buyerId).toBe("15");
    expect(res.purchasePrice).toBe("");
    expect(res.salePrice).toBe("17200");
    expect(res.loadingAddress).toBe("Склад СХТП");
    expect(res.unloadingAddress).toBe("Портовый терминал Новороссийск");
    expect(res.sourceSpecification?.contractKind).toBe("sale");
    expect(res.sourceSpecification?.contractNumber).toBe("ДП-200");
  });

  it("prefills carrierIds and carrierTariff for carriage specification", () => {
    const res = buildDealDeskInitialFromSpecification({
      id: 33,
      number: "СПЛ-3",
      contractId: 300,
      contractKind: "carriage",
      counterpartyId: 9,
      volumeTotal: "300",
      pricePerUnit: "1850",
    });

    expect(res.sellerId).toBe("");
    expect(res.buyerId).toBe("");
    expect(res.carrierId).toBe("9");
    expect(res.carrierIds).toEqual(["9"]);
    expect(res.carrierTariff).toBe("1850");
    expect(res.purchasePrice).toBe("");
    expect(res.salePrice).toBe("");
    expect(res.cargoName).toBe("Пшеница продовольственная 3 класс");
  });

  it("falls back to counterparty businessRole when contractKind is null", () => {
    const res = buildDealDeskInitialFromSpecification(
      {
        id: 44,
        number: "4",
        contractId: 400,
        contractKind: null,
        counterpartyId: 12,
        volumeTotal: "250",
        pricePerUnit: "16000",
      },
      {
        counterparty: {
          businessRole: "buyer",
          loadingAddress: "Адрес погрузки покупателя",
        },
      },
    );

    expect(res.buyerId).toBe("12");
    expect(res.salePrice).toBe("16000");
    expect(res.unloadingAddress).toBe("Адрес погрузки покупателя");
    expect(res.sourceSpecification?.contractKind).toBe("sale");
  });
});
