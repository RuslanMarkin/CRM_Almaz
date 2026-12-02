export type DealStageKey =
  | "sale_spec"
  | "stitched_seller"
  | "carriers_tariffs"
  | "waybill_shipment"
  | "closure_weight";

export type DealStageAction =
  | { type: "edit_spec"; specificationId: number; contractId: number }
  | { type: "create_spec"; contractId: number }
  | { type: "open_deal_desk"; dealId: number }
  | { type: "open_specifications" }
  | { type: "open_counterparty"; counterpartyId: number }
  | { type: "create_waybill_from_spec"; specificationId: number }
  | { type: "edit_waybill"; waybillId: number; filterSpecId: number | null }
  | { type: "close_waybill"; waybillId: number; filterSpecId: number | null }
  | { type: "waybill_details"; waybillId: number; filterSpecId: number | null }
  | { type: "open_waybills"; filterSpecId: number | null };

export interface ResolvedStageAction {
  label: string;
  action: DealStageAction;
  prominent: boolean;
}

export interface DealStageActionContext {
  dealId: number;
  saleSpecs: Array<{ specificationId: number; contractId: number }>;
  buyerSaleContractId: number | null;
  hasBuyerUnlinkedSaleSpecs: boolean;
  purchaseSpecs: Array<{ specificationId: number; contractId: number }>;
  sellersCount: number;
  firstSellerId: number | null;
  carriersFromWaybillsCount: number;
  dealCarriersCount: number;
  waybills: Array<{
    id: number;
    status: string;
    dispatchedWeight: string | number | null;
    receivedWeight: string | number | null;
  }>;
  weightProblemWaybillId: number | null;
  allWaybillsClosed: boolean;
}

export function resolveDealStageAction(
  stageKey: DealStageKey,
  ctx: DealStageActionContext,
): ResolvedStageAction {
  const primarySaleSpecId = ctx.saleSpecs[0]?.specificationId ?? null;
  const filterSpecId = ctx.saleSpecs.length === 1 ? ctx.saleSpecs[0].specificationId : null;

  switch (stageKey) {
    case "sale_spec": {
      if (ctx.saleSpecs.length === 1) {
        return {
          label: "Открыть спеку",
          action: {
            type: "edit_spec",
            specificationId: ctx.saleSpecs[0].specificationId,
            contractId: ctx.saleSpecs[0].contractId,
          },
          prominent: false,
        };
      }
      if (ctx.saleSpecs.length > 1) {
        return {
          label: "К спекам →",
          action: { type: "open_specifications" },
          prominent: false,
        };
      }
      if (ctx.hasBuyerUnlinkedSaleSpecs) {
        return {
          label: "Привязать спеку",
          action: { type: "open_deal_desk", dealId: ctx.dealId },
          prominent: true,
        };
      }
      if (ctx.buyerSaleContractId !== null) {
        return {
          label: "Создать спеку",
          action: { type: "create_spec", contractId: ctx.buyerSaleContractId },
          prominent: true,
        };
      }
      return {
        label: "К спекам →",
        action: { type: "open_specifications" },
        prominent: true,
      };
    }

    case "stitched_seller": {
      if (ctx.sellersCount === 0) {
        if (primarySaleSpecId !== null) {
          return {
            label: "Оформить ТТН",
            action: { type: "create_waybill_from_spec", specificationId: primarySaleSpecId },
            prominent: true,
          };
        }
        return {
          label: "Открыть Deal Desk",
          action: { type: "open_deal_desk", dealId: ctx.dealId },
          prominent: true,
        };
      }
      if (ctx.purchaseSpecs.length === 1) {
        return {
          label: "Спека СХТП",
          action: {
            type: "edit_spec",
            specificationId: ctx.purchaseSpecs[0].specificationId,
            contractId: ctx.purchaseSpecs[0].contractId,
          },
          prominent: false,
        };
      }
      if (ctx.sellersCount === 1 && ctx.firstSellerId !== null) {
        return {
          label: "Карточка СХТП",
          action: { type: "open_counterparty", counterpartyId: ctx.firstSellerId },
          prominent: false,
        };
      }
      return {
        label: "К спекам →",
        action: { type: "open_specifications" },
        prominent: false,
      };
    }

    case "carriers_tariffs": {
      if (ctx.carriersFromWaybillsCount === 0 && ctx.dealCarriersCount === 0) {
        if (ctx.waybills.length > 0) {
          return {
            label: "Указать в ТТН",
            action: {
              type: "edit_waybill",
              waybillId: ctx.waybills[0].id,
              filterSpecId,
            },
            prominent: true,
          };
        }
        return {
          label: "Назначить в Deal Desk",
          action: { type: "open_deal_desk", dealId: ctx.dealId },
          prominent: true,
        };
      }
      if (ctx.waybills.length === 1) {
        return {
          label: "Тариф в ТТН",
          action: {
            type: "edit_waybill",
            waybillId: ctx.waybills[0].id,
            filterSpecId,
          },
          prominent: false,
        };
      }
      if (ctx.waybills.length > 1) {
        return {
          label: "К ТТН сделки →",
          action: { type: "open_waybills", filterSpecId },
          prominent: false,
        };
      }
      return {
        label: "Изменить в Deal Desk",
        action: { type: "open_deal_desk", dealId: ctx.dealId },
        prominent: false,
      };
    }

    case "waybill_shipment": {
      if (ctx.waybills.length === 0) {
        if (primarySaleSpecId !== null) {
          return {
            label: "Оформить ТТН",
            action: { type: "create_waybill_from_spec", specificationId: primarySaleSpecId },
            prominent: true,
          };
        }
        return {
          label: "Перейти к ТТН →",
          action: { type: "open_waybills", filterSpecId: null },
          prominent: true,
        };
      }
      return {
        label: `Открыть ТТН (${ctx.waybills.length}) →`,
        action: { type: "open_waybills", filterSpecId },
        prominent: false,
      };
    }

    case "closure_weight": {
      if (ctx.waybills.length === 0) {
        if (primarySaleSpecId !== null) {
          return {
            label: "Оформить ТТН",
            action: { type: "create_waybill_from_spec", specificationId: primarySaleSpecId },
            prominent: true,
          };
        }
        return {
          label: "Перейти к ТТН →",
          action: { type: "open_waybills", filterSpecId: null },
          prominent: true,
        };
      }
      if (ctx.weightProblemWaybillId !== null) {
        return {
          label: "Проверить вес",
          action: {
            type: "waybill_details",
            waybillId: ctx.weightProblemWaybillId,
            filterSpecId,
          },
          prominent: true,
        };
      }
      if (!ctx.allWaybillsClosed) {
        const openWaybill = ctx.waybills.find(
          (w) => w.status !== "delivered" && w.status !== "cancelled",
        );
        if (openWaybill) {
          return {
            label: "Закрыть ТТН",
            action: {
              type: "close_waybill",
              waybillId: openWaybill.id,
              filterSpecId,
            },
            prominent: true,
          };
        }
        return {
          label: "К ТТН →",
          action: { type: "open_waybills", filterSpecId },
          prominent: true,
        };
      }
      if (ctx.waybills.length === 1) {
        return {
          label: "Итоги веса",
          action: {
            type: "waybill_details",
            waybillId: ctx.waybills[0].id,
            filterSpecId,
          },
          prominent: false,
        };
      }
      return {
        label: "Все ТТН →",
        action: { type: "open_waybills", filterSpecId },
        prominent: false,
      };
    }
  }
}
