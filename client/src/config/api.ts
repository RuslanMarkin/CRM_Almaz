export const TRPC_ENDPOINT = "/api/trpc";
export const QUERY_REFETCH_INTERVAL_MS = 10_000;

export const API_ENDPOINTS = {
  waybills: {
    print: (id: number | string) => `/api/waybills/${id}/print`,
    xlsx: (id: number | string) => `/api/waybills/${id}/xlsx`,
  },
  contracts: {
    print: (id: number | string) => `/api/contracts/${id}/print`,
    printPreview: "/api/contracts/print-preview",
  },
  attachments: {
    file: (id: number | string, options?: { inline?: boolean }) =>
      options?.inline ? `/api/attachments/${id}/file?inline=1` : `/api/attachments/${id}/file`,
  },
  bank: {
    byBik: (bik: string) => `/api/bank/${bik}`,
  },
  party: {
    byInn: (inn: string) => `/api/party/${inn}`,
  },
} as const;
