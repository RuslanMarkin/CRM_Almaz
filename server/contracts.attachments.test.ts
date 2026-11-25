import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";

const dbMocks = vi.hoisted(() => ({
  getCounterparties: vi.fn(),
  getCounterpartyById: vi.fn(),
  createCounterparty: vi.fn(),
  updateCounterparty: vi.fn(),
  deleteCounterparty: vi.fn(),
  getContracts: vi.fn(),
  getContractById: vi.fn(),
  createContract: vi.fn(),
  updateContract: vi.fn(),
  deleteContract: vi.fn(),
  getDeals: vi.fn(),
  getDealById: vi.fn(),
  getDealByNumber: vi.fn(),
  createDeal: vi.fn(),
  createDealFromSpecification: vi.fn(),
  updateDeal: vi.fn(),
  deleteDeal: vi.fn(),
  getSpecifications: vi.fn(),
  getSpecificationById: vi.fn(),
  createSpecification: vi.fn(),
  updateSpecification: vi.fn(),
  deleteSpecification: vi.fn(),
  getDocumentAttachments: vi.fn(),
  createDocumentAttachment: vi.fn(),
  deleteDocumentAttachment: vi.fn(),
  getWaybills: vi.fn(),
  getWaybillById: vi.fn(),
  getWaybillDetails: vi.fn(),
  getLastCarrierData: vi.fn(),
  createWaybill: vi.fn(),
  updateWaybill: vi.fn(),
  closeWaybill: vi.fn(),
  deleteWaybill: vi.fn(),
  getDashboardStats: vi.fn(),
  getCounterpartyDocuments: vi.fn(),
}));

vi.mock("./db", () => dbMocks);

import { appRouter } from "./routers";

function createContext(): TrpcContext {
  return {
    user: {
      id: 0,
      openId: "test-admin",
      name: "test-admin",
      email: null,
      loginMethod: "password",
      role: "admin",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: () => {},
    } as unknown as TrpcContext["res"],
  };
}

describe("contracts API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("passes contract creation data with the selected counterparty link", async () => {
    const caller = appRouter.createCaller(createContext());
    dbMocks.getCounterpartyById.mockResolvedValue({ id: 7, businessRole: "seller" });
    dbMocks.createContract.mockResolvedValue({
      contract: { id: 42, number: "Д-42" },
      counterparty: { id: 7, name: "Продавец" },
    });

    const result = await caller.contracts.create({
      number: "Д-42",
      counterpartyId: 7,
      contractKind: "purchase",
      type: "framework",
      subject: "Поставка зерна",
      amount: "125000.50",
      currency: "RUB",
      status: "active",
    });

    expect(dbMocks.createContract).toHaveBeenCalledWith({
      number: "Д-42",
      counterpartyId: 7,
      contractKind: "purchase",
      type: "framework",
      subject: "Поставка зерна",
      amount: "125000.50",
      currency: "RUB",
      status: "active",
    });
    expect(result).toEqual({
      contract: { id: 42, number: "Д-42" },
      counterparty: { id: 7, name: "Продавец" },
    });
  });

  it("rejects contract creation without a counterparty", async () => {
    const caller = appRouter.createCaller(createContext());

    await expect(
      caller.contracts.create({
        number: "Д-43",
      counterpartyId: 0,
      contractKind: "purchase",
        type: "framework",
        currency: "RUB",
        status: "draft",
      }),
    ).rejects.toThrow();

    expect(dbMocks.createContract).not.toHaveBeenCalled();
  });
});

describe("deals API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a deal only with seller and buyer roles", async () => {
    const caller = appRouter.createCaller(createContext());
    dbMocks.getCounterpartyById
      .mockResolvedValueOnce({ id: 11, businessRole: "seller" })
      .mockResolvedValueOnce({ id: 12, businessRole: "buyer" });
    dbMocks.createDeal.mockResolvedValue({ id: 8, number: "СД-0008" });

    await caller.deals.create({
      number: "СД-0008",
      sellerId: 11,
      buyerId: 12,
      cargoName: "Пшеница",
      plannedVolume: "300",
      status: "planning",
      currency: "RUB",
    });

    expect(dbMocks.createDeal).toHaveBeenCalledWith({
      number: "СД-0008",
      sellerId: 11,
      buyerId: 12,
      cargoName: "Пшеница",
      plannedVolume: "300",
      status: "planning",
      currency: "RUB",
    });
  });

  it("rejects a buyer selected as the seller", async () => {
    const caller = appRouter.createCaller(createContext());
    dbMocks.getCounterpartyById.mockResolvedValue({ id: 11, businessRole: "buyer" });

    await expect(caller.deals.create({
      number: "СД-0009",
      sellerId: 11,
      buyerId: 12,
      cargoName: "Пшеница",
      status: "planning",
      currency: "RUB",
    })).rejects.toThrow("продавец");

    expect(dbMocks.createDeal).not.toHaveBeenCalled();
  });

  it("rejects deal creation if number already exists with friendly message", async () => {
    const caller = appRouter.createCaller(createContext());
    dbMocks.getDealByNumber.mockResolvedValueOnce({ id: 1, number: "СД-2026/537" });

    await expect(caller.deals.create({
      number: "СД-2026/537",
      sellerId: 11,
      buyerId: 12,
      cargoName: "Пшеница",
      status: "planning",
      currency: "RUB",
    })).rejects.toThrow("Сделка с номером «СД-2026/537» уже существует");

    expect(dbMocks.createDeal).not.toHaveBeenCalled();
  });

  it("supports multiple carrierIds in deal creation", async () => {
    const caller = appRouter.createCaller(createContext());
    dbMocks.getDealByNumber.mockResolvedValueOnce(undefined);
    dbMocks.getCounterpartyById
      .mockResolvedValueOnce({ id: 11, businessRole: "seller" })
      .mockResolvedValueOnce({ id: 12, businessRole: "buyer" })
      .mockResolvedValueOnce({ id: 21, businessRole: "carrier" })
      .mockResolvedValueOnce({ id: 22, businessRole: "carrier" });
    dbMocks.createDeal.mockResolvedValueOnce({ id: 9, number: "СД-0010" });

    await caller.deals.create({
      number: "СД-0010",
      sellerId: 11,
      buyerId: 12,
      carrierId: 21,
      carrierIds: [21, 22],
      cargoName: "Ячмень",
      status: "planning",
      currency: "RUB",
    });

    expect(dbMocks.createDeal).toHaveBeenCalledWith(
      expect.objectContaining({
        number: "СД-0010",
        carrierId: 21,
        carrierIds: "[21,22]",
      })
    );
  });

  it("creates a deal from a sale specification", async () => {
    const caller = appRouter.createCaller(createContext());
    dbMocks.createDealFromSpecification.mockResolvedValueOnce({
      id: 15,
      number: "СД-2026/05",
      saleSpecificationId: 500,
      buyerId: 12,
      sellerId: null,
    });

    const created = await caller.deals.createFromSpecification({ specificationId: 500 });

    expect(dbMocks.createDealFromSpecification).toHaveBeenCalledWith(500, undefined);
    expect(created).toMatchObject({ id: 15, saleSpecificationId: 500, sellerId: null });
  });

  it("maps duplicate/invalid specification errors when creating deal from spec", async () => {
    const caller = appRouter.createCaller(createContext());
    dbMocks.createDealFromSpecification.mockRejectedValueOnce(
      new Error("По этой спецификации уже создана сделка № СД-2026/05")
    );

    await expect(
      caller.deals.createFromSpecification({ specificationId: 500 })
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("document attachments API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("stores contract scan metadata and owner link", async () => {
    const caller = appRouter.createCaller(createContext());
    dbMocks.createDocumentAttachment.mockResolvedValue({
      id: 10,
      entityType: "contract",
      entityId: 7,
      documentKind: "contract_scan",
      fileName: "contract.pdf",
      contentType: "application/pdf",
      size: 2048,
      dataUrl: "data:application/pdf;base64,JVBERi0x",
    });

    await caller.attachments.create({
      entityType: "contract",
      entityId: 7,
      documentKind: "contract_scan",
      fileName: "contract.pdf",
      contentType: "application/pdf",
      size: 2048,
      dataUrl: "data:application/pdf;base64,JVBERi0x",
    });

    expect(dbMocks.createDocumentAttachment).toHaveBeenCalledWith({
      entityType: "contract",
      entityId: 7,
      documentKind: "contract_scan",
      fileName: "contract.pdf",
      contentType: "application/pdf",
      size: 2048,
      dataUrl: "data:application/pdf;base64,JVBERi0x",
    });
  });

  it("stores specification scan metadata and owner link", async () => {
    const caller = appRouter.createCaller(createContext());

    await caller.attachments.create({
      entityType: "contract",
      entityId: 7,
      documentKind: "specification_scan",
      specificationId: 12,
      fileName: "specification.png",
      contentType: "image/png",
      size: 4096,
      dataUrl: "data:image/png;base64,iVBORw0KGgo",
    });

    expect(dbMocks.createDocumentAttachment).toHaveBeenCalledWith({
      entityType: "contract",
      entityId: 7,
      documentKind: "specification_scan",
      specificationId: 12,
      fileName: "specification.png",
      contentType: "image/png",
      size: 4096,
      dataUrl: "data:image/png;base64,iVBORw0KGgo",
    });
  });

  it("keeps a specification scan in its parent contract", async () => {
    const caller = appRouter.createCaller(createContext());

    await caller.attachments.create({
      entityType: "contract",
      entityId: 19,
      documentKind: "specification_scan",
      specificationId: 21,
      fileName: "requisites.pdf",
      contentType: "application/pdf",
      size: 3072,
      dataUrl: "data:application/pdf;base64,JVBERi0x",
    });

    expect(dbMocks.createDocumentAttachment).toHaveBeenCalledWith({
      entityType: "contract",
      entityId: 19,
      documentKind: "specification_scan",
      specificationId: 21,
      fileName: "requisites.pdf",
      contentType: "application/pdf",
      size: 3072,
      dataUrl: "data:application/pdf;base64,JVBERi0x",
    });
  });

  it("stores a statutory document in the selected counterparty archive", async () => {
    const caller = appRouter.createCaller(createContext());

    await caller.attachments.create({
      entityType: "counterparty",
      entityId: 19,
      documentKind: "statutory_document",
      fileName: "egrul.pdf",
      contentType: "application/pdf",
      size: 3072,
      dataUrl: "data:application/pdf;base64,JVBERi0x",
    });

    expect(dbMocks.createDocumentAttachment).toHaveBeenCalledWith({
      entityType: "counterparty",
      entityId: 19,
      documentKind: "statutory_document",
      fileName: "egrul.pdf",
      contentType: "application/pdf",
      size: 3072,
      dataUrl: "data:application/pdf;base64,JVBERi0x",
    });
  });

  it("rejects oversized scan uploads before storage", async () => {
    const caller = appRouter.createCaller(createContext());

    await expect(
      caller.attachments.create({
        entityType: "contract",
        entityId: 7,
        fileName: "too-large.pdf",
        contentType: "application/pdf",
        size: 15 * 1024 * 1024 + 1,
        dataUrl: "data:application/pdf;base64,JVBERi0x",
      }),
    ).rejects.toThrow();

    expect(dbMocks.createDocumentAttachment).not.toHaveBeenCalled();
  });

  it("rejects attachments without a valid owner", async () => {
    const caller = appRouter.createCaller(createContext());

    await expect(
      caller.attachments.create({
        entityType: "contract",
        entityId: 0,
        fileName: "contract.pdf",
        contentType: "application/pdf",
        size: 2048,
        dataUrl: "data:application/pdf;base64,JVBERi0x",
      }),
    ).rejects.toThrow();

    expect(dbMocks.createDocumentAttachment).not.toHaveBeenCalled();
  });
});

describe("waybill formation validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects forming an incomplete draft with a visible error list", async () => {
    const caller = appRouter.createCaller(createContext());
    dbMocks.getWaybillById.mockResolvedValue({
      id: 1,
      number: "2026-001",
      contractId: null,
      specificationId: null,
      supplierName: "",
      buyerName: "Покупатель",
      carrierName: "",
      loadingAddress: "",
      unloadingAddress: "Элеватор",
      cargoName: "",
      quantity: null,
      driverName: "",
      tractorNumber: "",
      status: "draft",
    });

    await expect(caller.waybills.updateStatus({ id: 1, status: "in_transit" })).rejects.toThrow(
      /Нельзя сформировать ТТН/,
    );
    await expect(caller.waybills.updateStatus({ id: 1, status: "in_transit" })).rejects.toThrow(
      /выберите договор/,
    );

    expect(dbMocks.updateWaybill).not.toHaveBeenCalled();
  });

  it("allows forming a draft when required fields are present", async () => {
    const caller = appRouter.createCaller(createContext());
    dbMocks.getWaybillById.mockResolvedValue({
      id: 1,
      number: "2026-001",
      contractId: 3,
      specificationId: 5,
      supplierName: "Поставщик",
      buyerName: "Покупатель",
      carrierName: "Перевозчик",
      loadingAddress: "Склад поставщика",
      unloadingAddress: "Элеватор",
      cargoName: "Пшеница",
      quantity: "20.500",
      driverName: "Иванов И.И.",
      tractorNumber: "А123ВС777",
      status: "draft",
    });

    await caller.waybills.updateStatus({ id: 1, status: "in_transit" });

    expect(dbMocks.updateWaybill).toHaveBeenCalledWith(1, { status: "in_transit" });
  });

  it("allows cancelling a draft while checking that it was not already closed", async () => {
    const caller = appRouter.createCaller(createContext());

    await caller.waybills.updateStatus({ id: 1, status: "cancelled" });

    expect(dbMocks.getWaybillById).toHaveBeenCalledWith(1);
    expect(dbMocks.updateWaybill).toHaveBeenCalledWith(1, { status: "cancelled" });
  });

  it("closes a complete waybill with the actual delivery weight", async () => {
    const caller = appRouter.createCaller(createContext());
    dbMocks.getWaybillById.mockResolvedValue({
      id: 1,
      number: "2026-001",
      contractId: 3,
      specificationId: 5,
      supplierName: "Поставщик",
      buyerName: "Покупатель",
      carrierName: "Перевозчик",
      loadingAddress: "Склад поставщика",
      unloadingAddress: "Элеватор",
      cargoName: "Пшеница",
      quantity: "20.500",
      driverName: "Иванов И.И.",
      tractorNumber: "А123ВС777",
      status: "in_transit",
    });

    await caller.waybills.close({
      id: 1,
      dispatchedWeight: "20.500",
      receivedWeight: "20.450",
      closedAt: new Date("2026-08-03T00:00:00.000Z"),
      closureNotes: "Принято без замечаний",
    });

    expect(dbMocks.closeWaybill).toHaveBeenCalledWith(1, {
      id: 1,
      dispatchedWeight: "20.500",
      receivedWeight: "20.450",
      closedAt: new Date("2026-08-03T00:00:00.000Z"),
      closureNotes: "Принято без замечаний",
    });
  });

  it("rejects creating a waybill when specificationId is not a sale specification", async () => {
    const caller = appRouter.createCaller(createContext());
    dbMocks.getSpecificationById.mockResolvedValueOnce({
      specification: { id: 10, contractId: 1 },
      contract: { id: 1, contractKind: "purchase" },
    });

    await expect(
      caller.waybills.create({
        specificationId: 10,
        purchaseSpecificationId: 20,
        carrierName: "Перевозчик",
        cargoName: "Пшеница",
        currency: "RUB",
        status: "draft",
      })
    ).rejects.toThrow(/продажной спецификации/);

    expect(dbMocks.createWaybill).not.toHaveBeenCalled();
  });

  it("rejects creating a waybill when purchaseSpecificationId is not a purchase specification", async () => {
    const caller = appRouter.createCaller(createContext());
    dbMocks.getSpecificationById
      .mockResolvedValueOnce({
        specification: { id: 10, contractId: 1 },
        contract: { id: 1, contractKind: "sale" },
      })
      .mockResolvedValueOnce({
        specification: { id: 20, contractId: 2 },
        contract: { id: 2, contractKind: "sale" },
      });

    await expect(
      caller.waybills.create({
        specificationId: 10,
        purchaseSpecificationId: 20,
        carrierName: "Перевозчик",
        cargoName: "Пшеница",
        currency: "RUB",
        status: "draft",
      })
    ).rejects.toThrow(/договору закупки/);

    expect(dbMocks.createWaybill).not.toHaveBeenCalled();
  });

  it("creates a waybill stitching sale spec, purchase spec, and carrierTariff", async () => {
    const caller = appRouter.createCaller(createContext());
    dbMocks.getSpecificationById
      .mockResolvedValueOnce({
        specification: { id: 10, contractId: 1 },
        contract: { id: 1, contractKind: "sale" },
      })
      .mockResolvedValueOnce({
        specification: { id: 20, contractId: 2 },
        contract: { id: 2, contractKind: "purchase" },
      });
    dbMocks.createWaybill.mockResolvedValueOnce({
      id: 99,
      number: "2026-099",
      specificationId: 10,
      purchaseSpecificationId: 20,
      carrierTariff: "1550.00",
    });

    const result = await caller.waybills.create({
      specificationId: 10,
      purchaseSpecificationId: 20,
      carrierName: "ООО Перевозчик",
      carrierTariff: "1550",
      printBasisKind: "sale",
      cargoName: "Пшеница 3 класс",
      currency: "RUB",
      status: "draft",
    });

    expect(dbMocks.createWaybill).toHaveBeenCalledWith(
      expect.objectContaining({
        specificationId: 10,
        purchaseSpecificationId: 20,
        carrierTariff: "1550",
        printBasisKind: "sale",
      })
    );
    expect(result).toMatchObject({ id: 99, specificationId: 10, purchaseSpecificationId: 20 });
  });
});
