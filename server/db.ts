import { and, desc, eq, inArray, isNull, like, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import path from "node:path";
import {
  InsertUser,
  users,
  counterparties,
  contracts,
  deals,
  specifications,
  documentAttachments,
  organizationProfiles,
  waybills,
  waybillCounter,
  recoveryAuditLog,
  type InsertCounterparty,
  type InsertContract,
  type InsertDeal,
  type InsertSpecification,
  type InsertDocumentAttachment,
  type InsertOrganizationProfile,
  type InsertWaybill,
} from "../drizzle/schema";
import { ENV } from "./_core/env";
import { resolveWaybillClosure, type WaybillClosureInput } from "./waybillClosure";
import { getWaybillEffectiveTonnage } from "../shared/dealEconomics";

let _db: ReturnType<typeof drizzle> | null = null;

export type RecoverableEntity = "counterparty" | "contract" | "deal" | "specification" | "waybill" | "attachment";

async function writeRecoveryAudit(
  input: {
    entityType: RecoverableEntity;
    entityId: number;
    action: "delete" | "restore";
    actor: string;
    snapshot: unknown;
  },
  tx?: any
) {
  const executor = tx || (await getDb());
  if (!executor) throw new Error("DB not available");
  await executor.insert(recoveryAuditLog).values({
    ...input,
    snapshot: JSON.stringify(input.snapshot),
  });
}

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function migrateDatabase() {
  const db = await getDb();
  if (!db) {
    throw new Error(
      "DATABASE_URL is required. Configure a persistent MySQL database before starting the app."
    );
  }

  const baseDir = import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname);
  const migrationsFolder = path.resolve(baseDir, "..", "drizzle");
  await migrate(db, { migrationsFolder });
}

// ─── Users ───────────────────────────────────────────────────────────────────

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;

  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};
  const textFields = ["name", "email", "loginMethod"] as const;
  type TextField = (typeof textFields)[number];
  const assignNullable = (field: TextField) => {
    const value = user[field];
    if (value === undefined) return;
    const normalized = value ?? null;
    values[field] = normalized;
    updateSet[field] = normalized;
  };
  textFields.forEach(assignNullable);
  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  }
  if (user.role !== undefined) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = "admin";
    updateSet.role = "admin";
  }
  if (!values.lastSignedIn) values.lastSignedIn = new Date();
  if (Object.keys(updateSet).length === 0) updateSet.lastSignedIn = new Date();
  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

// ─── Counterparties ──────────────────────────────────────────────────────────

export async function getCounterparties(search?: string) {
  const db = await getDb();
  if (!db) return [];
  if (search) {
    return db
      .select()
      .from(counterparties)
      .where(
        and(
          isNull(counterparties.deletedAt),
          or(
            like(counterparties.name, `%${search}%`),
            like(counterparties.inn, `%${search}%`),
            like(counterparties.shortName, `%${search}%`)
          )
        ),
      )
      .orderBy(desc(counterparties.createdAt));
  }
  return db.select().from(counterparties).where(isNull(counterparties.deletedAt)).orderBy(desc(counterparties.createdAt));
}

export async function getCounterpartyById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(counterparties).where(and(eq(counterparties.id, id), isNull(counterparties.deletedAt))).limit(1);
  return result[0];
}

export async function createCounterparty(data: InsertCounterparty) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const result = await db.insert(counterparties).values(data);
  const insertId = Number(result[0].insertId);
  return getCounterpartyById(insertId);
}

export async function updateCounterparty(id: number, data: Partial<InsertCounterparty>) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db.update(counterparties).set(data).where(and(eq(counterparties.id, id), isNull(counterparties.deletedAt)));
}

export async function deleteCounterparty(id: number, actor: string) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [record] = await db.select().from(counterparties).where(and(eq(counterparties.id, id), isNull(counterparties.deletedAt))).limit(1);
  if (!record) throw new Error("Контрагент не найден или уже удалён");
  await db.update(counterparties).set({ deletedAt: new Date() }).where(eq(counterparties.id, id));
  await writeRecoveryAudit({ entityType: "counterparty", entityId: id, action: "delete", actor, snapshot: record });
}

// ─── Contracts ───────────────────────────────────────────────────────────────

export async function getContracts(opts?: { search?: string; counterpartyId?: number; status?: string }) {
  const db = await getDb();
  if (!db) return [];
  const conditions = [];
  conditions.push(isNull(contracts.deletedAt));
  if (opts?.search) {
    conditions.push(like(contracts.number, `%${opts.search}%`));
  }
  if (opts?.counterpartyId) {
    conditions.push(eq(contracts.counterpartyId, opts.counterpartyId));
  }
  if (opts?.status) {
    conditions.push(sql`${contracts.status} = ${opts.status}`);
  }
  const query = db
    .select({
      contract: contracts,
      counterparty: {
        id: counterparties.id,
        name: counterparties.name,
        shortName: counterparties.shortName,
        inn: counterparties.inn,
      },
    })
    .from(contracts)
    .leftJoin(counterparties, eq(contracts.counterpartyId, counterparties.id))
    .orderBy(desc(contracts.createdAt));
  if (conditions.length > 0) {
    return query.where(and(...conditions));
  }
  return query;
}

export async function getContractById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db
    .select({
      contract: contracts,
      counterparty: counterparties,
    })
    .from(contracts)
    .leftJoin(counterparties, eq(contracts.counterpartyId, counterparties.id))
    .where(and(eq(contracts.id, id), isNull(contracts.deletedAt)))
    .limit(1);
  return result[0];
}

export async function createContract(data: InsertContract) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const result = await db.insert(contracts).values(data);
  const insertId = Number(result[0].insertId);
  return getContractById(insertId);
}

export async function updateContract(id: number, data: Partial<InsertContract>) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db.update(contracts).set(data).where(and(eq(contracts.id, id), isNull(contracts.deletedAt)));
}

export async function deleteContract(id: number, actor: string) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [record] = await db.select().from(contracts).where(and(eq(contracts.id, id), isNull(contracts.deletedAt))).limit(1);
  if (!record) throw new Error("Договор не найден или уже удалён");
  await db.update(contracts).set({ deletedAt: new Date() }).where(eq(contracts.id, id));
  await writeRecoveryAudit({ entityType: "contract", entityId: id, action: "delete", actor, snapshot: record });
}

// ─── Deals ──────────────────────────────────────────────────────────────────

export async function getDeals(opts?: { status?: string }) {
  const db = await getDb();
  if (!db) return [];
  if (opts?.status) {
    return db.select().from(deals).where(and(isNull(deals.deletedAt), sql`${deals.status} = ${opts.status}`)).orderBy(desc(deals.createdAt));
  }
  return db.select().from(deals).where(isNull(deals.deletedAt)).orderBy(desc(deals.createdAt));
}

export async function getDealById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(deals).where(and(eq(deals.id, id), isNull(deals.deletedAt))).limit(1);
  return result[0];
}

export async function getDealByNumber(number: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(deals).where(and(eq(deals.number, number), isNull(deals.deletedAt))).limit(1);
  return result[0];
}

export async function getDealBySaleSpecificationId(saleSpecificationId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db
    .select()
    .from(deals)
    .where(and(eq(deals.saleSpecificationId, saleSpecificationId), isNull(deals.deletedAt)))
    .limit(1);
  return result[0];
}

export async function getNextDealNumberFromDb(): Promise<string> {
  const existing = await getDeals();
  const year = new Date().getFullYear();
  const prefix = `СД-${year}/`;
  let maxSeq = 0;

  for (const d of existing) {
    if (!d.number || !d.number.startsWith(prefix)) continue;
    const parsed = parseInt(d.number.slice(prefix.length), 10);
    if (!Number.isNaN(parsed) && parsed > maxSeq) {
      maxSeq = parsed;
    }
  }

  const nextVal = maxSeq + 1;
  const suffix = nextVal < 10 ? `0${nextVal}` : String(nextVal);
  return `${prefix}${suffix}`;
}

export async function createDealFromSpecification(specificationId: number, customNumber?: string) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");

  const specData = await getSpecificationById(specificationId);
  if (!specData) {
    throw new Error("Спецификация не найдена");
  }
  if (specData.contract?.contractKind !== "sale") {
    throw new Error("Сделку можно сформировать только из продажной спецификации (договор реализации)");
  }

  const spec = specData.specification;
  if (spec.dealId) {
    const existingByLink = await getDealById(spec.dealId);
    if (existingByLink) {
      throw new Error(`По этой спецификации уже создана сделка № ${existingByLink.number}`);
    }
  }
  const existingBySaleSpec = await getDealBySaleSpecificationId(spec.id);
  if (existingBySaleSpec) {
    if (spec.dealId !== existingBySaleSpec.id) {
      await updateSpecification(spec.id, { dealId: existingBySaleSpec.id });
    }
    throw new Error(`По этой спецификации уже создана сделка № ${existingBySaleSpec.number}`);
  }

  const number = customNumber?.trim() || (await getNextDealNumberFromDb());
  const duplicate = await getDealByNumber(number);
  if (duplicate) {
    throw new Error(`Сделка с номером «${number}» уже существует`);
  }

  const created = await createDeal({
    number,
    saleSpecificationId: spec.id,
    buyerId: spec.counterpartyId,
    sellerId: null,
    cargoName: spec.cargoName || specData.contract?.subject || "Зерно",
    plannedVolume: spec.volumeTotal ?? undefined,
    salePrice: spec.pricePerUnit ?? undefined,
    currency: spec.currency ?? "RUB",
    startDate: spec.startDate ?? undefined,
    endDate: spec.endDate ?? undefined,
    status: "active",
  });

  if (!created) throw new Error("Не удалось создать сделку");

  await db
    .update(specifications)
    .set({ dealId: created.id })
    .where(eq(specifications.id, spec.id));

  await syncDealFromWaybills(spec.id);
  return getDealById(created.id);
}

export async function syncDealById(dealId: number) {
  const db = await getDb();
  if (!db) return;

  const deal = await getDealById(dealId);
  if (!deal) return;

  // Gather all non-deleted specifications linked to this deal (via dealId or legacy saleSpecificationId)
  const linkedConditions = deal.saleSpecificationId
    ? or(eq(specifications.dealId, deal.id), eq(specifications.id, deal.saleSpecificationId))
    : eq(specifications.dealId, deal.id);

  const dealSpecRows = await db
    .select({
      specification: specifications,
      contract: contracts,
    })
    .from(specifications)
    .leftJoin(contracts, eq(specifications.contractId, contracts.id))
    .where(and(linkedConditions, isNull(specifications.deletedAt)));

  const allSaleSpecs = dealSpecRows
    .filter((row) => row.contract?.contractKind === "sale")
    .map((row) => row.specification);

  const allPurchaseSpecs = dealSpecRows
    .filter((row) => row.contract?.contractKind === "purchase")
    .map((row) => row.specification);

  const allSaleSpecIds = allSaleSpecs.map((s) => s.id);
  const effectiveSaleSpecIds =
    allSaleSpecIds.length > 0
      ? allSaleSpecIds
      : deal.saleSpecificationId
        ? [deal.saleSpecificationId]
        : [];

  const linkedWaybills =
    effectiveSaleSpecIds.length > 0
      ? await db
          .select()
          .from(waybills)
          .where(
            and(
              inArray(waybills.specificationId, effectiveSaleSpecIds),
              isNull(waybills.deletedAt),
              sql`${waybills.status} != 'cancelled'`,
            ),
          )
      : [];

  const sellerIdsSet = new Set<number>();
  const carrierIdsSet = new Set<number>();
  const purchaseSpecIdsSet = new Set<number>();

  for (const p of allPurchaseSpecs) {
    if (p.counterpartyId) sellerIdsSet.add(p.counterpartyId);
  }

  for (const wb of linkedWaybills) {
    if (wb.supplierId) sellerIdsSet.add(wb.supplierId);
    if (wb.carrierId) carrierIdsSet.add(wb.carrierId);
    if (wb.purchaseSpecificationId) purchaseSpecIdsSet.add(wb.purchaseSpecificationId);
  }

  let weightedPriceSum = 0;
  let totalTonnage = 0;
  let simplePriceSum = 0;
  let simplePriceCount = 0;

  const purchaseSpecsMap = new Map<number, Awaited<ReturnType<typeof getSpecificationById>>>();
  for (const pSpecId of Array.from(purchaseSpecIdsSet)) {
    const pSpec = await getSpecificationById(pSpecId);
    if (pSpec) {
      purchaseSpecsMap.set(pSpecId, pSpec);
      if (pSpec.specification.counterpartyId) {
        sellerIdsSet.add(pSpec.specification.counterpartyId);
      }
      if (!pSpec.specification.dealId) {
        await db
          .update(specifications)
          .set({ dealId: deal.id })
          .where(eq(specifications.id, pSpecId));
      }
    }
  }

  for (const wb of linkedWaybills) {
    const pSpec = wb.purchaseSpecificationId ? purchaseSpecsMap.get(wb.purchaseSpecificationId) : undefined;
    const pPrice = Number(pSpec?.specification.pricePerUnit ?? 0);
    if (Number.isFinite(pPrice) && pPrice > 0) {
      const tons = getWaybillEffectiveTonnage(wb);
      if (tons > 0) {
        weightedPriceSum += tons * pPrice;
        totalTonnage += tons;
      }
      simplePriceSum += pPrice;
      simplePriceCount += 1;
    }
  }

  let avgPurchasePrice =
    totalTonnage > 0
      ? weightedPriceSum / totalTonnage
      : simplePriceCount > 0
        ? simplePriceSum / simplePriceCount
        : 0;

  if (avgPurchasePrice === 0 && allPurchaseSpecs.length > 0) {
    let pVol = 0;
    let pCost = 0;
    let pSimpleSum = 0;
    let pSimpleCount = 0;
    for (const p of allPurchaseSpecs) {
      const vol = Number(p.volumeTotal ?? 0);
      const price = Number(p.pricePerUnit ?? 0);
      if (Number.isFinite(vol) && vol > 0 && Number.isFinite(price) && price > 0) {
        pVol += vol;
        pCost += vol * price;
      }
      if (Number.isFinite(price) && price > 0) {
        pSimpleSum += price;
        pSimpleCount += 1;
      }
    }
    avgPurchasePrice =
      pVol > 0 && pCost > 0
        ? pCost / pVol
        : pSimpleCount > 0
          ? pSimpleSum / pSimpleCount
          : 0;
  }

  const sellerIdsArr = Array.from(sellerIdsSet);
  const carrierIdsArr = Array.from(carrierIdsSet);

  // Aggregate cargoName, plannedVolume, and weighted salePrice across all linked sale specs + purchase specs
  const cropNames: string[] = [];
  const seenCrops = new Set<string>();
  let totalSaleVolume = 0;
  let totalSaleRevenue = 0;
  let nonZeroSalePriceSum = 0;
  let nonZeroSalePriceCount = 0;

  for (const s of allSaleSpecs) {
    const crop = s.cargoName?.trim();
    if (crop && !seenCrops.has(crop.toLowerCase())) {
      seenCrops.add(crop.toLowerCase());
      cropNames.push(crop);
    }
    const vol = Number(s.volumeTotal ?? 0);
    const price = Number(s.pricePerUnit ?? 0);
    if (Number.isFinite(vol) && vol > 0) {
      totalSaleVolume += vol;
      if (Number.isFinite(price) && price > 0) {
        totalSaleRevenue += vol * price;
      }
    }
    if (Number.isFinite(price) && price > 0) {
      nonZeroSalePriceSum += price;
      nonZeroSalePriceCount += 1;
    }
  }

  for (const p of allPurchaseSpecs) {
    const crop = p.cargoName?.trim();
    if (crop && !seenCrops.has(crop.toLowerCase())) {
      seenCrops.add(crop.toLowerCase());
      cropNames.push(crop);
    }
  }

  const aggregatedSalePrice =
    totalSaleVolume > 0 && totalSaleRevenue > 0
      ? totalSaleRevenue / totalSaleVolume
      : nonZeroSalePriceCount > 0
        ? nonZeroSalePriceSum / nonZeroSalePriceCount
        : 0;

  const nextSaleSpecId =
    deal.saleSpecificationId && allSaleSpecIds.includes(deal.saleSpecificationId)
      ? deal.saleSpecificationId
      : allSaleSpecIds[0] ?? null;

  const updateFields: Partial<InsertDeal> = {
    saleSpecificationId: nextSaleSpecId,
    sellerId: sellerIdsArr[0] ?? deal.sellerId ?? null,
    sellerIds: sellerIdsArr.length > 0 ? JSON.stringify(sellerIdsArr) : deal.sellerIds ?? null,
    carrierId: carrierIdsArr[0] ?? deal.carrierId ?? null,
    carrierIds: carrierIdsArr.length > 0 ? JSON.stringify(carrierIdsArr) : deal.carrierIds ?? null,
    purchasePrice: avgPurchasePrice > 0 ? avgPurchasePrice.toFixed(2) : deal.purchasePrice ?? null,
  };

  if (cropNames.length > 0) {
    updateFields.cargoName = cropNames.join(", ").slice(0, 512);
  }
  if (totalSaleVolume > 0) {
    updateFields.plannedVolume = totalSaleVolume.toFixed(3);
  }
  if (aggregatedSalePrice > 0) {
    updateFields.salePrice = aggregatedSalePrice.toFixed(2);
  }

  await db.update(deals).set(updateFields).where(eq(deals.id, deal.id));
}

export async function syncDealFromWaybills(saleSpecificationId: number) {
  const db = await getDb();
  if (!db) return;

  const specData = await getSpecificationById(saleSpecificationId);
  if (!specData) return;

  const deal =
    (specData.specification.dealId ? await getDealById(specData.specification.dealId) : undefined) ??
    (await getDealBySaleSpecificationId(saleSpecificationId));
  if (!deal) return;

  await syncDealById(deal.id);
}

export async function attachSpecificationToDeal(dealId: number, specificationId: number) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");

  const deal = await getDealById(dealId);
  if (!deal) throw new Error("Сделка не найдена");

  const specData = await getSpecificationById(specificationId);
  if (!specData) throw new Error("Спецификация не найдена");

  const spec = specData.specification;
  const contractKind = specData.contract?.contractKind;

  if (spec.dealId && spec.dealId !== dealId) {
    const otherDeal = await getDealById(spec.dealId);
    if (otherDeal) {
      throw new Error(`Спецификация № ${spec.number} уже привязана к сделке № ${otherDeal.number}`);
    }
  }

  if (contractKind === "sale" && spec.counterpartyId !== deal.buyerId) {
    throw new Error("Продажная спецификация относится к другому покупателю");
  }

  await db
    .update(specifications)
    .set({ dealId })
    .where(eq(specifications.id, specificationId));

  if (!deal.saleSpecificationId && contractKind === "sale") {
    await db
      .update(deals)
      .set({ saleSpecificationId: specificationId })
      .where(eq(deals.id, dealId));
  }

  await syncDealById(dealId);
  return getDealById(dealId);
}

export async function detachSpecificationFromDeal(dealId: number, specificationId: number) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");

  const deal = await getDealById(dealId);
  if (!deal) throw new Error("Сделка не найдена");

  const specData = await getSpecificationById(specificationId);
  if (!specData) throw new Error("Спецификация не найдена");

  await db
    .update(specifications)
    .set({ dealId: null })
    .where(and(eq(specifications.id, specificationId), eq(specifications.dealId, dealId)));

  if (deal.saleSpecificationId === specificationId) {
    const remainingSaleRows = await db
      .select({ id: specifications.id })
      .from(specifications)
      .leftJoin(contracts, eq(specifications.contractId, contracts.id))
      .where(
        and(
          eq(specifications.dealId, dealId),
          isNull(specifications.deletedAt),
          eq(contracts.contractKind, "sale"),
        ),
      );
    await db
      .update(deals)
      .set({ saleSpecificationId: remainingSaleRows[0]?.id ?? null })
      .where(eq(deals.id, dealId));
  }

  await syncDealById(dealId);
  return getDealById(dealId);
}

export async function createDeal(data: InsertDeal) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  try {
    const result = await db.insert(deals).values(data);
    return getDealById(Number(result[0].insertId));
  } catch (error: any) {
    if (error?.code === "ER_DUP_ENTRY" || error?.cause?.code === "ER_DUP_ENTRY") {
      throw new Error(`Сделка с номером «${data.number}» уже существует. Пожалуйста, укажите другой номер.`);
    }
    throw error;
  }
}

export async function updateDeal(id: number, data: Partial<InsertDeal>) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db.update(deals).set(data).where(and(eq(deals.id, id), isNull(deals.deletedAt)));
  return getDealById(id);
}

export async function deleteDeal(id: number, actor: string) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [record] = await db.select().from(deals).where(and(eq(deals.id, id), isNull(deals.deletedAt))).limit(1);
  if (!record) throw new Error("Сделка не найдена или уже удалена");
  await db.update(deals).set({ deletedAt: new Date() }).where(eq(deals.id, id));
  await writeRecoveryAudit({ entityType: "deal", entityId: id, action: "delete", actor, snapshot: record });
}

// ─── Specifications ──────────────────────────────────────────────────────────

export async function getSpecifications(opts?: {
  search?: string;
  dealId?: number;
  contractId?: number;
  counterpartyId?: number;
  status?: string;
}) {
  const db = await getDb();
  if (!db) return [];
  const conditions = [];
  conditions.push(isNull(specifications.deletedAt));
  if (opts?.search) conditions.push(like(specifications.number, `%${opts.search}%`));
  if (opts?.dealId) conditions.push(eq(specifications.dealId, opts.dealId));
  if (opts?.contractId) conditions.push(eq(specifications.contractId, opts.contractId));
  if (opts?.counterpartyId) conditions.push(eq(specifications.counterpartyId, opts.counterpartyId));
  if (opts?.status) conditions.push(sql`${specifications.status} = ${opts.status}`);

  const query = db
    .select({
      specification: specifications,
      counterparty: {
        id: counterparties.id,
        name: counterparties.name,
        shortName: counterparties.shortName,
        businessRole: counterparties.businessRole,
      },
      contract: {
        id: contracts.id,
        number: contracts.number,
        contractKind: contracts.contractKind,
      },
    })
    .from(specifications)
    .leftJoin(counterparties, eq(specifications.counterpartyId, counterparties.id))
    .leftJoin(contracts, eq(specifications.contractId, contracts.id))
    .orderBy(desc(specifications.createdAt));

  if (conditions.length > 0) return query.where(and(...conditions));
  return query;
}

export async function getSpecificationById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db
    .select({
      specification: specifications,
      counterparty: counterparties,
      contract: contracts,
    })
    .from(specifications)
    .leftJoin(counterparties, eq(specifications.counterpartyId, counterparties.id))
    .leftJoin(contracts, eq(specifications.contractId, contracts.id))
    .where(and(eq(specifications.id, id), isNull(specifications.deletedAt)))
    .limit(1);
  return result[0];
}

export async function createSpecification(data: InsertSpecification) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const result = await db.insert(specifications).values(data);
  const insertId = Number(result[0].insertId);
  return getSpecificationById(insertId);
}

export async function updateSpecification(id: number, data: Partial<InsertSpecification>) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db.update(specifications).set(data).where(and(eq(specifications.id, id), isNull(specifications.deletedAt)));

  const updated = await getSpecificationById(id);
  if (!updated) return;

  if (updated.contract?.contractKind === "sale") {
    const deal =
      (updated.specification.dealId ? await getDealById(updated.specification.dealId) : undefined) ??
      (await getDealBySaleSpecificationId(id));
    if (deal) {
      await db
        .update(deals)
        .set({
          cargoName: updated.specification.cargoName || deal.cargoName,
          plannedVolume: updated.specification.volumeTotal ?? deal.plannedVolume,
          salePrice: updated.specification.pricePerUnit ?? deal.salePrice,
        })
        .where(eq(deals.id, deal.id));
    }
  } else if (updated.contract?.contractKind === "purchase") {
    const affectedWaybills = await db
      .select({ specificationId: waybills.specificationId })
      .from(waybills)
      .where(and(eq(waybills.purchaseSpecificationId, id), isNull(waybills.deletedAt)));
    const saleSpecIds = new Set(
      affectedWaybills.map((w) => w.specificationId).filter((v): v is number => typeof v === "number" && v > 0)
    );
    for (const sId of Array.from(saleSpecIds)) {
      await syncDealFromWaybills(sId);
    }
  }
}

export async function deleteSpecification(id: number, actor: string) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [record] = await db.select().from(specifications).where(and(eq(specifications.id, id), isNull(specifications.deletedAt))).limit(1);
  if (!record) throw new Error("Спецификация не найдена или уже удалена");
  await db.update(specifications).set({ deletedAt: new Date() }).where(eq(specifications.id, id));
  await writeRecoveryAudit({ entityType: "specification", entityId: id, action: "delete", actor, snapshot: record });
}

// ─── Document scan attachments ──────────────────────────────────────────────

export type AttachmentEntityType = "contract" | "specification" | "counterparty" | "organization";
export type AttachmentDocumentKind = "contract_scan" | "specification_scan" | "statutory_document" | "other";

export async function getDocumentAttachments(
  entityType: AttachmentEntityType,
  entityId: number,
  filters?: { documentKind?: AttachmentDocumentKind; specificationId?: number },
) {
  const db = await getDb();
  if (!db) return [];
  const conditions = [
    eq(documentAttachments.entityType, entityType),
    eq(documentAttachments.entityId, entityId),
    isNull(documentAttachments.deletedAt),
  ];
  if (filters?.documentKind) conditions.push(eq(documentAttachments.documentKind, filters.documentKind));
  if (filters?.specificationId) conditions.push(eq(documentAttachments.specificationId, filters.specificationId));
  return db
    .select({
      id: documentAttachments.id,
      entityType: documentAttachments.entityType,
      entityId: documentAttachments.entityId,
      documentKind: documentAttachments.documentKind,
      specificationId: documentAttachments.specificationId,
      fileName: documentAttachments.fileName,
      contentType: documentAttachments.contentType,
      size: documentAttachments.size,
      storageKey: documentAttachments.storageKey,
      dataUrl: sql<string | null>`NULL`,
      createdAt: documentAttachments.createdAt,
      updatedAt: documentAttachments.updatedAt,
      deletedAt: documentAttachments.deletedAt,
    })
    .from(documentAttachments)
    .where(and(...conditions))
    .orderBy(desc(documentAttachments.createdAt));
}

export async function getDocumentAttachmentById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(documentAttachments).where(and(eq(documentAttachments.id, id), isNull(documentAttachments.deletedAt))).limit(1);
  return result[0];
}

// ─── Own organization ───────────────────────────────────────────────────────

export async function getOrganizationProfile() {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(organizationProfiles).orderBy(organizationProfiles.id).limit(1);
  return result[0];
}

export async function upsertOrganizationProfile(data: Omit<InsertOrganizationProfile, "id" | "createdAt" | "updatedAt">) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const existing = await getOrganizationProfile();
  if (existing) {
    await db.update(organizationProfiles).set(data).where(eq(organizationProfiles.id, existing.id));
    return getOrganizationProfile();
  }
  await db.insert(organizationProfiles).values(data);
  return getOrganizationProfile();
}

export async function createDocumentAttachment(data: InsertDocumentAttachment) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db.insert(documentAttachments).values(data);
  const result = await db
    .select()
    .from(documentAttachments)
    .where(and(eq(documentAttachments.entityType, data.entityType), eq(documentAttachments.entityId, data.entityId)))
    .orderBy(desc(documentAttachments.createdAt))
    .limit(1);
  return result[0];
}

export async function deleteDocumentAttachment(id: number, actor: string) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [record] = await db.select().from(documentAttachments).where(and(eq(documentAttachments.id, id), isNull(documentAttachments.deletedAt))).limit(1);
  if (!record) throw new Error("Файл не найден или уже удалён");
  await db.update(documentAttachments).set({ deletedAt: new Date() }).where(eq(documentAttachments.id, id));
  await writeRecoveryAudit({ entityType: "attachment", entityId: id, action: "delete", actor, snapshot: record });
  return { success: true } as const;
}

// ─── Waybills ────────────────────────────────────────────────────────────────

export async function getNextWaybillNumber(tx?: any): Promise<string> {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const year = new Date().getFullYear();

  const allocate = async (executor: any) => {
    await executor
      .insert(waybillCounter)
      .values({ year, lastNumber: 1 })
      .onDuplicateKeyUpdate({
        set: { lastNumber: sql`${waybillCounter.lastNumber} + 1` },
      });

    const [counter] = await executor
      .select()
      .from(waybillCounter)
      .where(eq(waybillCounter.year, year))
      .limit(1);

    if (!counter) throw new Error("Failed to allocate waybill number");
    return `${year}-${String(counter.lastNumber).padStart(3, "0")}`;
  };

  if (tx) {
    return allocate(tx);
  }
  return db.transaction(async (innerTx) => allocate(innerTx));
}

export async function getWaybills(opts?: {
  search?: string;
  status?: string;
  specificationId?: number;
  purchaseSpecificationId?: number;
  counterpartyId?: number;
}) {
  const db = await getDb();
  if (!db) return [];
  const conditions = [];
  conditions.push(isNull(waybills.deletedAt));
  if (opts?.search) {
    conditions.push(
      or(
        like(waybills.number, `%${opts.search}%`),
        like(waybills.supplierName, `%${opts.search}%`),
        like(waybills.buyerName, `%${opts.search}%`),
        like(waybills.carrierName, `%${opts.search}%`)
      )
    );
  }
  if (opts?.status) conditions.push(sql`${waybills.status} = ${opts.status}`);
  if (opts?.specificationId) {
    conditions.push(
      or(
        eq(waybills.specificationId, opts.specificationId),
        eq(waybills.purchaseSpecificationId, opts.specificationId)
      )
    );
  }
  if (opts?.purchaseSpecificationId) {
    conditions.push(eq(waybills.purchaseSpecificationId, opts.purchaseSpecificationId));
  }
  if (opts?.counterpartyId) {
    conditions.push(
      or(
        eq(waybills.supplierId, opts.counterpartyId),
        eq(waybills.buyerId, opts.counterpartyId),
        eq(waybills.carrierId, opts.counterpartyId),
        eq(waybills.vehicleOwnerId, opts.counterpartyId),
        eq(waybills.payerId, opts.counterpartyId)
      )
    );
  }

  const query = db.select().from(waybills).orderBy(desc(waybills.createdAt));
  if (conditions.length > 0) return query.where(and(...conditions));
  return query;
}

export async function getWaybillById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(waybills).where(and(eq(waybills.id, id), isNull(waybills.deletedAt))).limit(1);
  return result[0];
}

export async function getWaybillDetails(id: number) {
  const waybill = await getWaybillById(id);
  if (!waybill) return undefined;

  const db = await getDb();
  const [
    specificationData,
    contractData,
    purchaseSpecificationData,
    purchaseContractData,
    supplier,
    buyer,
    carrier,
    vehicleOwner,
    payer,
    carriageContractRows,
  ] = await Promise.all([
    waybill.specificationId ? getSpecificationById(waybill.specificationId) : undefined,
    waybill.contractId ? getContractById(waybill.contractId) : undefined,
    waybill.purchaseSpecificationId ? getSpecificationById(waybill.purchaseSpecificationId) : undefined,
    waybill.purchaseContractId ? getContractById(waybill.purchaseContractId) : undefined,
    waybill.supplierId ? getCounterpartyById(waybill.supplierId) : undefined,
    waybill.buyerId ? getCounterpartyById(waybill.buyerId) : undefined,
    waybill.carrierId ? getCounterpartyById(waybill.carrierId) : undefined,
    waybill.vehicleOwnerId ? getCounterpartyById(waybill.vehicleOwnerId) : undefined,
    waybill.payerId ? getCounterpartyById(waybill.payerId) : undefined,
    waybill.carrierId && db
      ? db
          .select()
          .from(contracts)
          .where(
            and(
              eq(contracts.counterpartyId, waybill.carrierId),
              eq(contracts.contractKind, "carriage"),
              isNull(contracts.deletedAt)
            )
          )
          .orderBy(desc(contracts.createdAt))
          .limit(1)
      : Promise.resolve([]),
  ]);

  return {
    waybill,
    specification: specificationData?.specification ?? null,
    contract: contractData?.contract ?? specificationData?.contract ?? null,
    purchaseSpecification: purchaseSpecificationData?.specification ?? null,
    purchaseContract: purchaseContractData?.contract ?? purchaseSpecificationData?.contract ?? null,
    carriageContract: carriageContractRows[0] ?? null,
    supplier: supplier ?? null,
    buyer: buyer ?? null,
    carrier: carrier ?? null,
    vehicleOwner: vehicleOwner ?? null,
    payer: payer ?? null,
  };
}

export async function getLastCarrierData(carrierId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const [last] = await db
    .select({
      driverName: waybills.driverName,
      vehicleMake: waybills.vehicleMake,
      tractorNumber: waybills.tractorNumber,
      trailerNumber: waybills.trailerNumber,
      vehicleOwnerId: waybills.vehicleOwnerId,
      vehicleOwnerName: waybills.vehicleOwnerName,
      carrierTariff: waybills.carrierTariff,
    })
    .from(waybills)
    .where(and(eq(waybills.carrierId, carrierId), isNull(waybills.deletedAt)))
    .orderBy(desc(waybills.createdAt))
    .limit(1);
  return last ?? null;
}

function preferredAddress(party: Awaited<ReturnType<typeof getCounterpartyById>>) {
  return party?.actualAddress ?? party?.legalAddress ?? undefined;
}

async function hydrateWaybillData(data: Partial<InsertWaybill>) {
  const hydrated: Partial<InsertWaybill> = { ...data };

  if (hydrated.specificationId) {
    const specData = await getSpecificationById(hydrated.specificationId);
    if (!specData) throw new Error("Specification not found");
    const spec = specData.specification;
    const specParty = specData.counterparty;
    const isSaleSpec = specData.contract?.contractKind === "sale";

    if (hydrated.contractId && hydrated.contractId !== spec.contractId) {
      throw new Error("Specification does not belong to the selected contract");
    }
    hydrated.contractId ??= spec.contractId;

    if (isSaleSpec) {
      hydrated.buyerId ??= specParty?.id ?? spec.counterpartyId;
      hydrated.buyerName ??= specParty?.shortName ?? specParty?.name ?? undefined;
      hydrated.unloadingAddress ??= spec.unloadingAddress ?? preferredAddress(specParty ?? undefined);
      if (spec.loadingAddress && !hydrated.loadingAddress) {
        hydrated.loadingAddress = spec.loadingAddress;
      }
    } else {
      hydrated.supplierId ??= specParty?.id ?? spec.counterpartyId;
      hydrated.supplierName ??= specParty?.shortName ?? specParty?.name ?? undefined;
      hydrated.loadingAddress ??=
        spec.loadingAddress ?? specParty?.loadingAddress ?? preferredAddress(specParty ?? undefined);
      hydrated.unloadingAddress ??= spec.unloadingAddress ?? undefined;
    }

    hydrated.cargoName ??= spec.cargoName ?? undefined;
    hydrated.pricePerUnit ??= spec.pricePerUnit ?? undefined;
    hydrated.currency ??= spec.currency ?? "RUB";
  }

  if (hydrated.purchaseSpecificationId) {
    const pSpecData = await getSpecificationById(hydrated.purchaseSpecificationId);
    if (!pSpecData) throw new Error("Purchase specification not found");
    const pSpec = pSpecData.specification;
    const pSupplier = pSpecData.counterparty;

    if (hydrated.purchaseContractId && hydrated.purchaseContractId !== pSpec.contractId) {
      throw new Error("Purchase specification does not belong to the selected purchase contract");
    }
    hydrated.purchaseContractId ??= pSpec.contractId;
    hydrated.supplierId ??= pSupplier?.id ?? pSpec.counterpartyId;
    hydrated.supplierName ??= pSupplier?.shortName ?? pSupplier?.name ?? undefined;
    hydrated.loadingAddress ??=
      pSpec.loadingAddress ?? pSupplier?.loadingAddress ?? preferredAddress(pSupplier ?? undefined);
    hydrated.cargoName ??= pSpec.cargoName ?? undefined;
  }

  if (hydrated.contractId && !(await getContractById(hydrated.contractId))) {
    throw new Error("Contract not found");
  }
  if (hydrated.purchaseContractId && !(await getContractById(hydrated.purchaseContractId))) {
    throw new Error("Purchase contract not found");
  }

  const [supplier, buyer, carrier, vehicleOwner, payer] = await Promise.all([
    hydrated.supplierId ? getCounterpartyById(hydrated.supplierId) : undefined,
    hydrated.buyerId ? getCounterpartyById(hydrated.buyerId) : undefined,
    hydrated.carrierId ? getCounterpartyById(hydrated.carrierId) : undefined,
    hydrated.vehicleOwnerId ? getCounterpartyById(hydrated.vehicleOwnerId) : undefined,
    hydrated.payerId ? getCounterpartyById(hydrated.payerId) : undefined,
  ]);

  hydrated.supplierName ??= supplier?.shortName ?? supplier?.name ?? undefined;
  hydrated.loadingAddress ??= supplier?.loadingAddress ?? preferredAddress(supplier);
  hydrated.buyerName ??= buyer?.shortName ?? buyer?.name ?? undefined;
  hydrated.unloadingAddress ??= preferredAddress(buyer);
  hydrated.carrierName ??= carrier?.shortName ?? carrier?.name ?? undefined;

  if (!hydrated.vehicleOwnerId && carrier) {
    hydrated.vehicleOwnerId = carrier.id;
    hydrated.vehicleOwnerName = carrier.shortName ?? carrier.name;
  } else {
    hydrated.vehicleOwnerName ??= vehicleOwner?.shortName ?? vehicleOwner?.name ?? undefined;
  }

  if (!hydrated.payerId && buyer) {
    hydrated.payerId = buyer.id;
    hydrated.payerName = buyer.shortName ?? buyer.name;
  } else {
    hydrated.payerName ??= payer?.shortName ?? payer?.name ?? undefined;
  }

  if (hydrated.grossWeight && hydrated.tareWeight && !hydrated.netWeight) {
    const gross = Number(hydrated.grossWeight);
    const tare = Number(hydrated.tareWeight);
    if (Number.isFinite(gross) && Number.isFinite(tare)) {
      if (gross < tare) throw new Error("Gross weight cannot be less than tare weight");
      hydrated.netWeight = (gross - tare).toFixed(3);
    }
  }

  return hydrated;
}

export async function syncSpecificationShippedVolume(tx: any, specificationId: number) {
  const [total] = await tx
    .select({ total: sql<string>`coalesce(sum(${waybills.dispatchedWeight}), 0)` })
    .from(waybills)
    .where(
      and(
        or(
          eq(waybills.specificationId, specificationId),
          eq(waybills.purchaseSpecificationId, specificationId)
        ),
        eq(waybills.status, "delivered"),
        isNull(waybills.deletedAt)
      )
    );

  await tx
    .update(specifications)
    .set({ volumeShipped: String(total?.total ?? "0") })
    .where(eq(specifications.id, specificationId));
}

export async function createWaybill(data: Omit<InsertWaybill, "number">) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const hydrated = await hydrateWaybillData(data);

  const createdRow = await db.transaction(async (tx) => {
    const number = await getNextWaybillNumber(tx);
    await tx.insert(waybills).values({ ...hydrated, number });
    const created = await tx
      .select()
      .from(waybills)
      .where(and(eq(waybills.number, number), isNull(waybills.deletedAt)))
      .limit(1);

    if (created[0]?.status === "delivered") {
      if (created[0].specificationId) {
        await syncSpecificationShippedVolume(tx, created[0].specificationId);
      }
      if (created[0].purchaseSpecificationId) {
        await syncSpecificationShippedVolume(tx, created[0].purchaseSpecificationId);
      }
    }
    return created[0];
  });

  if (createdRow?.specificationId) {
    await syncDealFromWaybills(createdRow.specificationId);
  }

  return createdRow;
}

export async function updateWaybill(id: number, data: Partial<InsertWaybill>) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const hydrated = await hydrateWaybillData(data);

  const affectedSaleSpecIds = new Set<number>();

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(waybills)
      .where(and(eq(waybills.id, id), isNull(waybills.deletedAt)))
      .limit(1);

    if (!existing) return;

    await tx.update(waybills).set(hydrated).where(and(eq(waybills.id, id), isNull(waybills.deletedAt)));

    const oldSpecId = existing.specificationId;
    const newSpecId = hydrated.specificationId !== undefined ? hydrated.specificationId : oldSpecId;
    const oldPurchaseSpecId = existing.purchaseSpecificationId;
    const newPurchaseSpecId =
      hydrated.purchaseSpecificationId !== undefined ? hydrated.purchaseSpecificationId : oldPurchaseSpecId;

    if (oldSpecId) affectedSaleSpecIds.add(oldSpecId);
    if (newSpecId) affectedSaleSpecIds.add(newSpecId);

    const wasDelivered = existing.status === "delivered";
    const isDelivered = hydrated.status !== undefined ? hydrated.status === "delivered" : wasDelivered;

    if (wasDelivered || isDelivered) {
      const specsToSync = new Set<number>();
      if (oldSpecId) specsToSync.add(oldSpecId);
      if (newSpecId) specsToSync.add(newSpecId);
      if (oldPurchaseSpecId) specsToSync.add(oldPurchaseSpecId);
      if (newPurchaseSpecId) specsToSync.add(newPurchaseSpecId);
      for (const specId of Array.from(specsToSync)) {
        await syncSpecificationShippedVolume(tx, specId);
      }
    }
  });

  for (const specId of Array.from(affectedSaleSpecIds)) {
    await syncDealFromWaybills(specId);
  }
}

export async function closeWaybill(
  id: number,
  data: WaybillClosureInput & { closedAt?: Date; closureNotes?: string }
) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");

  const [waybill] = await db.select().from(waybills).where(and(eq(waybills.id, id), isNull(waybills.deletedAt))).limit(1);
  if (!waybill) throw new Error("Waybill not found");
  if (waybill.status === "cancelled") throw new Error("Нельзя закрыть отменённую ТТН");

  const closure = resolveWaybillClosure(data);
  const closedAt = data.closedAt ?? new Date();

  await db.transaction(async (tx) => {
    await tx
      .update(waybills)
      .set({
        ...closure,
        closedAt,
        closureNotes: data.closureNotes?.trim() || null,
        status: "delivered",
      })
      .where(eq(waybills.id, id));

    if (waybill.specificationId) {
      await syncSpecificationShippedVolume(tx, waybill.specificationId);
    }
    if (waybill.purchaseSpecificationId) {
      await syncSpecificationShippedVolume(tx, waybill.purchaseSpecificationId);
    }
  });

  if (waybill.specificationId) {
    await syncDealFromWaybills(waybill.specificationId);
  }

  return getWaybillById(id);
}

export async function deleteWaybill(id: number, actor: string) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [waybill] = await db.select().from(waybills).where(and(eq(waybills.id, id), isNull(waybills.deletedAt))).limit(1);
  if (!waybill) throw new Error("Накладная не найдена или уже удалена");
  await db.transaction(async (tx) => {
    await tx.update(waybills).set({ deletedAt: new Date() }).where(eq(waybills.id, id));

    if (waybill?.status === "delivered") {
      if (waybill.specificationId) {
        await syncSpecificationShippedVolume(tx, waybill.specificationId);
      }
      if (waybill.purchaseSpecificationId) {
        await syncSpecificationShippedVolume(tx, waybill.purchaseSpecificationId);
      }
    }
  });
  if (waybill.specificationId) {
    await syncDealFromWaybills(waybill.specificationId);
  }
  await writeRecoveryAudit({ entityType: "waybill", entityId: id, action: "delete", actor, snapshot: waybill });
}

export async function getDeletedRecords() {
  const db = await getDb();
  if (!db) return [];
  const [cp, ct, dl, sp, wb, at] = await Promise.all([
    db.select().from(counterparties).where(sql`${counterparties.deletedAt} is not null`),
    db.select().from(contracts).where(sql`${contracts.deletedAt} is not null`),
    db.select().from(deals).where(sql`${deals.deletedAt} is not null`),
    db.select().from(specifications).where(sql`${specifications.deletedAt} is not null`),
    db.select().from(waybills).where(sql`${waybills.deletedAt} is not null`),
    db.select().from(documentAttachments).where(sql`${documentAttachments.deletedAt} is not null`),
  ]);
  return [
    ...cp.map((record) => ({ entityType: "counterparty" as const, id: record.id, label: record.shortName ?? record.name, deletedAt: record.deletedAt! })),
    ...ct.map((record) => ({ entityType: "contract" as const, id: record.id, label: `Договор ${record.number}`, deletedAt: record.deletedAt! })),
    ...dl.map((record) => ({ entityType: "deal" as const, id: record.id, label: `Сделка ${record.number}`, deletedAt: record.deletedAt! })),
    ...sp.map((record) => ({ entityType: "specification" as const, id: record.id, label: `Спецификация ${record.number}`, deletedAt: record.deletedAt! })),
    ...wb.map((record) => ({ entityType: "waybill" as const, id: record.id, label: `ТТН ${record.number}`, deletedAt: record.deletedAt! })),
    ...at.map((record) => ({ entityType: "attachment" as const, id: record.id, label: `Файл ${record.fileName}`, deletedAt: record.deletedAt! })),
  ].sort((a, b) => b.deletedAt.getTime() - a.deletedAt.getTime());
}

export async function restoreDeletedRecord(entityType: RecoverableEntity, id: number, actor: string) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");

  return db.transaction(async (tx) => {
    let record: Record<string, unknown> | undefined;
    let restoredWaybill: Awaited<ReturnType<typeof getWaybillById>> | undefined;

    if (entityType === "counterparty") {
      [record] = await tx.select().from(counterparties).where(eq(counterparties.id, id)).limit(1);
      if (record?.deletedAt) await tx.update(counterparties).set({ deletedAt: null }).where(eq(counterparties.id, id));
    } else if (entityType === "contract") {
      [record] = await tx.select().from(contracts).where(eq(contracts.id, id)).limit(1);
      if (record?.deletedAt) await tx.update(contracts).set({ deletedAt: null }).where(eq(contracts.id, id));
    } else if (entityType === "deal") {
      [record] = await tx.select().from(deals).where(eq(deals.id, id)).limit(1);
      if (record?.deletedAt) await tx.update(deals).set({ deletedAt: null }).where(eq(deals.id, id));
    } else if (entityType === "specification") {
      [record] = await tx.select().from(specifications).where(eq(specifications.id, id)).limit(1);
      if (record?.deletedAt) await tx.update(specifications).set({ deletedAt: null }).where(eq(specifications.id, id));
    } else if (entityType === "attachment") {
      [record] = await tx.select().from(documentAttachments).where(eq(documentAttachments.id, id)).limit(1);
      if (record?.deletedAt) await tx.update(documentAttachments).set({ deletedAt: null }).where(eq(documentAttachments.id, id));
    } else {
      [restoredWaybill] = await tx.select().from(waybills).where(eq(waybills.id, id)).limit(1);
      record = restoredWaybill;
      if (restoredWaybill?.deletedAt) await tx.update(waybills).set({ deletedAt: null }).where(eq(waybills.id, id));
    }
    if (!record || !("deletedAt" in record) || !record.deletedAt) throw new Error("Запись не найдена в корзине");

    if (entityType === "waybill" && restoredWaybill?.status === "delivered") {
      if (restoredWaybill.specificationId) {
        await syncSpecificationShippedVolume(tx, restoredWaybill.specificationId);
      }
      if (restoredWaybill.purchaseSpecificationId) {
        await syncSpecificationShippedVolume(tx, restoredWaybill.purchaseSpecificationId);
      }
    }
    await writeRecoveryAudit({ entityType, entityId: id, action: "restore", actor, snapshot: record }, tx);
    return { restoredSaleSpecId: entityType === "waybill" ? restoredWaybill?.specificationId : undefined };
  }).then(async (res) => {
    if (res.restoredSaleSpecId) {
      await syncDealFromWaybills(res.restoredSaleSpecId);
    }
    return { success: true } as const;
  });
}

// ─── Stats for dashboard ─────────────────────────────────────────────────────

export async function getDashboardStats() {
  const db = await getDb();
  if (!db) return { counterparties: 0, contracts: 0, specifications: 0, waybills: 0 };
  const [cp, ct, sp, wb] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(counterparties).where(isNull(counterparties.deletedAt)),
    db.select({ count: sql<number>`count(*)` }).from(contracts).where(isNull(contracts.deletedAt)),
    db.select({ count: sql<number>`count(*)` }).from(specifications).where(isNull(specifications.deletedAt)),
    db.select({ count: sql<number>`count(*)` }).from(waybills).where(isNull(waybills.deletedAt)),
  ]);
  return {
    counterparties: Number(cp[0]?.count ?? 0),
    contracts: Number(ct[0]?.count ?? 0),
    specifications: Number(sp[0]?.count ?? 0),
    waybills: Number(wb[0]?.count ?? 0),
  };
}

// ─── Documents linked to a counterparty ──────────────────────────────────────

export async function getCounterpartyDocuments(counterpartyId: number) {
  const db = await getDb();
  if (!db) return { contracts: [], specifications: [], waybills: [] };
  const [cList, sList] = await Promise.all([
    db.select().from(contracts).where(and(eq(contracts.counterpartyId, counterpartyId), isNull(contracts.deletedAt))).orderBy(desc(contracts.createdAt)),
    db.select().from(specifications).where(and(eq(specifications.counterpartyId, counterpartyId), isNull(specifications.deletedAt))).orderBy(desc(specifications.createdAt)),
  ]);
  const wList = await db
    .select()
    .from(waybills)
    .where(
      and(
        isNull(waybills.deletedAt),
        or(
          eq(waybills.supplierId, counterpartyId),
          eq(waybills.buyerId, counterpartyId),
          eq(waybills.carrierId, counterpartyId),
          eq(waybills.vehicleOwnerId, counterpartyId),
          eq(waybills.payerId, counterpartyId)
        )
      )
    )
    .orderBy(desc(waybills.createdAt));
  return { contracts: cList, specifications: sList, waybills: wList };
}
