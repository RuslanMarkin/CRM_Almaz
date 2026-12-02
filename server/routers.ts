import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  ATTACHMENT_DOCUMENT_KIND_VALUES,
  ATTACHMENT_ENTITY_TYPE_VALUES,
  CONTRACT_KIND_LABELS,
  CONTRACT_KIND_VALUES,
  CONTRACT_STATUS_VALUES,
  CONTRACT_TYPE_VALUES,
  COOKIE_NAME,
  COUNTERPARTY_ROLE_LABELS,
  COUNTERPARTY_ROLE_VALUES,
  COUNTERPARTY_TYPE_VALUES,
  DEAL_STATUS_VALUES,
  DEFAULT_CURRENCY,
  DEFAULT_WEIGHT_UNIT,
  MAX_ATTACHMENT_CONTENT_TYPE_LENGTH,
  MAX_ATTACHMENT_FILENAME_LENGTH,
  MAX_ATTACHMENT_SIZE_BYTES,
  PRINT_BASIS_KIND_VALUES,
  RECOVERABLE_ENTITY_VALUES,
  SPECIFICATION_STATUS_VALUES,
  WAYBILL_STATUS_VALUES,
} from "@shared/const";
import { counterpartyStatusInputSchema } from "@shared/counterpartyStatus";
import { counterpartyVatInputSchema } from "@shared/counterpartyVat";
import { SERVER_CONFIG } from "./_core/config";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { anonymousProcedure, publicProcedure, router } from "./_core/trpc";
import { createSessionToken, SESSION_MAX_AGE_MS, verifyAdminCredentials } from "./_core/passwordAuth";
import {
  getCounterparties,
  getCounterpartyById,
  createCounterparty,
  updateCounterparty,
  deleteCounterparty,
  getContracts,
  getContractById,
  createContract,
  updateContract,
  deleteContract,
  getDeals,
  getDealById,
  getDealByNumber,
  createDeal,
  createDealFromSpecification,
  attachSpecificationToDeal,
  detachSpecificationFromDeal,
  updateDeal,
  deleteDeal,
  getSpecifications,
  getSpecificationById,
  createSpecification,
  updateSpecification,
  deleteSpecification,
  getDocumentAttachments,
  getDocumentAttachmentById,
  createDocumentAttachment,
  deleteDocumentAttachment,
  getOrganizationProfile,
  upsertOrganizationProfile,
  getWaybills,
  getWaybillById,
  getWaybillDetails,
  getLastCarrierData,
  createWaybill,
  updateWaybill,
  closeWaybill,
  deleteWaybill,
  getDeletedRecords,
  restoreDeletedRecord,
  getDashboardStats,
  getCounterpartyDocuments,
} from "./db";
import { deleteAttachmentObject, uploadAttachment, usesS3AttachmentStorage } from "./attachmentStorage";
import { isDaDataConfigured, lookupBankByBik } from "./bankLookupService";
import { lookupPartyByInn } from "./partyLookupService";

const loginFailures = new Map<string, { count: number; startedAt: number; blockedUntil?: number }>();

function pruneExpiredLoginFailures(now: number) {
  const windowMs = SERVER_CONFIG.auth.loginRateLimitWindowMs;
  if (loginFailures.size < SERVER_CONFIG.auth.loginRateLimitMaxTrackedIps) return;
  loginFailures.forEach((attempt, trackedIp) => {
    const expired = now - attempt.startedAt > windowMs && (!attempt.blockedUntil || attempt.blockedUntil <= now);
    if (expired) {
      loginFailures.delete(trackedIp);
    }
  });
}

function isLoginBlocked(ip: string): boolean {
  const attempt = loginFailures.get(ip);
  if (!attempt) return false;
  const now = Date.now();
  if (attempt.blockedUntil && attempt.blockedUntil > now) return true;
  if (now - attempt.startedAt > SERVER_CONFIG.auth.loginRateLimitWindowMs) loginFailures.delete(ip);
  return false;
}

function recordFailedLogin(ip: string) {
  const now = Date.now();
  const windowMs = SERVER_CONFIG.auth.loginRateLimitWindowMs;
  pruneExpiredLoginFailures(now);
  const existing = loginFailures.get(ip);
  const attempt = !existing || now - existing.startedAt > windowMs
    ? { count: 1, startedAt: now }
    : { ...existing, count: existing.count + 1 };
  if (attempt.count >= SERVER_CONFIG.auth.loginMaxFailedAttempts) attempt.blockedUntil = now + windowMs;
  loginFailures.set(ip, attempt);
}

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const counterpartyInput = z.object({
  name: z.string().min(1),
  shortName: z.string().optional(),
  type: z.enum(COUNTERPARTY_TYPE_VALUES).default("legal"),
  businessRole: z.enum(COUNTERPARTY_ROLE_VALUES),
  vatType: counterpartyVatInputSchema,
  status: counterpartyStatusInputSchema,
  region: z.string().optional(),
  profile: z.string().optional(),
  inn: z.string().optional(),
  ogrn: z.string().optional(),
  kpp: z.string().optional(),
  okpo: z.string().optional(),
  legalAddress: z.string().optional(),
  postalAddress: z.string().optional(),
  actualAddress: z.string().optional(),
  loadingAddress: z.string().optional(),
  representativeName: z.string().optional(),
  representativePosition: z.string().optional(),
  authorityBasis: z.string().optional(),
  bankName: z.string().optional(),
  bankBik: z.string().optional(),
  bankAccount: z.string().optional(),
  corrAccount: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  notes: z.string().optional(),
});

const contractInput = z.object({
  number: z.string().min(1),
  counterpartyId: z.number().int().positive(),
  contractKind: z.enum(CONTRACT_KIND_VALUES),
  type: z.enum(CONTRACT_TYPE_VALUES).default("framework"),
  subject: z.string().optional(),
  startDate: z.date().optional(),
  endDate: z.date().optional(),
  amount: z.string().optional(),
  currency: z.string().default(DEFAULT_CURRENCY),
  status: z.enum(CONTRACT_STATUS_VALUES).default("draft"),
  notes: z.string().optional(),
});

const specificationInput = z.object({
  number: z.string().min(1),
  dealId: z.number().int().positive().nullable().optional(),
  contractId: z.number().int().positive(),
  counterpartyId: z.number().int().positive(),
  loadingAddress: z.string().optional(),
  unloadingAddress: z.string().optional(),
  cargoName: z.string().optional(),
  pricePerUnit: z.string().optional(),
  unit: z.string().default(DEFAULT_WEIGHT_UNIT),
  currency: z.string().default(DEFAULT_CURRENCY),
  volumeTotal: z.string().optional(),
  volumeShipped: z.string().optional(),
  startDate: z.date().optional(),
  endDate: z.date().optional(),
  status: z.enum(SPECIFICATION_STATUS_VALUES).default("draft"),
  notes: z.string().optional(),
  vatRate: z.string().optional(),
});

const dealInput = z.object({
  number: z.string().trim().min(1),
  saleSpecificationId: z.number().int().positive().nullable().optional(),
  sellerId: z.number().int().positive().nullable().optional(),
  sellerIds: z.array(z.number().int().positive()).optional(),
  buyerId: z.number().int().positive(),
  carrierId: z.number().int().positive().nullable().optional(),
  carrierIds: z.array(z.number().int().positive()).optional(),
  cargoName: z.string().trim().min(1),
  cargoGrade: z.string().optional(),
  plannedVolume: z.string().optional(),
  purchasePrice: z.string().optional(),
  salePrice: z.string().optional(),
  currency: z.string().default(DEFAULT_CURRENCY),
  startDate: z.date().optional(),
  endDate: z.date().optional(),
  status: z.enum(DEAL_STATUS_VALUES).default("planning"),
  notes: z.string().optional(),
});

const waybillInput = z.object({
  specificationId: z.number().int().positive().optional(),
  contractId: z.number().int().positive().optional(),
  purchaseSpecificationId: z.number().int().positive().nullable().optional(),
  purchaseContractId: z.number().int().positive().nullable().optional(),
  supplierId: z.number().int().positive().optional(),
  supplierName: z.string().optional(),
  loadingAddress: z.string().optional(),
  buyerId: z.number().int().positive().optional(),
  buyerName: z.string().optional(),
  unloadingAddress: z.string().optional(),
  carrierId: z.number().int().positive().optional(),
  carrierName: z.string().optional(),
  carrierTariff: z.string().optional(),
  printBasisKind: z.enum(PRINT_BASIS_KIND_VALUES).optional(),
  vehicleOwnerId: z.number().int().positive().optional(),
  vehicleOwnerName: z.string().optional(),
  payerId: z.number().int().positive().optional(),
  payerName: z.string().optional(),
  driverName: z.string().optional(),
  vehicleMake: z.string().optional(),
  tractorNumber: z.string().optional(),
  trailerNumber: z.string().optional(),
  tripSheetNumber: z.string().optional(),
  routeNumber: z.string().optional(),
  garageNumber: z.string().optional(),
  grossWeight: z.string().optional(),
  tareWeight: z.string().optional(),
  netWeight: z.string().optional(),
  cargoName: z.string().optional(),
  cargoGrade: z.string().optional(),
  impurityPercent: z.string().optional(),
  moisturePercent: z.string().optional(),
  packageType: z.string().optional(),
  quantity: z.string().optional(),
  cargoClass: z.string().optional(),
  pricePerUnit: z.string().optional(),
  currency: z.string().default(DEFAULT_CURRENCY),
  status: z.enum(WAYBILL_STATUS_VALUES).default("draft"),
  waybillDate: z.date().optional(),
  declarationInfo: z.string().optional(),
  notes: z.string().optional(),
});

const waybillCreateInput = waybillInput.extend({
  specificationId: z.number().int().positive("ТТН можно создать только из продажной спецификации"),
  purchaseSpecificationId: z.number().int().positive("Выберите закупочную спецификацию (СХТП)"),
  carrierName: z.string().trim().min(1),
  cargoName: z.string().trim().min(1),
});

const waybillClosureInput = z.object({
  id: z.number().int().positive(),
  dispatchedWeight: z.string().optional(),
  receivedWeight: z.string().optional(),
  closedAt: z.date().optional(),
  closureNotes: z.string().max(5000).optional(),
});

const attachmentEntityType = z.enum(ATTACHMENT_ENTITY_TYPE_VALUES);
const attachmentDocumentKind = z.enum(ATTACHMENT_DOCUMENT_KIND_VALUES);
const attachmentInput = z.object({
  entityType: attachmentEntityType,
  entityId: z.number().int().positive(),
  documentKind: attachmentDocumentKind.default("other"),
  specificationId: z.number().int().positive().optional(),
  fileName: z.string().trim().min(1).max(MAX_ATTACHMENT_FILENAME_LENGTH),
  contentType: z.string().trim().min(1).max(MAX_ATTACHMENT_CONTENT_TYPE_LENGTH),
  size: z.number().int().positive().max(MAX_ATTACHMENT_SIZE_BYTES),
  dataUrl: z.string().min(1),
});

const organizationProfileInput = z.object({
  name: z.string().trim().min(1),
  shortName: z.string().optional(),
  inn: z.string().optional(),
  ogrn: z.string().optional(),
  kpp: z.string().optional(),
  legalAddress: z.string().optional(),
  postalAddress: z.string().optional(),
  representativeName: z.string().optional(),
  representativePosition: z.string().optional(),
  authorityBasis: z.string().optional(),
  bankName: z.string().optional(),
  bankBik: z.string().optional(),
  bankAccount: z.string().optional(),
  corrAccount: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
});

type WaybillRecord = NonNullable<Awaited<ReturnType<typeof getWaybillById>>>;

function hasText(value: unknown) {
  return typeof value === "string" && value.trim().length > 0;
}

function hasPositiveNumber(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed > 0;
}

const requiredRoleByContractKind = {
  purchase: "seller",
  sale: "buyer",
  carriage: "carrier",
} as const;

async function assertCounterpartyMatchesContractKind(
  counterpartyId: number,
  contractKind: keyof typeof requiredRoleByContractKind,
) {
  const counterparty = await getCounterpartyById(counterpartyId);
  if (!counterparty) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Контрагент не найден" });
  }
  const expectedRole = requiredRoleByContractKind[contractKind];
  if (counterparty.businessRole !== expectedRole) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Для договора «${CONTRACT_KIND_LABELS[contractKind]}» выберите контрагента с ролью «${COUNTERPARTY_ROLE_LABELS[expectedRole]}»`,
    });
  }
}

async function assertDealParties(input: {
  sellerId?: number | null;
  sellerIds?: number[] | null;
  buyerId: number;
  carrierId?: number | null;
  carrierIds?: number[] | null;
}) {
  const allSellerIds = new Set<number>();
  if (input.sellerId) allSellerIds.add(input.sellerId);
  if (input.sellerIds) {
    for (const sid of input.sellerIds) {
      if (sid) allSellerIds.add(sid);
    }
  }

  const allCarrierIds = new Set<number>();
  if (input.carrierId) allCarrierIds.add(input.carrierId);
  if (input.carrierIds) {
    for (const cid of input.carrierIds) {
      if (cid) allCarrierIds.add(cid);
    }
  }

  const parties = [
    ...Array.from(allSellerIds).map((id) => ({ id, role: "seller" as const, label: COUNTERPARTY_ROLE_LABELS.seller })),
    { id: input.buyerId, role: "buyer" as const, label: COUNTERPARTY_ROLE_LABELS.buyer },
    ...Array.from(allCarrierIds).map((id) => ({ id, role: "carrier" as const, label: COUNTERPARTY_ROLE_LABELS.carrier })),
  ];

  for (const party of parties) {
    const counterparty = await getCounterpartyById(party.id);
    if (!counterparty) throw new TRPCError({ code: "NOT_FOUND", message: "Контрагент не найден" });
    if (counterparty.businessRole !== party.role) {
      throw new TRPCError({ code: "BAD_REQUEST", message: `Для сделки выберите контрагента с ролью «${party.label}»` });
    }
  }
}

function collectWaybillFormationErrors(waybill: WaybillRecord) {
  const errors: string[] = [];

  if (!waybill.contractId) errors.push("выберите договор");
  if (!waybill.specificationId) errors.push("выберите спецификацию");
  if (!hasText(waybill.supplierName)) errors.push("укажите поставщика / грузоотправителя");
  if (!hasText(waybill.buyerName)) errors.push("укажите грузополучателя");
  if (!hasText(waybill.carrierName)) errors.push("укажите перевозчика");
  if (!hasText(waybill.loadingAddress)) errors.push("укажите адрес погрузки");
  if (!hasText(waybill.unloadingAddress)) errors.push("укажите адрес разгрузки");
  if (!hasText(waybill.cargoName)) errors.push("укажите наименование груза");
  if (!hasPositiveNumber(waybill.quantity) && !hasPositiveNumber(waybill.netWeight)) errors.push("укажите вес груза (нетто)");
  if (!hasText(waybill.driverName)) errors.push("укажите водителя");
  if (!hasText(waybill.tractorNumber)) errors.push("укажите номер тягача");

  return errors;
}

async function assertWaybillCanBeFormed(id: number) {
  const waybill = await getWaybillById(id);
  if (!waybill) {
    throw new TRPCError({ code: "NOT_FOUND", message: "ТТН не найдена" });
  }

  const errors = collectWaybillFormationErrors(waybill);
  if (errors.length > 0) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Нельзя сформировать ТТН:\n- ${errors.join("\n- ")}`,
    });
  }
}

async function runSoftDelete(operation: () => Promise<unknown>, fallbackMessage: string) {
  try {
    await operation();
    return { success: true } as const;
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    const message = error instanceof Error ? error.message : fallbackMessage;
    const isNotFound = /не найден|не найдена/i.test(message);
    throw new TRPCError({
      code: isNotFound ? "NOT_FOUND" : "INTERNAL_SERVER_ERROR",
      message,
    });
  }
}

// ─── Router ──────────────────────────────────────────────────────────────────

export const appRouter = router({
  system: systemRouter,

  auth: router({
    me: anonymousProcedure.query((opts) => opts.ctx.user),
    login: anonymousProcedure
      .input(z.object({ username: z.string().trim().min(1).max(128), password: z.string().min(1).max(1024) }))
      .mutation(async ({ ctx, input }) => {
        const ip = ctx.req.ip || "unknown";
        if (isLoginBlocked(ip)) {
          throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Слишком много попыток входа. Повторите через 15 минут" });
        }
        if (!(await verifyAdminCredentials(input.username, input.password))) {
          recordFailedLogin(ip);
          throw new TRPCError({ code: "UNAUTHORIZED", message: "Неверный логин или пароль" });
        }
        loginFailures.delete(ip);
        const cookieOptions = getSessionCookieOptions(ctx.req);
        ctx.res.cookie(COOKIE_NAME, await createSessionToken(input.username), {
          ...cookieOptions,
          maxAge: SESSION_MAX_AGE_MS,
        });
        return { success: true } as const;
      }),
    logout: anonymousProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),

  dashboard: router({
    stats: publicProcedure.query(() => getDashboardStats()),
  }),

  organization: router({
    get: publicProcedure.query(() => getOrganizationProfile()),
    upsert: publicProcedure
      .input(organizationProfileInput)
      .mutation(({ input }) => upsertOrganizationProfile(input)),
  }),

  // ─── Counterparties ───────────────────────────────────────────────────────
  counterparties: router({
    list: publicProcedure
      .input(z.object({ search: z.string().optional() }).optional())
      .query(({ input }) => getCounterparties(input?.search)),

    getById: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(({ input }) => getCounterpartyById(input.id)),

    getDocuments: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(({ input }) => getCounterpartyDocuments(input.id)),

    create: publicProcedure
      .input(counterpartyInput)
      .mutation(({ input }) => createCounterparty(input)),

    update: publicProcedure
      .input(z.object({ id: z.number(), data: counterpartyInput.partial() }))
      .mutation(({ input }) => updateCounterparty(input.id, input.data)),

    delete: publicProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(({ input, ctx }) =>
        runSoftDelete(() => deleteCounterparty(input.id, ctx.user.name), "Не удалось удалить контрагента")
      ),
  }),

  // ─── Contracts ────────────────────────────────────────────────────────────
  contracts: router({
    list: publicProcedure
      .input(
        z
          .object({
            search: z.string().optional(),
            counterpartyId: z.number().optional(),
            status: z.string().optional(),
          })
          .optional()
      )
      .query(({ input }) => getContracts(input)),

    getById: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(({ input }) => getContractById(input.id)),

    create: publicProcedure
      .input(contractInput)
      .mutation(async ({ input }) => {
        await assertCounterpartyMatchesContractKind(input.counterpartyId, input.contractKind);
        return createContract(input);
      }),

    update: publicProcedure
      .input(z.object({ id: z.number(), data: contractInput.partial() }))
      .mutation(async ({ input }) => {
        if (input.data.counterpartyId || input.data.contractKind) {
          const existing = await getContractById(input.id);
          if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Договор не найден" });
          const contractKind = input.data.contractKind ?? existing.contract.contractKind;
          if (contractKind) {
            await assertCounterpartyMatchesContractKind(
              input.data.counterpartyId ?? existing.contract.counterpartyId,
              contractKind,
            );
          }
        }
        return updateContract(input.id, input.data);
      }),

    updateStatus: publicProcedure
      .input(
        z.object({
          id: z.number(),
          status: z.enum(CONTRACT_STATUS_VALUES),
        })
      )
      .mutation(({ input }) => updateContract(input.id, { status: input.status })),

    delete: publicProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(({ input, ctx }) =>
        runSoftDelete(() => deleteContract(input.id, ctx.user.name), "Не удалось удалить договор")
      ),
  }),

  // ─── Deals ────────────────────────────────────────────────────────────────
  deals: router({
    list: publicProcedure
      .input(z.object({ status: z.string().optional() }).optional())
      .query(({ input }) => getDeals(input)),

    getById: publicProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .query(({ input }) => getDealById(input.id)),

    createFromSpecification: publicProcedure
      .input(
        z.object({
          specificationId: z.number().int().positive(),
          number: z.string().trim().optional(),
        })
      )
      .mutation(async ({ input }) => {
        try {
          return await createDealFromSpecification(input.specificationId, input.number);
        } catch (error) {
          const msg = error instanceof Error ? error.message : "Не удалось сформировать сделку";
          const code = msg.includes("не найдена")
            ? "NOT_FOUND"
            : msg.includes("уже создана") || msg.includes("уже существует")
              ? "CONFLICT"
              : "BAD_REQUEST";
          throw new TRPCError({ code, message: msg });
        }
      }),

    attachSpecification: publicProcedure
      .input(
        z.object({
          dealId: z.number().int().positive(),
          specificationId: z.number().int().positive(),
        })
      )
      .mutation(async ({ input }) => {
        try {
          return await attachSpecificationToDeal(input.dealId, input.specificationId);
        } catch (error) {
          const msg = error instanceof Error ? error.message : "Не удалось привязать спецификацию";
          const code = msg.includes("не найден") || msg.includes("не найдена")
            ? "NOT_FOUND"
            : msg.includes("уже привязана")
              ? "CONFLICT"
              : "BAD_REQUEST";
          throw new TRPCError({ code, message: msg });
        }
      }),

    detachSpecification: publicProcedure
      .input(
        z.object({
          dealId: z.number().int().positive(),
          specificationId: z.number().int().positive(),
        })
      )
      .mutation(async ({ input }) => {
        try {
          return await detachSpecificationFromDeal(input.dealId, input.specificationId);
        } catch (error) {
          const msg = error instanceof Error ? error.message : "Не удалось отвязать спецификацию";
          const code = msg.includes("не найден") || msg.includes("не найдена")
            ? "NOT_FOUND"
            : "BAD_REQUEST";
          throw new TRPCError({ code, message: msg });
        }
      }),

    create: publicProcedure
      .input(dealInput)
      .mutation(async ({ input }) => {
        const existing = await getDealByNumber(input.number);
        if (existing) {
          throw new TRPCError({
            code: "CONFLICT",
            message: `Сделка с номером «${input.number}» уже существует. Пожалуйста, укажите другой номер.`,
          });
        }
        await assertDealParties(input);
        const dataToSave = {
          ...input,
          sellerIds: input.sellerIds ? JSON.stringify(input.sellerIds) : undefined,
          carrierIds: input.carrierIds ? JSON.stringify(input.carrierIds) : undefined,
        };
        return createDeal(dataToSave as any);
      }),

    update: publicProcedure
      .input(z.object({ id: z.number().int().positive(), data: dealInput.partial() }))
      .mutation(async ({ input }) => {
        const existing = await getDealById(input.id);
        if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Сделка не найдена" });
        if (input.data.number && input.data.number !== existing.number) {
          const duplicate = await getDealByNumber(input.data.number);
          if (duplicate && duplicate.id !== input.id) {
            throw new TRPCError({
              code: "CONFLICT",
              message: `Сделка с номером «${input.data.number}» уже существует. Пожалуйста, укажите другой номер.`,
            });
          }
        }
        if (
          input.data.sellerId !== undefined ||
          input.data.sellerIds !== undefined ||
          input.data.buyerId ||
          input.data.carrierId !== undefined ||
          input.data.carrierIds !== undefined
        ) {
          await assertDealParties({
            sellerId: input.data.sellerId !== undefined ? input.data.sellerId : existing.sellerId,
            sellerIds: input.data.sellerIds,
            buyerId: input.data.buyerId ?? existing.buyerId,
            carrierId: input.data.carrierId !== undefined ? input.data.carrierId : existing.carrierId,
            carrierIds: input.data.carrierIds,
          });
        }
        const dataToUpdate = {
          ...input.data,
          sellerIds: input.data.sellerIds !== undefined ? JSON.stringify(input.data.sellerIds) : undefined,
          carrierIds: input.data.carrierIds !== undefined ? JSON.stringify(input.data.carrierIds) : undefined,
        };
        return updateDeal(input.id, dataToUpdate as any);
      }),

    delete: publicProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(({ input, ctx }) =>
        runSoftDelete(() => deleteDeal(input.id, ctx.user.name), "Не удалось удалить сделку")
      ),
  }),

  // ─── Specifications ───────────────────────────────────────────────────────
  specifications: router({
    list: publicProcedure
      .input(
        z
          .object({
            search: z.string().optional(),
            dealId: z.number().optional(),
            contractId: z.number().optional(),
            counterpartyId: z.number().optional(),
            status: z.string().optional(),
          })
          .optional()
      )
      .query(({ input }) => getSpecifications(input)),

    getById: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(({ input }) => getSpecificationById(input.id)),

    create: publicProcedure
      .input(specificationInput)
      .mutation(({ input }) => createSpecification(input)),

    update: publicProcedure
      .input(z.object({ id: z.number(), data: specificationInput.partial() }))
      .mutation(({ input }) => updateSpecification(input.id, input.data)),

    updateStatus: publicProcedure
      .input(
        z.object({
          id: z.number(),
          status: z.enum(SPECIFICATION_STATUS_VALUES),
        })
      )
      .mutation(({ input }) => updateSpecification(input.id, { status: input.status })),

    updateShipped: publicProcedure
      .input(z.object({ id: z.number(), volumeShipped: z.string() }))
      .mutation(({ input }) =>
        updateSpecification(input.id, { volumeShipped: input.volumeShipped })
      ),

    delete: publicProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(({ input, ctx }) =>
        runSoftDelete(() => deleteSpecification(input.id, ctx.user.name), "Не удалось удалить спецификацию")
      ),
  }),

  // ─── Document scan attachments ───────────────────────────────────────────
  attachments: router({
    list: publicProcedure
      .input(z.object({
        entityType: attachmentEntityType,
        entityId: z.number().int().positive(),
        documentKind: attachmentDocumentKind.optional(),
        specificationId: z.number().int().positive().optional(),
      }))
      .query(({ input }) => getDocumentAttachments(input.entityType, input.entityId, input)),

    create: publicProcedure
      .input(attachmentInput)
      .mutation(async ({ input }) => {
        if (!usesS3AttachmentStorage()) return createDocumentAttachment(input);

        const storageKey = await uploadAttachment(input);
        try {
          return await createDocumentAttachment({ ...input, dataUrl: null, storageKey });
        } catch (error) {
          await deleteAttachmentObject(storageKey).catch((cleanupError) => {
            console.error("Failed to clean up an unlinked attachment object:", cleanupError);
          });
          throw error;
        }
      }),

    delete: publicProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(({ input, ctx }) =>
        // The object itself stays in versioned S3 storage while the attachment is in the bin.
        runSoftDelete(() => deleteDocumentAttachment(input.id, ctx.user.name), "Не удалось удалить файл"),
      ),
  }),

  // ─── Waybills ─────────────────────────────────────────────────────────────
  waybills: router({
    list: publicProcedure
      .input(
        z
          .object({
            search: z.string().optional(),
            status: z.string().optional(),
            specificationId: z.number().optional(),
            purchaseSpecificationId: z.number().optional(),
            counterpartyId: z.number().optional(),
          })
          .optional()
      )
      .query(({ input }) => getWaybills(input)),

    getById: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(({ input }) => getWaybillById(input.id)),

    getDetails: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(({ input }) => getWaybillDetails(input.id)),

    lastCarrierData: publicProcedure
      .input(z.object({ carrierId: z.number().int().positive() }))
      .query(({ input }) => getLastCarrierData(input.carrierId)),

    create: publicProcedure
      .input(waybillCreateInput)
      .mutation(async ({ input }) => {
        if (input.status === "delivered") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Закройте ТТН через форму фактической доставки" });
        }
        const saleSpec = await getSpecificationById(input.specificationId);
        if (!saleSpec) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Продажная спецификация не найдена" });
        }
        if (saleSpec.contract?.contractKind !== "sale") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "ТТН можно сформировать только из продажной спецификации (договор реализации)",
          });
        }
        const purchaseSpec = await getSpecificationById(input.purchaseSpecificationId);
        if (!purchaseSpec) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Закупочная спецификация не найдена" });
        }
        if (purchaseSpec.contract?.contractKind !== "purchase") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "В качестве закупочной выберите спецификацию к договору закупки (с СХТП)",
          });
        }
        return createWaybill(input);
      }),

    update: publicProcedure
      .input(z.object({ id: z.number(), data: waybillInput.partial() }))
      .mutation(async ({ input }) => {
        if (input.data.status === "delivered") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Закройте ТТН через форму фактической доставки" });
        }
        const existing = await getWaybillById(input.id);
        if (
          existing?.status === "delivered" &&
          (input.data.status !== undefined ||
            input.data.specificationId !== undefined ||
            input.data.purchaseSpecificationId !== undefined)
        ) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Закрытую ТТН нельзя перевести в другой статус или переназначить спецификацию",
          });
        }
        if (input.data.specificationId) {
          const saleSpec = await getSpecificationById(input.data.specificationId);
          if (!saleSpec || saleSpec.contract?.contractKind !== "sale") {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "В качестве основы ТТН выберите продажную спецификацию",
            });
          }
        }
        if (input.data.purchaseSpecificationId) {
          const purchaseSpec = await getSpecificationById(input.data.purchaseSpecificationId);
          if (!purchaseSpec || purchaseSpec.contract?.contractKind !== "purchase") {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "В качестве закупочной выберите спецификацию к договору закупки (с СХТП)",
            });
          }
        }
        return updateWaybill(input.id, input.data);
      }),

    close: publicProcedure
      .input(waybillClosureInput)
      .mutation(async ({ input }) => {
        await assertWaybillCanBeFormed(input.id);
        try {
          return await closeWaybill(input.id, input);
        } catch (error) {
          throw new TRPCError({
            code: error instanceof Error && error.message === "Waybill not found" ? "NOT_FOUND" : "BAD_REQUEST",
            message: error instanceof Error ? error.message : "Не удалось закрыть ТТН",
          });
        }
      }),

    updateStatus: publicProcedure
      .input(
        z.object({
          id: z.number(),
          status: z.enum(WAYBILL_STATUS_VALUES),
        })
      )
      .mutation(async ({ input }) => {
        const existing = await getWaybillById(input.id);
        if (existing?.status === "delivered" && input.status !== "delivered") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Закрытую ТТН нельзя перевести в другой статус" });
        }
        if (input.status === "delivered") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Закройте ТТН через форму фактической доставки" });
        }
        if (input.status !== "draft" && input.status !== "cancelled") {
          await assertWaybillCanBeFormed(input.id);
        }
        return updateWaybill(input.id, { status: input.status });
      }),

    delete: publicProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(({ input, ctx }) =>
        runSoftDelete(() => deleteWaybill(input.id, ctx.user.name), "Не удалось удалить накладную"),
      ),
  }),

  recycleBin: router({
    list: publicProcedure.query(() => getDeletedRecords()),
    restore: publicProcedure
      .input(z.object({ entityType: z.enum(RECOVERABLE_ENTITY_VALUES), id: z.number().int().positive() }))
      .mutation(({ input, ctx }) =>
        runSoftDelete(
          () => restoreDeletedRecord(input.entityType, input.id, ctx.user.name),
          "Не удалось восстановить запись",
        ),
      ),
  }),

  bank: router({
    lookupByBik: publicProcedure
      .input(z.object({ bik: z.string() }))
      .query(async ({ input }) => {
        return await lookupBankByBik(input.bik);
      }),
    status: publicProcedure.query(() => {
      return {
        dadataConfigured: isDaDataConfigured(),
      };
    }),
  }),

  party: router({
    lookupByInn: publicProcedure
      .input(z.object({ inn: z.string() }))
      .query(async ({ input }) => {
        return await lookupPartyByInn(input.inn);
      }),
    status: publicProcedure.query(() => {
      return {
        dadataConfigured: isDaDataConfigured(),
      };
    }),
  }),
});

export type AppRouter = typeof appRouter;
