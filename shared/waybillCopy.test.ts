import { describe, expect, it } from "vitest";
import { cloneWaybillForNewTrip, type WaybillSourceLike } from "./waybillCopy";

describe("cloneWaybillForNewTrip", () => {
  const sampleWaybill: WaybillSourceLike = {
    id: 42,
    number: "2026-015",
    specificationId: 101,
    contractId: 202,
    purchaseSpecificationId: 303,
    purchaseContractId: 404,
    supplierId: 1,
    supplierName: 'ООО "Агро-Снаб"',
    loadingAddress: "Воронежская обл., элеватор №2",
    buyerId: 2,
    buyerName: 'ООО "ЭкспортТрейд"',
    unloadingAddress: "Новороссийский морской торговый порт",
    carrierId: 3,
    carrierName: 'ИП Иванов А.С.',
    carrierTariff: "1650.00",
    printBasisKind: "purchase",
    vehicleOwnerId: 3,
    vehicleOwnerName: 'ИП Иванов А.С.',
    payerId: 2,
    payerName: 'ООО "ЭкспортТрейд"',
    driverName: "Иванов Петр Сергеевич",
    vehicleMake: "КамАЗ 5490",
    tractorNumber: "А123БВ36",
    trailerNumber: "ВЕ987636",
    tripSheetNumber: "ПЛ-882",
    routeNumber: "М4-Дон",
    garageNumber: "ГАР-12",
    grossWeight: "42.500",
    tareWeight: "15.200",
    netWeight: "27.300",
    dispatchedWeight: "27.300",
    receivedWeight: "27.200",
    cargoName: "Пшеница продовольственная 3 класс",
    cargoGrade: "3 класс",
    impurityPercent: "1.80",
    moisturePercent: "13.50",
    packageType: "насыпь",
    quantity: "27.300",
    cargoClass: "1",
    pricePerUnit: "15400.00",
    currency: "RUB",
    status: "delivered",
    declarationInfo: "ЕАЭС N RU Д-RU.РА01.В.12345/26",
    notes: "Поставка по спецификации №1, разгрузка без задержек",
  };

  it("preserves parties, contract, specification, cargo and route info", () => {
    const cloned = cloneWaybillForNewTrip(sampleWaybill, "2026-11-18");

    expect(cloned.contractId).toBe("202");
    expect(cloned.specificationId).toBe("101");
    expect(cloned.purchaseContractId).toBe("404");
    expect(cloned.purchaseSpecificationId).toBe("303");
    expect(cloned.carrierTariff).toBe("1650.00");
    expect(cloned.printBasisKind).toBe("purchase");
    expect(cloned.supplierId).toBe("1");
    expect(cloned.supplierName).toBe('ООО "Агро-Снаб"');
    expect(cloned.loadingAddress).toBe("Воронежская обл., элеватор №2");
    expect(cloned.buyerId).toBe("2");
    expect(cloned.buyerName).toBe('ООО "ЭкспортТрейд"');
    expect(cloned.unloadingAddress).toBe("Новороссийский морской торговый порт");
    expect(cloned.carrierId).toBe("3");
    expect(cloned.carrierName).toBe("ИП Иванов А.С.");
    expect(cloned.vehicleOwnerId).toBe("3");
    expect(cloned.vehicleOwnerName).toBe("ИП Иванов А.С.");
    expect(cloned.payerId).toBe("2");
    expect(cloned.payerName).toBe('ООО "ЭкспортТрейд"');

    expect(cloned.cargoName).toBe("Пшеница продовольственная 3 класс");
    expect(cloned.cargoGrade).toBe("3 класс");
    expect(cloned.impurityPercent).toBe("1.80");
    expect(cloned.moisturePercent).toBe("13.50");
    expect(cloned.packageType).toBe("насыпь");
    expect(cloned.cargoClass).toBe("1");
    expect(cloned.pricePerUnit).toBe("15400.00");
    expect(cloned.currency).toBe("RUB");
    expect(cloned.routeNumber).toBe("М4-Дон");
    expect(cloned.declarationInfo).toBe("ЕАЭС N RU Д-RU.РА01.В.12345/26");
    expect(cloned.notes).toBe("Поставка по спецификации №1, разгрузка без задержек");
  });

  it("strictly clears driver, vehicle numbers, trip sheet and weight/tonnage fields", () => {
    const cloned = cloneWaybillForNewTrip(sampleWaybill, "2026-11-18");

    // All transport and trip-specific data must be empty for the new trip
    expect(cloned.driverName).toBe("");
    expect(cloned.vehicleMake).toBe("");
    expect(cloned.tractorNumber).toBe("");
    expect(cloned.trailerNumber).toBe("");
    expect(cloned.tripSheetNumber).toBe("");
    expect(cloned.garageNumber).toBe("");

    // All weights and tonnage must be empty
    expect(cloned.grossWeight).toBe("");
    expect(cloned.tareWeight).toBe("");
    expect(cloned.netWeight).toBe("");
    expect(cloned.quantity).toBe("");

    // Status resets to draft and date to target date
    expect(cloned.status).toBe("draft");
    expect(cloned.waybillDate).toBe("2026-11-18");
  });
});
