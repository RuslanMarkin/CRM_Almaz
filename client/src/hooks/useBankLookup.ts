import { useCallback, useRef, useState } from "react";
import { API_ENDPOINTS } from "@/config/api";

export interface BankLookupResult {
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

export function useBankLookup() {
  const [loading, setLoading] = useState(false);
  const [bankInfo, setBankInfo] = useState<BankLookupResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const lookup = useCallback(async (rawBik: string): Promise<BankLookupResult | null> => {
    const bik = (rawBik || "").replace(/\D/g, "").trim();
    if (bik.length !== 9) {
      requestIdRef.current += 1;
      setBankInfo(null);
      setError(null);
      setLoading(false);
      return null;
    }

    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(API_ENDPOINTS.bank.byBik(bik));
      if (requestIdRef.current !== requestId) {
        return null;
      }

      if (!res.ok) {
        if (res.status === 404) {
          setError("Банк не найден по указанному БИК");
        } else {
          setError("Не удалось получить данные банка");
        }
        setBankInfo(null);
        return null;
      }

      const data: BankLookupResult = await res.json();
      if (requestIdRef.current !== requestId) {
        return null;
      }

      setBankInfo(data);
      setError(null);
      return data;
    } catch {
      if (requestIdRef.current === requestId) {
        setError("Ошибка сети при запросе банка");
      }
      return null;
    } finally {
      if (requestIdRef.current === requestId) {
        setLoading(false);
      }
    }
  }, []);

  const reset = useCallback(() => {
    requestIdRef.current += 1;
    setBankInfo(null);
    setError(null);
    setLoading(false);
  }, []);

  return {
    lookup,
    loading,
    bankInfo,
    error,
    reset,
  };
}
