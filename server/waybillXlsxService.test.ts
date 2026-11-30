import zlib from "zlib";
import { describe, expect, it } from "vitest";
import type { Contract, Counterparty, Specification, Waybill } from "../drizzle/schema";
import { generateWaybillXlsx } from "./waybillXlsxService";

function readZipEntry(buffer: Buffer, entryName: string): string {
  const eocdOffset = (() => {
    const min = Math.max(0, buffer.length - 0xffff - 22);
    for (let i = buffer.length - 22; i >= min; i--) {
      if (buffer.readUInt32LE(i) === 0x06054b50) return i;
    }
    throw new Error("Central directory not found");
  })();
  const entryCount = buffer.readUInt16LE(eocdOffset + 10);
  let offset = buffer.readUInt32LE(eocdOffset + 16);

  for (let i = 0; i < entryCount; i++) {
    const compression = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString("utf8");

    if (name === entryName) {
      const localNameLength = buffer.readUInt16LE(localHeaderOffset + 26);
      const localExtraLength = buffer.readUInt16LE(localHeaderOffset + 28);
      const dataOffset = localHeaderOffset + 30 + localNameLength + localExtraLength;
      const data = buffer.subarray(dataOffset, dataOffset + compressedSize);
      return (compression === 8 ? zlib.inflateRawSync(data) : data).toString("utf8");
    }

    offset += 46 + nameLength + extraLength + commentLength;
  }

  throw new Error(`${entryName} not found`);
}

function cellText(sheetXml: string, cell: string): string {
  const match = sheetXml.match(new RegExp(`<c[^>]*\\sr="${cell}"[^>]*>[\\s\\S]*?<t>([\\s\\S]*?)<\\/t>[\\s\\S]*?<\\/c>`));
  return match?.[1] ?? "";
}

function rowIsHidden(sheetXml: string, row: number): boolean {
  return new RegExp(`<row[^>]*\\sr="${row}"[^>]*\\shidden="1"`).test(sheetXml);
}

describe("generateWaybillXlsx", () => {
  it("hides the supplier header block while keeping shipper data elsewhere", async () => {
    const supplier = {
      id: 1,
      name: "АгроНива Дон",
      inn: "6165224587",
      ogrn: "1186196043210",
      okpo: "42567891",
      legalAddress: "Ростовская обл., г. Ростов-на-Дону, ул. Береговая, д. 18",
      phone: "+7 (863) 245-18-40",
    } as Counterparty;
    const waybill = {
      number: "ТТН-014",
      supplierName: "АгроНива Дон",
      loadingAddress: "Ростовская обл., склад 1",
      waybillDate: new Date("2026-06-26T00:00:00.000Z"),
    } as Waybill;

    const xlsx = await generateWaybillXlsx({ waybill, supplier });
    const sheet1 = readZipEntry(xlsx, "xl/worksheets/sheet1.xml");

    expect(cellText(sheet1, "N6")).toBe("");
    expect(cellText(sheet1, "CS6")).toBe("");
    expect(cellText(sheet1, "A1")).toBe("");
    expect(rowIsHidden(sheet1, 1)).toBe(true);
    expect(rowIsHidden(sheet1, 2)).toBe(true);
    expect(rowIsHidden(sheet1, 6)).toBe(true);
    expect(rowIsHidden(sheet1, 7)).toBe(true);
    expect(rowIsHidden(sheet1, 8)).toBe(true);
    expect(cellText(sheet1, "L20")).toContain("АгроНива Дон");
  });

  it("escapes formula injection characters in spreadsheet values", async () => {
    const supplier = {
      id: 1,
      name: '=cmd|\'/C calc\'!A0',
    } as Counterparty;
    const waybill = {
      number: "+79990001122",
      supplierName: '=HYPERLINK("http://evil.com")',
      loadingAddress: "@warehouse",
      waybillDate: new Date("2026-06-26T00:00:00.000Z"),
    } as Waybill;

    const xlsx = await generateWaybillXlsx({ waybill, supplier });
    const sheet1 = readZipEntry(xlsx, "xl/worksheets/sheet1.xml");

    expect(cellText(sheet1, "L20")).toContain("&apos;=HYPERLINK");
  });

  it("keeps quantity, weight, price and total cells present but empty", async () => {
    const supplier = {
      id: 1,
      name: "АгроНива Дон",
    } as Counterparty;
    const waybill = {
      number: "ТТН-015",
      supplierName: "АгроНива Дон",
      packageType: "н/у",
      quantity: "700.000",
      grossWeight: "46.700",
      tareWeight: "7.300",
      netWeight: "39.400",
      pricePerUnit: "9500.00",
      waybillDate: new Date("2026-06-26T00:00:00.000Z"),
    } as Waybill;

    const xlsx = await generateWaybillXlsx({ waybill, supplier });
    const sheet1 = readZipEntry(xlsx, "xl/worksheets/sheet1.xml");

    for (const cell of ["AB45", "AS45", "BB45", "BK45", "BT45", "CJ45", "CA61"]) {
      expect(sheet1).toMatch(new RegExp(`<c[^>]*\\sr="${cell}"`));
      expect(cellText(sheet1, cell)).toBe("");
    }
    expect(cellText(sheet1, "U45")).toBe("н/у");
  });

  it("excludes internal carrierTariff from XLSX and respects printBasisKind in N65", async () => {
    const saleContract = {
      id: 1,
      number: "ДП-501",
      contractKind: "sale",
    } as Contract;
    const saleSpec = {
      id: 1,
      number: "СПП-501",
      contractId: 1,
    } as Specification;
    const purchaseContract = {
      id: 2,
      number: "ДЗ-502",
      contractKind: "purchase",
    } as Contract;
    const purchaseSpec = {
      id: 2,
      number: "СПЗ-502",
      contractId: 2,
    } as Specification;
    const waybill = {
      number: "ТТН-016",
      supplierName: "СХТП Восток",
      buyerName: "Экспорт Юг",
      carrierTariff: "2345.00",
      printBasisKind: "purchase",
      waybillDate: new Date("2026-06-26T00:00:00.000Z"),
    } as Waybill;

    const xlsx = await generateWaybillXlsx({
      waybill,
      contract: saleContract,
      specification: saleSpec,
      purchaseContract,
      purchaseSpecification: purchaseSpec,
    });
    const sheet1 = readZipEntry(xlsx, "xl/worksheets/sheet1.xml");
    const sheet2 = readZipEntry(xlsx, "xl/worksheets/sheet2.xml");

    expect(sheet1).not.toContain("2345");
    expect(sheet2).not.toContain("2345");
    expect(cellText(sheet1, "N65")).toContain("Договор № ДЗ-502");
    expect(cellText(sheet1, "N65")).toContain("Спецификация № СПЗ-502");
    expect(cellText(sheet1, "N65")).not.toContain("ДП-501");
  });
});
