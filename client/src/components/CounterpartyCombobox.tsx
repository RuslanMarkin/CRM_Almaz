import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Plus, Search, X } from "lucide-react";
import { rankCounterpartyMatches, rankStringMatches } from "@shared/counterpartyMatcher";
import { COMBOBOX_LIMITS, UI_FALLBACKS } from "@/constants/defaults";
import { COUNTERPARTY_VAT_TYPES } from "@/constants/domain";

export interface CounterpartyOption {
  id: number;
  name: string;
  shortName?: string | null;
  vatType?: string | null;
  inn?: string | null;
  loadingAddress?: string | null;
  actualAddress?: string | null;
}

interface CounterpartyComboboxProps {
  role: "seller" | "buyer";
  options: CounterpartyOption[];
  selectedId: string;
  manualName: string;
  manualVatType: "with_vat" | "without_vat";
  placeholder: string;
  onSelectExisting: (id: string) => void;
  onSelectManual: (name: string) => void;
  onManualVatChange: (vat: "with_vat" | "without_vat") => void;
  onClear: () => void;
}

const dropdownPanelStyle: React.CSSProperties = {
  position: "absolute",
  top: "calc(100% + 4px)",
  left: 0,
  right: 0,
  zIndex: 60,
  maxHeight: "260px",
  overflowY: "auto",
  background: "#fff",
  border: "1px solid var(--line)",
  borderRadius: "8px",
  boxShadow: "0 10px 28px rgba(11, 61, 58, 0.16)",
  padding: "4px",
};

function getDisplayLabel(option: CounterpartyOption): string {
  return option.shortName || option.name;
}

function getVatShortLabel(vatType?: string | null): string {
  return vatType === "without_vat"
    ? COUNTERPARTY_VAT_TYPES.without_vat.shortLabel
    : COUNTERPARTY_VAT_TYPES.with_vat.shortLabel;
}

export function CounterpartyCombobox({
  role,
  options,
  selectedId,
  manualName,
  manualVatType,
  placeholder,
  onSelectExisting,
  onSelectManual,
  onManualVatChange,
  onClear,
}: CounterpartyComboboxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => String(opt.id) === selectedId),
    [options, selectedId],
  );

  const committedLabel = selectedOption ? getDisplayLabel(selectedOption) : manualName;

  const [isOpen, setIsOpen] = useState(false);
  const [hasTyped, setHasTyped] = useState(false);
  const [inputValue, setInputValue] = useState(committedLabel);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  useEffect(() => {
    if (!isOpen) {
      setInputValue(committedLabel);
      setHasTyped(false);
    }
  }, [committedLabel, isOpen]);

  const query = hasTyped ? inputValue : "";
  const trimmedInput = inputValue.trim();

  const ranked = useMemo(
    () => rankCounterpartyMatches(options, query, COMBOBOX_LIMITS.COUNTERPARTY_MAX_RESULTS),
    [options, query],
  );

  const exactMatchInAll = useMemo(() => {
    if (!trimmedInput) return null;
    const allRanked = rankCounterpartyMatches(options, trimmedInput, COMBOBOX_LIMITS.EXACT_CHECK_LIMIT);
    return allRanked.find((entry) => entry.exactMatch) ?? null;
  }, [options, trimmedInput]);

  const showManualOption = hasTyped && trimmedInput.length > 0 && !exactMatchInAll;
  const totalItems = ranked.length + (showManualOption ? 1 : 0);

  useEffect(() => {
    if (!isOpen) return;
    if (ranked.length === 0 && showManualOption) {
      setHighlightedIndex(0);
    } else if (!hasTyped && selectedId) {
      const idx = ranked.findIndex((entry) => String(entry.item.id) === selectedId);
      setHighlightedIndex(idx >= 0 ? idx : 0);
    } else {
      setHighlightedIndex(0);
    }
  }, [isOpen, query, ranked.length, showManualOption, hasTyped, selectedId, ranked]);

  const commitOnOutsideClose = () => {
    setIsOpen(false);
    if (!hasTyped) {
      setInputValue(committedLabel);
      return;
    }
    setHasTyped(false);
    if (!trimmedInput) {
      onClear();
      return;
    }
    if (exactMatchInAll) {
      onSelectExisting(String(exactMatchInAll.item.id));
    } else {
      onSelectManual(trimmedInput);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        commitOnOutsideClose();
      }
    };
    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  });

  const chooseExisting = (id: string) => {
    setIsOpen(false);
    setHasTyped(false);
    onSelectExisting(id);
  };

  const chooseManual = (name: string) => {
    setIsOpen(false);
    setHasTyped(false);
    onSelectManual(name);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      setIsOpen(true);
      return;
    }

    if (event.key === "Escape") {
      if (isOpen) {
        event.preventDefault();
        setIsOpen(false);
        setHasTyped(false);
        setInputValue(committedLabel);
      }
      return;
    }

    if (!isOpen) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (totalItems > 0) {
        setHighlightedIndex((prev) => (prev + 1) % totalItems);
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (totalItems > 0) {
        setHighlightedIndex((prev) => (prev - 1 + totalItems) % totalItems);
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (highlightedIndex < ranked.length) {
        const picked = ranked[highlightedIndex];
        if (picked) chooseExisting(String(picked.item.id));
      } else if (showManualOption) {
        chooseManual(trimmedInput);
      } else if (exactMatchInAll) {
        chooseExisting(String(exactMatchInAll.item.id));
      }
    }
  };

  const roleLabel = role === "seller" ? "продавец" : "покупатель";

  return (
    <div ref={containerRef} style={{ position: "relative" }}>
      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
        <input
          ref={inputRef}
          type="text"
          value={inputValue}
          placeholder={placeholder}
          onFocus={() => {
            setIsOpen(true);
          }}
          onChange={(event) => {
            setInputValue(event.target.value);
            setHasTyped(true);
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          style={{
            width: "100%",
            padding: "8px 54px 8px 10px",
            borderRadius: "6px",
            border: "1px solid var(--line)",
            background: "#fff",
            fontSize: "13px",
            color: "var(--ink)",
          }}
        />
        <div
          style={{
            position: "absolute",
            right: "6px",
            display: "flex",
            alignItems: "center",
            gap: "2px",
          }}
        >
          {(inputValue || selectedId || manualName) && (
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setInputValue("");
                setHasTyped(false);
                onClear();
                inputRef.current?.focus();
              }}
              title="Очистить"
              aria-label="Очистить поле"
              style={{
                background: "none",
                border: 0,
                padding: "3px",
                cursor: "pointer",
                color: "var(--soil-soft)",
                display: "grid",
                placeItems: "center",
                borderRadius: "4px",
              }}
            >
              <X size={14} />
            </button>
          )}
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (isOpen) {
                commitOnOutsideClose();
              } else {
                setIsOpen(true);
                inputRef.current?.focus();
              }
            }}
            title="Показать список"
            aria-label="Открыть список"
            style={{
              background: "none",
              border: 0,
              padding: "3px",
              cursor: "pointer",
              color: "var(--soil-soft)",
              display: "grid",
              placeItems: "center",
              borderRadius: "4px",
            }}
          >
            <ChevronDown size={14} />
          </button>
        </div>
      </div>

      {/* Selected or Manual metadata line */}
      {selectedOption && (
        <div style={{ marginTop: "4px", fontSize: "11px", color: "var(--soil-soft)", display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
          <span>{getVatShortLabel(selectedOption.vatType)}</span>
          {selectedOption.inn && <span>· ИНН {selectedOption.inn}</span>}
        </div>
      )}

      {!selectedOption && manualName.trim() && (
        <div
          style={{
            marginTop: "6px",
            padding: "5px 8px",
            borderRadius: "6px",
            background: "rgba(14, 124, 114, 0.08)",
            border: "1px solid rgba(14, 124, 114, 0.25)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
            flexWrap: "wrap",
          }}
        >
          <span
            style={{
              fontSize: "10.5px",
              fontWeight: 700,
              color: "var(--wheat)",
              background: "#fff",
              padding: "1px 6px",
              borderRadius: "10px",
              border: "1px solid rgba(14, 124, 114, 0.25)",
            }}
          >
            Новый (вручную)
          </span>
          <div style={{ display: "inline-flex", borderRadius: "5px", overflow: "hidden", border: "1px solid var(--line)", background: "#fff" }}>
            <button
              type="button"
              onClick={() => onManualVatChange("with_vat")}
              style={{
                border: 0,
                padding: "2px 7px",
                fontSize: "10.5px",
                fontWeight: 600,
                cursor: "pointer",
                background: manualVatType === "with_vat" ? "var(--soil)" : "#fff",
                color: manualVatType === "with_vat" ? "#fff" : "var(--soil-soft)",
              }}
            >
              С НДС
            </button>
            <button
              type="button"
              onClick={() => onManualVatChange("without_vat")}
              style={{
                border: 0,
                borderLeft: "1px solid var(--line)",
                padding: "2px 7px",
                fontSize: "10.5px",
                fontWeight: 600,
                cursor: "pointer",
                background: manualVatType === "without_vat" ? "var(--soil)" : "#fff",
                color: manualVatType === "without_vat" ? "#fff" : "var(--soil-soft)",
              }}
            >
              Без НДС
            </button>
          </div>
        </div>
      )}

      {/* Dropdown */}
      {isOpen && (
        <div style={dropdownPanelStyle} role="listbox">
          {ranked.length === 0 && !showManualOption && (
            <div style={{ padding: "10px", fontSize: "12px", color: "var(--soil-soft)", textAlign: "center" }}>
              Нет подходящих вариантов. Введите название вручную.
            </div>
          )}

          {ranked.map((entry, idx) => {
            const opt = entry.item;
            const label = getDisplayLabel(opt);
            const showSubtitle = Boolean(opt.shortName && opt.name && opt.shortName !== opt.name);
            const isHighlighted = highlightedIndex === idx;
            const isSelected = String(opt.id) === selectedId;
            return (
              <button
                key={opt.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseDown={(event) => {
                  event.preventDefault();
                  chooseExisting(String(opt.id));
                }}
                onMouseEnter={() => setHighlightedIndex(idx)}
                style={{
                  width: "100%",
                  textAlign: "left",
                  border: 0,
                  borderRadius: "6px",
                  padding: "7px 9px",
                  cursor: "pointer",
                  background: isHighlighted ? "#F1F7F6" : isSelected ? "#FAF9F5" : "transparent",
                  display: "flex",
                  flexDirection: "column",
                  gap: "2px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", width: "100%" }}>
                  <span style={{ fontSize: "12.5px", fontWeight: isSelected ? 700 : 600, color: "var(--soil)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {label}
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
                    {entry.matchKind === "fuzzy" && (
                      <span style={{ fontSize: "10px", color: "#9A6700", background: "#FEF3C7", padding: "1px 5px", borderRadius: "4px", fontWeight: 600 }}>
                        похожее
                      </span>
                    )}
                    <span
                      style={{
                        fontSize: "10px",
                        fontWeight: 600,
                        padding: "1px 6px",
                        borderRadius: "10px",
                        background: opt.vatType === "without_vat" ? "#F3F4F6" : "#EFF6FF",
                        color: opt.vatType === "without_vat" ? "#4B5563" : "#1D4ED8",
                      }}
                    >
                      {getVatShortLabel(opt.vatType)}
                    </span>
                  </div>
                </div>
                {(showSubtitle || opt.inn) && (
                  <div style={{ fontSize: "10.5px", color: "var(--soil-soft)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {showSubtitle ? opt.name : ""}
                    {showSubtitle && opt.inn ? " · " : ""}
                    {opt.inn ? `ИНН ${opt.inn}` : ""}
                  </div>
                )}
              </button>
            );
          })}

          {showManualOption && (
            <button
              type="button"
              role="option"
              aria-selected={false}
              onMouseDown={(event) => {
                event.preventDefault();
                chooseManual(trimmedInput);
              }}
              onMouseEnter={() => setHighlightedIndex(ranked.length)}
              style={{
                width: "100%",
                textAlign: "left",
                border: 0,
                borderTop: ranked.length > 0 ? "1px solid var(--line)" : 0,
                marginTop: ranked.length > 0 ? "4px" : 0,
                borderRadius: "6px",
                padding: "8px 9px",
                cursor: "pointer",
                background: highlightedIndex === ranked.length ? "rgba(14, 124, 114, 0.1)" : "rgba(14, 124, 114, 0.04)",
                display: "flex",
                flexDirection: "column",
                gap: "2px",
              }}
            >
              <span style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--wheat)" }}>
                ＋ Новый вариант вручную: «{trimmedInput}»
              </span>
              <span style={{ fontSize: "10.5px", color: "var(--soil-soft)" }}>
                Будет добавлен как новый {roleLabel} при сохранении сделки
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface CarrierComboboxProps {
  options: CounterpartyOption[];
  value: string;
  onValueChange: (val: string) => void;
  placeholder: string;
  onAddExisting: (id: string) => void;
  onAddManual: (name: string) => void;
}

export function CarrierCombobox({
  options,
  value,
  onValueChange,
  placeholder,
  onAddExisting,
  onAddManual,
}: CarrierComboboxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const trimmedValue = value.trim();
  const ranked = useMemo(
    () => rankCounterpartyMatches(options, value, COMBOBOX_LIMITS.COUNTERPARTY_MAX_RESULTS),
    [options, value],
  );

  const exactMatch = useMemo(() => {
    if (!trimmedValue) return null;
    return ranked.find((entry) => entry.exactMatch) ?? null;
  }, [ranked, trimmedValue]);

  const showManualOption = trimmedValue.length > 0 && !exactMatch;
  const totalItems = ranked.length + (showManualOption ? 1 : 0);

  useEffect(() => {
    if (!isOpen) return;
    setHighlightedIndex(0);
  }, [isOpen, value, ranked.length, showManualOption]);

  useEffect(() => {
    if (!isOpen) return;
    const handleMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [isOpen]);

  const addExisting = (id: string) => {
    onAddExisting(id);
    onValueChange("");
    setIsOpen(false);
  };

  const addManual = (name: string) => {
    onAddManual(name);
    onValueChange("");
    setIsOpen(false);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      setIsOpen(true);
      return;
    }
    if (event.key === "Escape") {
      if (isOpen) {
        event.preventDefault();
        setIsOpen(false);
      }
      return;
    }
    if (!isOpen) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (totalItems > 0) setHighlightedIndex((prev) => (prev + 1) % totalItems);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (totalItems > 0) setHighlightedIndex((prev) => (prev - 1 + totalItems) % totalItems);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (highlightedIndex < ranked.length) {
        const picked = ranked[highlightedIndex];
        if (picked) addExisting(String(picked.item.id));
      } else if (showManualOption) {
        addManual(trimmedValue);
      } else if (exactMatch) {
        addExisting(String(exactMatch.item.id));
      }
    }
  };

  return (
    <div ref={containerRef} style={{ position: "relative" }}>
      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
        <Search size={13} style={{ position: "absolute", left: "10px", color: "var(--soil-soft)", pointerEvents: "none" }} />
        <input
          ref={inputRef}
          type="text"
          value={value}
          placeholder={placeholder}
          onFocus={() => setIsOpen(true)}
          onChange={(event) => {
            onValueChange(event.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          style={{
            width: "100%",
            padding: "8px 58px 8px 30px",
            borderRadius: "6px",
            border: "1px solid var(--line)",
            background: "#fff",
            fontSize: "13px",
            color: "var(--ink)",
          }}
        />
        <div style={{ position: "absolute", right: "6px", display: "flex", alignItems: "center", gap: "2px" }}>
          {trimmedValue && (
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                if (exactMatch) {
                  addExisting(String(exactMatch.item.id));
                } else {
                  addManual(trimmedValue);
                }
              }}
              title="Добавить перевозчика"
              aria-label="Добавить перевозчика"
              style={{
                background: "var(--wheat)",
                color: "#fff",
                border: 0,
                padding: "3px 5px",
                cursor: "pointer",
                display: "grid",
                placeItems: "center",
                borderRadius: "4px",
              }}
            >
              <Plus size={13} />
            </button>
          )}
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (isOpen) {
                setIsOpen(false);
              } else {
                setIsOpen(true);
                inputRef.current?.focus();
              }
            }}
            title="Показать список перевозчиков"
            aria-label="Показать список перевозчиков"
            style={{
              background: "none",
              border: 0,
              padding: "3px",
              cursor: "pointer",
              color: "var(--soil-soft)",
              display: "grid",
              placeItems: "center",
              borderRadius: "4px",
            }}
          >
            <ChevronDown size={14} />
          </button>
        </div>
      </div>

      {isOpen && (
        <div style={dropdownPanelStyle} role="listbox">
          {ranked.length === 0 && !showManualOption && (
            <div style={{ padding: "10px", fontSize: "12px", color: "var(--soil-soft)", textAlign: "center" }}>
              Нет доступных перевозчиков. Введите название вручную.
            </div>
          )}

          {ranked.map((entry, idx) => {
            const opt = entry.item;
            const label = getDisplayLabel(opt);
            const isHighlighted = highlightedIndex === idx;
            return (
              <button
                key={opt.id}
                type="button"
                role="option"
                aria-selected={false}
                onMouseDown={(event) => {
                  event.preventDefault();
                  addExisting(String(opt.id));
                }}
                onMouseEnter={() => setHighlightedIndex(idx)}
                style={{
                  width: "100%",
                  textAlign: "left",
                  border: 0,
                  borderRadius: "6px",
                  padding: "7px 9px",
                  cursor: "pointer",
                  background: isHighlighted ? "#F1F7F6" : "transparent",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--soil)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {label}
                  </div>
                  {opt.inn && (
                    <div style={{ fontSize: "10.5px", color: "var(--soil-soft)" }}>ИНН {opt.inn}</div>
                  )}
                </div>
                <span style={{ fontSize: "10.5px", color: "var(--wheat)", fontWeight: 600, flexShrink: 0 }}>
                  {entry.matchKind === "fuzzy" ? "похожее · +" : "+ Добавить"}
                </span>
              </button>
            );
          })}

          {showManualOption && (
            <button
              type="button"
              role="option"
              aria-selected={false}
              onMouseDown={(event) => {
                event.preventDefault();
                addManual(trimmedValue);
              }}
              onMouseEnter={() => setHighlightedIndex(ranked.length)}
              style={{
                width: "100%",
                textAlign: "left",
                border: 0,
                borderTop: ranked.length > 0 ? "1px solid var(--line)" : 0,
                marginTop: ranked.length > 0 ? "4px" : 0,
                borderRadius: "6px",
                padding: "8px 9px",
                cursor: "pointer",
                background: highlightedIndex === ranked.length ? "rgba(14, 124, 114, 0.1)" : "rgba(14, 124, 114, 0.04)",
                display: "flex",
                flexDirection: "column",
                gap: "2px",
              }}
            >
              <span style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--wheat)" }}>
                ＋ Добавить вручную: «{trimmedValue}»
              </span>
              <span style={{ fontSize: "10.5px", color: "var(--soil-soft)" }}>
                Создаст нового перевозчика при сохранении сделки
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface CropComboboxProps {
  value: string;
  options: string[];
  placeholder?: string;
  onChange: (val: string) => void;
}

export function CropCombobox({
  value,
  options,
  placeholder = UI_FALLBACKS.CROP_PLACEHOLDER,
  onChange,
}: CropComboboxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [hasTyped, setHasTyped] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const query = hasTyped ? value : "";
  const trimmedValue = value.trim();

  const ranked = useMemo(
    () => rankStringMatches(options, query, COMBOBOX_LIMITS.CROP_MAX_RESULTS),
    [options, query],
  );

  const exactInAll = useMemo(() => {
    if (!trimmedValue) return null;
    return rankStringMatches(options, trimmedValue, COMBOBOX_LIMITS.EXACT_CHECK_LIMIT).find((entry) => entry.exactMatch) ?? null;
  }, [options, trimmedValue]);

  const showManualOption = hasTyped && trimmedValue.length > 0 && !exactInAll;
  const totalItems = ranked.length + (showManualOption ? 1 : 0);

  useEffect(() => {
    if (!isOpen) return;
    setHighlightedIndex(0);
  }, [isOpen, query, ranked.length, showManualOption]);

  useEffect(() => {
    if (!isOpen) return;
    const handleMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setHasTyped(false);
      }
    };
    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [isOpen]);

  const pickOption = (val: string) => {
    onChange(val);
    setIsOpen(false);
    setHasTyped(false);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      setIsOpen(true);
      return;
    }
    if (event.key === "Escape") {
      if (isOpen) {
        event.preventDefault();
        setIsOpen(false);
        setHasTyped(false);
      }
      return;
    }
    if (!isOpen) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (totalItems > 0) setHighlightedIndex((prev) => (prev + 1) % totalItems);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (totalItems > 0) setHighlightedIndex((prev) => (prev - 1 + totalItems) % totalItems);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (highlightedIndex < ranked.length) {
        const picked = ranked[highlightedIndex];
        if (picked) pickOption(picked.value);
      } else if (showManualOption) {
        pickOption(trimmedValue);
      }
    }
  };

  return (
    <div ref={containerRef} style={{ position: "relative" }}>
      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
        <input
          ref={inputRef}
          type="text"
          value={value}
          placeholder={placeholder}
          onFocus={() => {
            setIsOpen(true);
            setHasTyped(false);
          }}
          onChange={(event) => {
            onChange(event.target.value);
            setHasTyped(true);
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          style={{
            width: "100%",
            padding: "8px 54px 8px 10px",
            borderRadius: "6px",
            border: "1px solid var(--line)",
            background: "#fff",
            fontSize: "13px",
            color: "var(--ink)",
          }}
        />
        <div style={{ position: "absolute", right: "6px", display: "flex", alignItems: "center", gap: "2px" }}>
          {value && (
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onChange("");
                setHasTyped(true);
                setIsOpen(true);
                inputRef.current?.focus();
              }}
              title="Очистить"
              aria-label="Очистить товар"
              style={{
                background: "none",
                border: 0,
                padding: "3px",
                cursor: "pointer",
                color: "var(--soil-soft)",
                display: "grid",
                placeItems: "center",
                borderRadius: "4px",
              }}
            >
              <X size={14} />
            </button>
          )}
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (isOpen) {
                setIsOpen(false);
                setHasTyped(false);
              } else {
                setIsOpen(true);
                setHasTyped(false);
                inputRef.current?.focus();
              }
            }}
            title="Показать список культур"
            aria-label="Показать список культур"
            style={{
              background: "none",
              border: 0,
              padding: "3px",
              cursor: "pointer",
              color: "var(--soil-soft)",
              display: "grid",
              placeItems: "center",
              borderRadius: "4px",
            }}
          >
            <ChevronDown size={14} />
          </button>
        </div>
      </div>

      {isOpen && (
        <div style={dropdownPanelStyle} role="listbox">
          {ranked.map((entry, idx) => {
            const isHighlighted = highlightedIndex === idx;
            const isCurrent = entry.value === value;
            return (
              <button
                key={entry.value}
                type="button"
                role="option"
                aria-selected={isCurrent}
                onMouseDown={(event) => {
                  event.preventDefault();
                  pickOption(entry.value);
                }}
                onMouseEnter={() => setHighlightedIndex(idx)}
                style={{
                  width: "100%",
                  textAlign: "left",
                  border: 0,
                  borderRadius: "6px",
                  padding: "7px 9px",
                  cursor: "pointer",
                  background: isHighlighted ? "#F1F7F6" : isCurrent ? "#FAF9F5" : "transparent",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                  fontSize: "12.5px",
                  fontWeight: isCurrent ? 700 : 500,
                  color: "var(--soil)",
                }}
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {entry.value}
                </span>
                {entry.matchKind === "fuzzy" && (
                  <span style={{ fontSize: "10px", color: "#9A6700", background: "#FEF3C7", padding: "1px 5px", borderRadius: "4px", fontWeight: 600, flexShrink: 0 }}>
                    похожее
                  </span>
                )}
              </button>
            );
          })}

          {showManualOption && (
            <button
              type="button"
              role="option"
              aria-selected={false}
              onMouseDown={(event) => {
                event.preventDefault();
                pickOption(trimmedValue);
              }}
              onMouseEnter={() => setHighlightedIndex(ranked.length)}
              style={{
                width: "100%",
                textAlign: "left",
                border: 0,
                borderTop: ranked.length > 0 ? "1px solid var(--line)" : 0,
                marginTop: ranked.length > 0 ? "4px" : 0,
                borderRadius: "6px",
                padding: "8px 9px",
                cursor: "pointer",
                background: highlightedIndex === ranked.length ? "rgba(14, 124, 114, 0.1)" : "rgba(14, 124, 114, 0.04)",
                fontSize: "12.5px",
                fontWeight: 700,
                color: "var(--wheat)",
              }}
            >
              ＋ Использовать свой вариант: «{trimmedValue}»
            </button>
          )}
        </div>
      )}
    </div>
  );
}
