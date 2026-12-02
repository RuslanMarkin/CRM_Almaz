import { z } from "zod";

export function parsePositiveIntId(raw: string | undefined): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

const optionalText = z.string().max(10_000).nullable().optional();
const optionalShortText = z.string().max(1_024).nullable().optional();
const optionalDateOrText = z.union([z.string().max(128), z.date()]).nullable().optional();
const optionalNumericOrText = z.union([z.string().max(128), z.number().finite()]).nullable().optional();

export const contractPrintPreviewSchema = z
  .object({
    contract: z
      .object({
        number: optionalShortText,
        contractKind: optionalShortText,
        type: optionalShortText,
        subject: optionalText,
        startDate: optionalDateOrText,
        endDate: optionalDateOrText,
        amount: optionalNumericOrText,
        currency: optionalShortText,
        status: optionalShortText,
        notes: optionalText,
        createdAt: optionalDateOrText,
      })
      .passthrough()
      .optional(),
    counterparty: z
      .object({
        id: z.number().int().nonnegative().nullable().optional(),
        name: optionalShortText,
        shortName: optionalShortText,
        type: optionalShortText,
        inn: optionalShortText,
        ogrn: optionalShortText,
        kpp: optionalShortText,
        legalAddress: optionalText,
        actualAddress: optionalText,
        bankName: optionalShortText,
        bankBik: optionalShortText,
        bankAccount: optionalShortText,
        corrAccount: optionalShortText,
        phone: optionalShortText,
        email: optionalShortText,
      })
      .passthrough()
      .nullable()
      .optional(),
  })
  .strict();
