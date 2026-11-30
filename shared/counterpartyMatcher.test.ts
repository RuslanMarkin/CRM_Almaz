import { describe, expect, it } from "vitest";
import {
  findExistingCounterpartyMatch,
  inferCounterpartyTypeFromName,
  levenshteinDistance,
  normalizeSearchText,
  rankCounterpartyMatches,
  rankStringMatches,
  type CounterpartySearchCandidate,
} from "./counterpartyMatcher";

const SAMPLE_COUNTERPARTIES: CounterpartySearchCandidate[] = [
  {
    id: 1,
    name: "Индивидуальный предприниматель Кравченко Сергей Владимирович",
    shortName: "ИП Кравченко Сергей Владимирович",
    inn: "260100123456",
    vatType: "with_vat",
    businessRole: "seller",
  },
  {
    id: 2,
    name: "Глава КФХ Прохоркин Вячеслав Владимирович",
    shortName: "ГКФХ Прохоркин Вячеслав Владимирович",
    inn: "260200654321",
    vatType: "with_vat",
    businessRole: "seller",
  },
  {
    id: 3,
    name: "Глава КФХ Щербаков Роман Владимирович",
    shortName: "ГКФХ Щербаков Роман Владимирович",
    inn: "260300112233",
    vatType: "without_vat",
    businessRole: "seller",
  },
  {
    id: 4,
    name: 'Общество с ограниченной ответственностью "Орфей"',
    shortName: "Орфей",
    inn: "6161009988",
    vatType: "without_vat",
    businessRole: "seller",
  },
  {
    id: 5,
    name: 'ООО "Южный Экспорт"',
    shortName: "Южный Экспорт",
    inn: "2315007788",
    vatType: "with_vat",
    businessRole: "buyer",
  },
];

describe("counterpartyMatcher", () => {
  it("normalizes case, quotes, punctuation, and ё -> е", () => {
    expect(normalizeSearchText('ООО «Орфей»')).toBe("ооо орфей");
    expect(normalizeSearchText("Щёрбаков   Р.В.")).toBe("щербаков р в");
  });

  it("computes Levenshtein distance accurately", () => {
    expect(levenshteinDistance("кравченко", "кравченка")).toBe(1);
    expect(levenshteinDistance("прохоркин", "прохорин")).toBe(1);
    expect(levenshteinDistance("", "abc")).toBe(3);
  });

  it("ranks exact, prefix, substring, and INN matches in priority order", () => {
    const exactName = rankCounterpartyMatches(SAMPLE_COUNTERPARTIES, "«Орфей»");
    expect(exactName[0]?.item.id).toBe(4);
    expect(exactName[0]?.exactMatch).toBe(true);
    expect(exactName[0]?.matchKind).toBe("exact");

    const exactInn = rankCounterpartyMatches(SAMPLE_COUNTERPARTIES, "6161009988");
    expect(exactInn[0]?.item.id).toBe(4);
    expect(exactInn[0]?.exactMatch).toBe(true);

    const innPrefix = rankCounterpartyMatches(SAMPLE_COUNTERPARTIES, "2602");
    expect(innPrefix[0]?.item.id).toBe(2);
    expect(innPrefix[0]?.matchKind).toBe("prefix");

    const wordBoundary = rankCounterpartyMatches(SAMPLE_COUNTERPARTIES, "Щёрбаков");
    expect(wordBoundary[0]?.item.id).toBe(3);
    expect(wordBoundary[0]?.matchKind).toBe("substring");
  });

  it("matches out-of-order multi-word queries", () => {
    const res = rankCounterpartyMatches(SAMPLE_COUNTERPARTIES, "Сергей Кравченко");
    expect(res.length).toBeGreaterThan(0);
    expect(res[0]?.item.id).toBe(1);
  });

  it("returns fuzzy closest-match suggestions on typos", () => {
    const krav = rankCounterpartyMatches(SAMPLE_COUNTERPARTIES, "Кравченка");
    expect(krav[0]?.item.id).toBe(1);
    expect(krav[0]?.matchKind).toBe("fuzzy");
    expect(krav[0]?.exactMatch).toBe(false);

    const prokh = rankCounterpartyMatches(SAMPLE_COUNTERPARTIES, "Прохорин");
    expect(prokh[0]?.item.id).toBe(2);
    expect(prokh[0]?.matchKind).toBe("fuzzy");
  });

  it("ranks crop strings with partial tokens, typos, and exact match detection", () => {
    const crops = [
      "Пшеница продовольственная 3 класс",
      "Пшеница продовольственная 4 класс",
      "Ячмень пивоваренный",
      "Подсолнечник масличный",
    ];

    const exact = rankStringMatches(crops, "Ячмень пивоваренный");
    expect(exact[0]?.value).toBe("Ячмень пивоваренный");
    expect(exact[0]?.exactMatch).toBe(true);

    const partial = rankStringMatches(crops, "пшеница 4");
    expect(partial[0]?.value).toBe("Пшеница продовольственная 4 класс");

    const typo = rankStringMatches(crops, "падсолнечник");
    expect(typo[0]?.value).toBe("Подсолнечник масличный");
    expect(typo[0]?.matchKind).toBe("fuzzy");
  });

  it("infers counterparty legal vs sole_trader type from manual name", () => {
    expect(inferCounterpartyTypeFromName("ИП Иванов Иван")).toBe("sole_trader");
    expect(inferCounterpartyTypeFromName("Индивидуальный предприниматель Сидоров")).toBe("sole_trader");
    expect(inferCounterpartyTypeFromName("ГКФХ Петров П.П.")).toBe("sole_trader");
    expect(inferCounterpartyTypeFromName("КФХ Заря")).toBe("sole_trader");
    expect(inferCounterpartyTypeFromName("Глава КФХ Смирнов")).toBe("sole_trader");
    expect(inferCounterpartyTypeFromName('ООО "АгроСнаб"')).toBe("legal");
  });

  it("finds existing counterparty by businessRole and normalized name", () => {
    const sellerHit = findExistingCounterpartyMatch(SAMPLE_COUNTERPARTIES, "seller", "«Орфей»");
    expect(sellerHit?.id).toBe(4);

    const wrongRole = findExistingCounterpartyMatch(SAMPLE_COUNTERPARTIES, "buyer", "«Орфей»");
    expect(wrongRole).toBeUndefined();

    const buyerHit = findExistingCounterpartyMatch(SAMPLE_COUNTERPARTIES, "buyer", "Южный Экспорт");
    expect(buyerHit?.id).toBe(5);
  });
});
