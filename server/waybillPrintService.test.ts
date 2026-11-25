import { describe, expect, it } from "vitest";
import type {
  Contract,
  Counterparty,
  Specification,
  Waybill,
} from "../drizzle/schema";
import { generateWaybillPrintHtml } from "./waybillPrintService";

const createdAt = new Date("2026-06-04T09:00:00.000Z");

function counterparty(id: number, name: string, okpo: string): Counterparty {
  return {
    id,
    name,
    shortName: null,
    type: "legal",
    businessRole: null,
    vatType: "with_vat",
    status: "normal",
    region: null,
    profile: null,
    inn: `770000000${id}`,
    ogrn: null,
    kpp: null,
    okpo,
    legalAddress: `г. Москва, ул. Тестовая, ${id}`,
    postalAddress: null,
    actualAddress: null,
    loadingAddress: null,
    representativeName: null,
    representativePosition: null,
    authorityBasis: null,
    bankName: null,
    bankBik: null,
    bankAccount: null,
    corrAccount: null,
    phone: "+7 900 000-00-00",
    email: null,
    notes: null,
    createdAt,
    updatedAt: createdAt,
    deletedAt: null,
  };
}

describe("generateWaybillPrintHtml", () => {
  it("renders a safe two-page SP-31 form matching the reference structure", () => {
    const contract: Contract = {
      id: 1,
      number: "ДГ-42",
      counterpartyId: 1,
      contractKind: "purchase",
      type: "framework",
      subject: null,
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      endDate: null,
      amount: null,
      currency: "RUB",
      status: "active",
      notes: null,
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    };
    const specification: Specification = {
      id: 1,
      number: "СП-7",
      dealId: null,
      contractId: contract.id,
      counterpartyId: 2,
      loadingAddress: "Элеватор",
      unloadingAddress: "Склад",
      cargoName: "Пшеница",
      pricePerUnit: "12500.00",
      vatRate: "10",
      unit: "т",
      currency: "RUB",
      volumeTotal: "100.000",
      volumeShipped: "0.000",
      startDate: null,
      endDate: null,
      status: "active",
      notes: null,
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    };
    const waybill: Waybill = {
      id: 1,
      number: "ТТН-2026-0001",
      specificationId: specification.id,
      contractId: contract.id,
      purchaseSpecificationId: null,
      purchaseContractId: null,
      supplierId: 1,
      supplierName: "Поставщик",
      loadingAddress: "Элеватор",
      buyerId: 2,
      buyerName: "Покупатель",
      unloadingAddress: "Склад",
      carrierId: 3,
      carrierName: "Перевозчик",
      carrierTariff: "1875.50",
      printBasisKind: "sale",
      vehicleOwnerId: 3,
      vehicleOwnerName: "Перевозчик",
      payerId: 2,
      payerName: "Покупатель",
      driverName: "Иванов И.И.",
      vehicleMake: "КамАЗ",
      tractorNumber: "А001АА77",
      trailerNumber: "В002ВВ77",
      tripSheetNumber: "ПЛ-10",
      routeNumber: "М-4",
      garageNumber: "12",
      grossWeight: "28.000",
      tareWeight: "8.500",
      netWeight: "19.500",
      dispatchedWeight: null,
      receivedWeight: null,
      closedAt: null,
      closureNotes: null,
      cargoName: "Пшеница <урожай & 2026>",
      cargoGrade: "3 класс",
      impurityPercent: "1.25",
      moisturePercent: "12.50",
      packageType: "н/у",
      quantity: "1.000",
      cargoClass: "1",
      pricePerUnit: "12500.00",
      currency: "RUB",
      status: "draft",
      waybillDate: new Date("2026-06-04T00:00:00.000Z"),
      declarationInfo: "Декларация № 5",
      notes: null,
      pdfKey: null,
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    };

    const html = generateWaybillPrintHtml({
      waybill,
      contract,
      specification,
      supplier: counterparty(1, "ООО Поставщик", "12345678"),
      buyer: counterparty(2, "ООО Покупатель", "23456789"),
      carrier: counterparty(3, "ООО Перевозчик", "34567890"),
      vehicleOwner: counterparty(3, "ООО Перевозчик", "34567890"),
      payer: counterparty(2, "ООО Покупатель", "23456789"),
    });

    expect(html).toContain("Типовая межотраслевая форма № СП-31");
    expect(html).toContain("Утверждена постановлением Госкомстата России");
    expect(html).toContain("от 29.09.97 № 68");
    expect(html).toContain("Организация - перевозчик");
    expect(html).toContain("Погрузочно-разгрузочные операции");
    expect(html).toContain("Прочие сведения (заполняется организацией-владельцем автотранспорта)");
    expect(html).toContain("Поставщик, ИНН 7700000001");
    expect(html).toContain("Покупатель, ИНН 7700000002");
    expect(html).toContain("Перевозчик, ИНН 7700000003");
    expect(html).toContain("Пшеница &lt;урожай &amp; 2026&gt;");
    expect(html).not.toContain("Пшеница <урожай & 2026>");
    expect(html.match(/<main class="page">/g)).toHaveLength(2);
    expect(html).toContain("@page { size: A4 portrait; margin: 5mm 4mm; }");
    expect(html).not.toContain("A4 landscape");
    expect(html).toContain("Масса, кг");
    expect(html).toContain("Цена, руб. коп.");
    expect(html).toContain("Сумма, руб. коп.");
    expect(html).toContain(
      '<tr><td class="left">Отправлено</td><td>н/у</td><td></td><td>1</td><td class="gray"></td><td class="gray"></td><td class="gray"></td><td class="gray"></td><td class="gray"></td></tr>'
    );
    expect(html).toContain(
      'массой, нетто, кг <span class="underline" style="display:inline-block;width:28mm">&nbsp;</span>'
    );
    expect(html).not.toMatch(/28[\s\u00a0]000/);
    expect(html).not.toMatch(/8[\s\u00a0]500/);
    expect(html).not.toMatch(/19[\s\u00a0]500/);
    expect(html).not.toMatch(/12[\s\u00a0]500,00/);
    expect(html).not.toMatch(/243[\s\u00a0]750,00/);
    expect(html).not.toContain("<td>1,000</td>");
    expect(html).not.toContain("1875");
    expect(html).not.toMatch(/1[\s\u00a0]875/);
  });

  it("switches the printable Приложение basis according to printBasisKind without printing carrierTariff", () => {
    const saleContract: Contract = {
      id: 10,
      number: "ДП-100",
      counterpartyId: 2,
      contractKind: "sale",
      type: "framework",
      subject: null,
      startDate: new Date("2026-05-15T00:00:00.000Z"),
      endDate: null,
      amount: null,
      currency: "RUB",
      status: "active",
      notes: null,
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    };
    const saleSpec: Specification = {
      id: 11,
      number: "СПП-100",
      dealId: null,
      contractId: saleContract.id,
      counterpartyId: 2,
      loadingAddress: null,
      unloadingAddress: "Порт",
      cargoName: "Пшеница",
      pricePerUnit: "17000.00",
      vatRate: "10",
      unit: "т",
      currency: "RUB",
      volumeTotal: "500.000",
      volumeShipped: "0.000",
      startDate: null,
      endDate: null,
      status: "active",
      notes: null,
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    };
    const purchaseContract: Contract = {
      ...saleContract,
      id: 20,
      number: "ДЗ-200",
      counterpartyId: 1,
      contractKind: "purchase",
    };
    const purchaseSpec: Specification = {
      ...saleSpec,
      id: 21,
      number: "СПЗ-200",
      contractId: purchaseContract.id,
      counterpartyId: 1,
      pricePerUnit: "14000.00",
    };
    const carriageContract: Contract = {
      ...saleContract,
      id: 30,
      number: "ДЛ-300",
      counterpartyId: 3,
      contractKind: "carriage",
      type: "service",
    };
    const baseWaybill: Waybill = {
      id: 2,
      number: "ТТН-2026-0002",
      specificationId: saleSpec.id,
      contractId: saleContract.id,
      purchaseSpecificationId: purchaseSpec.id,
      purchaseContractId: purchaseContract.id,
      supplierId: 1,
      supplierName: "СХТП",
      loadingAddress: "Элеватор",
      buyerId: 2,
      buyerName: "Экспортер",
      unloadingAddress: "Порт",
      carrierId: 3,
      carrierName: "Перевозчик",
      carrierTariff: "1650.00",
      printBasisKind: "sale",
      vehicleOwnerId: 3,
      vehicleOwnerName: "Перевозчик",
      payerId: 2,
      payerName: "Экспортер",
      driverName: "Петров П.П.",
      vehicleMake: "МАЗ",
      tractorNumber: "А111АА77",
      trailerNumber: null,
      tripSheetNumber: null,
      routeNumber: null,
      garageNumber: null,
      grossWeight: null,
      tareWeight: null,
      netWeight: "25.000",
      dispatchedWeight: null,
      receivedWeight: null,
      closedAt: null,
      closureNotes: null,
      cargoName: "Пшеница",
      cargoGrade: null,
      impurityPercent: null,
      moisturePercent: null,
      packageType: "н/у",
      quantity: "25.000",
      cargoClass: null,
      pricePerUnit: "17000.00",
      currency: "RUB",
      status: "draft",
      waybillDate: createdAt,
      declarationInfo: null,
      notes: null,
      pdfKey: null,
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    };

    const saleHtml = generateWaybillPrintHtml({
      waybill: { ...baseWaybill, printBasisKind: "sale" },
      contract: saleContract,
      specification: saleSpec,
      purchaseContract,
      purchaseSpecification: purchaseSpec,
      carriageContract,
    });
    expect(saleHtml).toContain("Договор № ДП-100");
    expect(saleHtml).toContain("Спецификация № СПП-100");
    expect(saleHtml).not.toContain("ДЗ-200");
    expect(saleHtml).not.toContain("1650");

    const purchaseHtml = generateWaybillPrintHtml({
      waybill: { ...baseWaybill, printBasisKind: "purchase" },
      contract: saleContract,
      specification: saleSpec,
      purchaseContract,
      purchaseSpecification: purchaseSpec,
      carriageContract,
    });
    expect(purchaseHtml).toContain("Договор № ДЗ-200");
    expect(purchaseHtml).toContain("Спецификация № СПЗ-200");
    expect(purchaseHtml).not.toContain("ДП-100");
    expect(purchaseHtml).not.toContain("1650");

    const carriageHtml = generateWaybillPrintHtml({
      waybill: { ...baseWaybill, printBasisKind: "carriage" },
      contract: saleContract,
      specification: saleSpec,
      purchaseContract,
      purchaseSpecification: purchaseSpec,
      carriageContract,
    });
    expect(carriageHtml).toContain("Договор перевозки № ДЛ-300");
    expect(carriageHtml).not.toContain("ДП-100");
    expect(carriageHtml).not.toContain("ДЗ-200");
    expect(carriageHtml).not.toContain("1650");
  });
});
