import { describe, expect, it } from "vitest";
import { resolveDealStageAction, type DealStageActionContext } from "./dealStageActions";

function makeContext(overrides: Partial<DealStageActionContext> = {}): DealStageActionContext {
  return {
    dealId: 10,
    saleSpecs: [{ specificationId: 101, contractId: 201 }],
    buyerSaleContractId: 201,
    hasBuyerUnlinkedSaleSpecs: false,
    purchaseSpecs: [],
    sellersCount: 0,
    firstSellerId: null,
    carriersFromWaybillsCount: 0,
    dealCarriersCount: 0,
    waybills: [],
    weightProblemWaybillId: null,
    allWaybillsClosed: false,
    ...overrides,
  };
}

describe("resolveDealStageAction", () => {
  describe("sale_spec", () => {
    it("opens edit_spec when exactly one sale spec is linked", () => {
      const result = resolveDealStageAction("sale_spec", makeContext());
      expect(result).toEqual({
        label: "Открыть спеку",
        action: { type: "edit_spec", specificationId: 101, contractId: 201 },
        prominent: false,
      });
    });

    it("opens specifications page when multiple sale specs are linked", () => {
      const result = resolveDealStageAction(
        "sale_spec",
        makeContext({
          saleSpecs: [
            { specificationId: 101, contractId: 201 },
            { specificationId: 102, contractId: 201 },
          ],
        }),
      );
      expect(result).toEqual({
        label: "К спекам →",
        action: { type: "open_specifications" },
        prominent: false,
      });
    });

    it("opens deal desk to attach when buyer has unlinked sale specs", () => {
      const result = resolveDealStageAction(
        "sale_spec",
        makeContext({ saleSpecs: [], hasBuyerUnlinkedSaleSpecs: true }),
      );
      expect(result).toEqual({
        label: "Привязать спеку",
        action: { type: "open_deal_desk", dealId: 10 },
        prominent: true,
      });
    });

    it("opens create_spec modal when buyer has sale contract but no specs", () => {
      const result = resolveDealStageAction(
        "sale_spec",
        makeContext({ saleSpecs: [], buyerSaleContractId: 201 }),
      );
      expect(result).toEqual({
        label: "Создать спеку",
        action: { type: "create_spec", contractId: 201 },
        prominent: true,
      });
    });

    it("falls back to open_specifications when no sale spec or contract exists", () => {
      const result = resolveDealStageAction(
        "sale_spec",
        makeContext({ saleSpecs: [], buyerSaleContractId: null }),
      );
      expect(result).toEqual({
        label: "К спекам →",
        action: { type: "open_specifications" },
        prominent: true,
      });
    });
  });

  describe("stitched_seller", () => {
    it("creates waybill from primary sale spec when awaiting sellers", () => {
      const result = resolveDealStageAction("stitched_seller", makeContext());
      expect(result).toEqual({
        label: "Оформить ТТН",
        action: { type: "create_waybill_from_spec", specificationId: 101 },
        prominent: true,
      });
    });

    it("opens deal desk when awaiting sellers and no sale spec exists", () => {
      const result = resolveDealStageAction(
        "stitched_seller",
        makeContext({ saleSpecs: [] }),
      );
      expect(result).toEqual({
        label: "Открыть Deal Desk",
        action: { type: "open_deal_desk", dealId: 10 },
        prominent: true,
      });
    });

    it("opens purchase spec edit when one purchase spec is linked", () => {
      const result = resolveDealStageAction(
        "stitched_seller",
        makeContext({
          sellersCount: 1,
          firstSellerId: 50,
          purchaseSpecs: [{ specificationId: 301, contractId: 401 }],
        }),
      );
      expect(result).toEqual({
        label: "Спека СХТП",
        action: { type: "edit_spec", specificationId: 301, contractId: 401 },
        prominent: false,
      });
    });

    it("opens seller counterparty card when one seller has no purchase spec", () => {
      const result = resolveDealStageAction(
        "stitched_seller",
        makeContext({ sellersCount: 1, firstSellerId: 50, purchaseSpecs: [] }),
      );
      expect(result).toEqual({
        label: "Карточка СХТП",
        action: { type: "open_counterparty", counterpartyId: 50 },
        prominent: false,
      });
    });

    it("opens specifications list when multiple purchase specs/sellers exist", () => {
      const result = resolveDealStageAction(
        "stitched_seller",
        makeContext({
          sellersCount: 2,
          firstSellerId: 50,
          purchaseSpecs: [
            { specificationId: 301, contractId: 401 },
            { specificationId: 302, contractId: 402 },
          ],
        }),
      );
      expect(result).toEqual({
        label: "К спекам →",
        action: { type: "open_specifications" },
        prominent: false,
      });
    });
  });

  describe("carriers_tariffs", () => {
    it("opens deal desk when no carriers and no waybills exist", () => {
      const result = resolveDealStageAction("carriers_tariffs", makeContext());
      expect(result).toEqual({
        label: "Назначить в Deal Desk",
        action: { type: "open_deal_desk", dealId: 10 },
        prominent: true,
      });
    });

    it("edits first waybill when waybills exist but no carrier is set", () => {
      const result = resolveDealStageAction(
        "carriers_tariffs",
        makeContext({
          waybills: [{ id: 501, status: "draft", dispatchedWeight: null, receivedWeight: null }],
        }),
      );
      expect(result).toEqual({
        label: "Указать в ТТН",
        action: { type: "edit_waybill", waybillId: 501, filterSpecId: 101 },
        prominent: true,
      });
    });

    it("edits single waybill tariff when carrier exists on one waybill", () => {
      const result = resolveDealStageAction(
        "carriers_tariffs",
        makeContext({
          carriersFromWaybillsCount: 1,
          waybills: [{ id: 501, status: "in_transit", dispatchedWeight: null, receivedWeight: null }],
        }),
      );
      expect(result).toEqual({
        label: "Тариф в ТТН",
        action: { type: "edit_waybill", waybillId: 501, filterSpecId: 101 },
        prominent: false,
      });
    });

    it("opens filtered waybills when multiple waybills exist with carriers", () => {
      const result = resolveDealStageAction(
        "carriers_tariffs",
        makeContext({
          carriersFromWaybillsCount: 1,
          waybills: [
            { id: 501, status: "in_transit", dispatchedWeight: null, receivedWeight: null },
            { id: 502, status: "delivered", dispatchedWeight: 25, receivedWeight: 25 },
          ],
        }),
      );
      expect(result).toEqual({
        label: "К ТТН сделки →",
        action: { type: "open_waybills", filterSpecId: 101 },
        prominent: false,
      });
    });

    it("clears filterSpecId when deal has multiple sale specs", () => {
      const result = resolveDealStageAction(
        "carriers_tariffs",
        makeContext({
          saleSpecs: [
            { specificationId: 101, contractId: 201 },
            { specificationId: 102, contractId: 201 },
          ],
          carriersFromWaybillsCount: 1,
          waybills: [
            { id: 501, status: "in_transit", dispatchedWeight: null, receivedWeight: null },
            { id: 502, status: "delivered", dispatchedWeight: 25, receivedWeight: 25 },
          ],
        }),
      );
      expect(result).toEqual({
        label: "К ТТН сделки →",
        action: { type: "open_waybills", filterSpecId: null },
        prominent: false,
      });
    });

    it("opens deal desk when only deal-level carriers are assigned without waybills", () => {
      const result = resolveDealStageAction(
        "carriers_tariffs",
        makeContext({ dealCarriersCount: 1 }),
      );
      expect(result).toEqual({
        label: "Изменить в Deal Desk",
        action: { type: "open_deal_desk", dealId: 10 },
        prominent: false,
      });
    });
  });

  describe("waybill_shipment", () => {
    it("creates waybill from spec when no waybills exist", () => {
      const result = resolveDealStageAction("waybill_shipment", makeContext());
      expect(result).toEqual({
        label: "Оформить ТТН",
        action: { type: "create_waybill_from_spec", specificationId: 101 },
        prominent: true,
      });
    });

    it("opens waybills page when no waybills and no sale spec exist", () => {
      const result = resolveDealStageAction(
        "waybill_shipment",
        makeContext({ saleSpecs: [] }),
      );
      expect(result).toEqual({
        label: "Перейти к ТТН →",
        action: { type: "open_waybills", filterSpecId: null },
        prominent: true,
      });
    });

    it("opens filtered waybills with count when waybills exist", () => {
      const result = resolveDealStageAction(
        "waybill_shipment",
        makeContext({
          waybills: [
            { id: 501, status: "in_transit", dispatchedWeight: null, receivedWeight: null },
            { id: 502, status: "delivered", dispatchedWeight: 20, receivedWeight: 20 },
          ],
        }),
      );
      expect(result).toEqual({
        label: "Открыть ТТН (2) →",
        action: { type: "open_waybills", filterSpecId: 101 },
        prominent: false,
      });
    });
  });

  describe("closure_weight", () => {
    it("creates waybill from spec when no waybills exist", () => {
      const result = resolveDealStageAction("closure_weight", makeContext());
      expect(result).toEqual({
        label: "Оформить ТТН",
        action: { type: "create_waybill_from_spec", specificationId: 101 },
        prominent: true,
      });
    });

    it("opens waybill details on weight problem", () => {
      const result = resolveDealStageAction(
        "closure_weight",
        makeContext({
          waybills: [{ id: 501, status: "delivered", dispatchedWeight: 25, receivedWeight: 24.5 }],
          weightProblemWaybillId: 501,
        }),
      );
      expect(result).toEqual({
        label: "Проверить вес",
        action: { type: "waybill_details", waybillId: 501, filterSpecId: 101 },
        prominent: true,
      });
    });

    it("opens close_waybill modal for first unclosed waybill", () => {
      const result = resolveDealStageAction(
        "closure_weight",
        makeContext({
          waybills: [
            { id: 501, status: "delivered", dispatchedWeight: 25, receivedWeight: 25 },
            { id: 502, status: "in_transit", dispatchedWeight: null, receivedWeight: null },
          ],
          allWaybillsClosed: false,
        }),
      );
      expect(result).toEqual({
        label: "Закрыть ТТН",
        action: { type: "close_waybill", waybillId: 502, filterSpecId: 101 },
        prominent: true,
      });
    });

    it("opens waybill details when all 1 waybills closed cleanly", () => {
      const result = resolveDealStageAction(
        "closure_weight",
        makeContext({
          waybills: [{ id: 501, status: "delivered", dispatchedWeight: 25, receivedWeight: 25 }],
          allWaybillsClosed: true,
        }),
      );
      expect(result).toEqual({
        label: "Итоги веса",
        action: { type: "waybill_details", waybillId: 501, filterSpecId: 101 },
        prominent: false,
      });
    });

    it("opens all waybills when multiple waybills closed cleanly", () => {
      const result = resolveDealStageAction(
        "closure_weight",
        makeContext({
          waybills: [
            { id: 501, status: "delivered", dispatchedWeight: 25, receivedWeight: 25 },
            { id: 502, status: "delivered", dispatchedWeight: 26, receivedWeight: 26 },
          ],
          allWaybillsClosed: true,
        }),
      );
      expect(result).toEqual({
        label: "Все ТТН →",
        action: { type: "open_waybills", filterSpecId: 101 },
        prominent: false,
      });
    });
  });
});
