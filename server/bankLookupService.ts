import { SERVER_CONFIG } from "./_core/config";
import { ENV } from "./_core/env";
import { BoundedTtlCache } from "./_core/ttlCache";
import { RUSSIAN_BANKS_CATALOG } from "./russianBanksCatalog";

export interface BankLookupDetails {
  bik: string;
  bankName: string;
  corrAccount: string;
  city?: string;
  address?: string;
  inn?: string;
  kpp?: string;
  swift?: string;
  source: "dadata" | "catalog";
}

const memoryCache = new BoundedTtlCache<BankLookupDetails | null>(
  SERVER_CONFIG.externalLookup.cacheMaxEntries,
);

export function clearBankLookupCache(): void {
  memoryCache.clear();
}

export function isDaDataConfigured(): boolean {
  return ENV.dadataApiKey.length > 0;
}

export async function lookupBankByBik(rawBik: string): Promise<BankLookupDetails | null> {
  const bik = (rawBik || "").replace(/\D/g, "").trim();

  if (!/^\d{9}$/.test(bik)) {
    return null;
  }

  const cached = memoryCache.get(bik);
  if (cached.hit) {
    return cached.value;
  }

  const token = ENV.dadataApiKey;

  // 1. Try DaData API if token is configured
  if (token) {
    try {
      const response = await fetch(SERVER_CONFIG.externalLookup.dadataBankUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json",
          "Authorization": `Token ${token}`,
        },
        body: JSON.stringify({ query: bik, count: 1 }),
        signal: AbortSignal.timeout(SERVER_CONFIG.externalLookup.timeoutMs),
      });

      if (response.ok) {
        const json = (await response.json()) as {
          suggestions?: Array<{
            value?: string;
            data?: {
              bic?: string;
              correspondent_account?: string;
              payment_city?: string;
              inn?: string;
              kpp?: string;
              swift?: string;
              name?: {
                payment?: string;
                short?: string;
                full?: string;
              };
              address?: {
                value?: string;
                data?: {
                  city?: string;
                };
              };
            };
          }>;
        };

        const suggestion = json.suggestions?.[0];
        if (suggestion) {
          const d = suggestion.data ?? {};
          const bankName =
            d.name?.payment ||
            d.name?.short ||
            suggestion.value ||
            d.name?.full ||
            "";

          const result: BankLookupDetails = {
            bik: d.bic || bik,
            bankName,
            corrAccount: d.correspondent_account || "",
            city: d.payment_city || d.address?.data?.city || "",
            address: d.address?.value || "",
            inn: d.inn || "",
            kpp: d.kpp || "",
            swift: d.swift || "",
            source: "dadata",
          };

          memoryCache.set(bik, result, SERVER_CONFIG.externalLookup.cacheTtlSuccessMs);
          return result;
        }
      } else {
        const errorText = await response.text().catch(() => "");
        console.warn(
          `[bankLookup] DaData API returned status ${response.status}: ${errorText.slice(0, SERVER_CONFIG.externalLookup.maxErrorBodyLogChars)}`,
        );
      }
    } catch (err: unknown) {
      console.warn(`[bankLookup] DaData API query failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 2. Fallback to built-in catalog
  const catalogItem = RUSSIAN_BANKS_CATALOG[bik];
  if (catalogItem) {
    const result: BankLookupDetails = {
      bik: catalogItem.bik,
      bankName: catalogItem.name,
      corrAccount: catalogItem.corrAccount,
      city: catalogItem.city,
      address: catalogItem.address || "",
      inn: catalogItem.inn || "",
      source: "catalog",
    };

    memoryCache.set(bik, result, SERVER_CONFIG.externalLookup.cacheTtlSuccessMs);
    return result;
  }

  // 3. Not found
  memoryCache.set(bik, null, SERVER_CONFIG.externalLookup.cacheTtlMissMs);
  return null;
}
