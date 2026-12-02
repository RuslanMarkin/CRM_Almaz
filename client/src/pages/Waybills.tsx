import { API_ENDPOINTS } from "@/config/api";
import {
  DEFAULT_CARGO_NAME,
  DEFAULT_CURRENCY,
  DEFAULT_DEAL_CARRIER_TARIFF,
  DEFAULT_PACKAGE_TYPE,
  getTodayIsoDate,
  toIsoDateInput,
} from "@/constants/defaults";
import {
  CONTRACT_KIND_LABELS,
  CONTRACT_TYPES,
  PARTY_LOOKUP_SOURCE_LABELS,
  PRINT_BASIS_LABELS,
  WAYBILL_PARTY_LABELS,
  type CounterpartyOrgType,
  type PrintBasisKind,
  type WaybillPartyRole,
  type WaybillStatus,
} from "@/constants/domain";
import { ROUTES } from "@/constants/routes";
import { trpc } from "@/lib/trpc";
import { ScanAttachments } from "@/components/ScanAttachments";
import { WAYBILL_STATUSES, formatDate, formatWeight } from "@/lib/utils";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import {
  Building2,
  Calculator,
  CheckCircle2,
  Copy,
  Eye,
  FileSpreadsheet,
  Link2,
  MoreHorizontal,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Link, useSearch } from "wouter";
import { usePartyLookup, type PartyLookupResult } from "@/hooks/usePartyLookup";
import { cloneWaybillForNewTrip } from "@shared/waybillCopy";

export type WaybillInitialAction =
  | { type: "edit"; waybillId: number; filterSpecId?: number | null }
  | { type: "close"; waybillId: number; filterSpecId?: number | null }
  | { type: "details"; waybillId: number; filterSpecId?: number | null }
  | { type: "filter"; filterSpecId?: number | null };

export interface WaybillsProps {
  createFromSpecId?: number | null;
  onCreateFromSpecHandled?: () => void;
  initialAction?: WaybillInitialAction | null;
  onInitialActionHandled?: () => void;
  onOpenDeal?: (dealId: number) => void;
}

interface FormState {
  specificationId: string;
  contractId: string;
  purchaseSpecificationId: string;
  purchaseContractId: string;
  sellerFilterId: string;
  supplierId: string;
  supplierName: string;
  loadingAddress: string;
  buyerId: string;
  buyerName: string;
  unloadingAddress: string;
  carrierId: string;
  carrierName: string;
  carrierTariff: string;
  printBasisKind: PrintBasisKind;
  vehicleOwnerId: string;
  vehicleOwnerName: string;
  payerId: string;
  payerName: string;
  driverName: string;
  vehicleMake: string;
  tractorNumber: string;
  trailerNumber: string;
  tripSheetNumber: string;
  routeNumber: string;
  garageNumber: string;
  grossWeight: string;
  tareWeight: string;
  netWeight: string;
  cargoName: string;
  cargoGrade: string;
  impurityPercent: string;
  moisturePercent: string;
  packageType: string;
  quantity: string;
  cargoClass: string;
  pricePerUnit: string;
  currency: string;
  status: WaybillStatus;
  waybillDate: string;
  declarationInfo: string;
  notes: string;
}

interface QuickPartyForm {
  name: string;
  shortName: string;
  type: CounterpartyOrgType;
  inn: string;
  okpo: string;
  legalAddress: string;
  actualAddress: string;
  phone: string;
}

interface QuickContractForm {
  number: string;
  counterpartyId: string;
  contractKind: "purchase" | "sale" | "carriage";
  type: "framework" | "one_time" | "service";
  startDate: string;
  amount: string;
}

interface QuickSpecForm {
  number: string;
  contractId: string;
  cargoName: string;
  volumeTotal: string;
  pricePerUnit: string;
  loadingAddress: string;
  unloadingAddress: string;
}

interface ClosureForm {
  dispatchedWeight: string;
  receivedWeight: string;
  closedAt: string;
  closureNotes: string;
}

const quickPartyEmpty: QuickPartyForm = {
  name: "",
  shortName: "",
  type: "legal",
  inn: "",
  okpo: "",
  legalAddress: "",
  actualAddress: "",
  phone: "",
};

const quickContractEmpty: QuickContractForm = {
  number: "",
  counterpartyId: "",
  contractKind: "purchase",
  type: "framework",
  startDate: getTodayIsoDate(),
  amount: "",
};

const quickSpecEmpty: QuickSpecForm = {
  number: "",
  contractId: "",
  cargoName: "",
  volumeTotal: "",
  pricePerUnit: "",
  loadingAddress: "",
  unloadingAddress: "",
};

function createEmptyClosureForm(): ClosureForm {
  return {
    dispatchedWeight: "",
    receivedWeight: "",
    closedAt: getTodayIsoDate(),
    closureNotes: "",
  };
}

function getWeightVariance(planned: string | number | null | undefined, actual: string | number | null | undefined) {
  if (planned === null || planned === undefined || planned === "" || actual === null || actual === undefined || actual === "") return null;
  const plannedValue = Number(planned);
  const actualValue = Number(actual);
  if (!Number.isFinite(plannedValue) || plannedValue <= 0 || !Number.isFinite(actualValue)) return null;

  const difference = actualValue - plannedValue;
  return { difference, percent: (difference / plannedValue) * 100 };
}

function formatSignedWeight(value: number) {
  return `${value > 0 ? "+" : ""}${value.toLocaleString("ru-RU", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} т`;
}

function createEmptyForm(): FormState {
  return {
    specificationId: "",
    contractId: "",
    purchaseSpecificationId: "",
    purchaseContractId: "",
    sellerFilterId: "",
    supplierId: "",
    supplierName: "",
    loadingAddress: "",
    buyerId: "",
    buyerName: "",
    unloadingAddress: "",
    carrierId: "",
    carrierName: "",
    carrierTariff: "",
    printBasisKind: "sale",
    vehicleOwnerId: "",
    vehicleOwnerName: "",
    payerId: "",
    payerName: "",
    driverName: "",
    vehicleMake: "",
    tractorNumber: "",
    trailerNumber: "",
    tripSheetNumber: "",
    routeNumber: "",
    garageNumber: "",
    grossWeight: "",
    tareWeight: "",
    netWeight: "",
    cargoName: "",
    cargoGrade: "",
    impurityPercent: "",
    moisturePercent: "",
    packageType: DEFAULT_PACKAGE_TYPE,
    quantity: "",
    cargoClass: "",
    pricePerUnit: "",
    currency: DEFAULT_CURRENCY,
    status: "draft",
    waybillDate: getTodayIsoDate(),
    declarationInfo: "",
    notes: "",
  };
}

interface PartySelectorProps {
  label: string;
  value: string;
  manualName: string;
  counterparties: Array<{ id: number; name: string; shortName: string | null }> | undefined;
  onSelect: (value: string) => void;
  onManualName: (value: string) => void;
  onAdd: () => void;
}

function PartySelector({
  label,
  value,
  manualName,
  counterparties,
  onSelect,
  onManualName,
  onAdd,
}: PartySelectorProps) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <Label>{label}</Label>
        <button type="button" onClick={onAdd} className="text-xs text-primary hover:underline">
          + добавить нового
        </button>
      </div>
      <Select value={value || "manual"} onValueChange={onSelect}>
        <SelectTrigger className="mt-1">
          <SelectValue placeholder="Выберите из базы" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="manual">— Ввести вручную —</SelectItem>
          {counterparties?.map((party) => (
            <SelectItem key={party.id} value={String(party.id)}>
              {party.shortName ?? party.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {!value && (
        <Input
          value={manualName}
          onChange={(event) => onManualName(event.target.value)}
          placeholder={label}
          className="mt-2"
        />
      )}
    </div>
  );
}

function DetailParty({
  label,
  party,
  fallback,
}: {
  label: string;
  party?: { id: number; name: string; shortName: string | null; inn: string | null } | null;
  fallback?: string | null;
}) {
  return (
    <div className="rounded-lg border border-border p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      {party ? (
        <Link href={ROUTES.counterpartyDetail(party.id)} className="mt-1 block text-sm font-medium text-primary hover:underline">
          {party.shortName ?? party.name}
        </Link>
      ) : (
        <p className="mt-1 text-sm font-medium">{fallback || "Не указан"}</p>
      )}
      {party?.inn && <p className="text-xs text-muted-foreground">ИНН {party.inn}</p>}
    </div>
  );
}

export default function Waybills(props: WaybillsProps = {}) {
  const searchStr = useSearch();
  const urlParams = new URLSearchParams(searchStr);
  const preselectedCounterpartyId = urlParams.get("counterpartyId");
  const preselectedSpecId = urlParams.get("specificationId") || urlParams.get("saleSpecId");
  const shouldAutoOpenCreate = urlParams.get("create") === "1";

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [specFilterId, setSpecFilterId] = useState<number | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [detailsId, setDetailsId] = useState<number | null>(null);
  const [hasAutoOpenedCreate, setHasAutoOpenedCreate] = useState(false);
  const [form, setForm] = useState<FormState>(createEmptyForm);
  const [quickPartyOpen, setQuickPartyOpen] = useState(false);
  const [quickPartyRole, setQuickPartyRole] = useState<WaybillPartyRole>("supplier");
  const [quickParty, setQuickParty] = useState<QuickPartyForm>(quickPartyEmpty);
  const [quickContractOpen, setQuickContractOpen] = useState(false);
  const [quickContract, setQuickContract] = useState<QuickContractForm>(quickContractEmpty);
  const [quickSpecOpen, setQuickSpecOpen] = useState(false);
  const [quickSpecKind, setQuickSpecKind] = useState<"sale" | "purchase">("purchase");
  const [quickSpec, setQuickSpec] = useState<QuickSpecForm>(quickSpecEmpty);
  const [closureOpen, setClosureOpen] = useState(false);
  const [closingWaybill, setClosingWaybill] = useState<any | null>(null);
  const [closureForm, setClosureForm] = useState<ClosureForm>(createEmptyClosureForm);
  const utils = trpc.useUtils();
  const {
    lookup: lookupQuickParty,
    loading: quickPartyLoading,
    partyInfo: quickPartyInfo,
    error: quickPartyError,
    reset: resetQuickParty,
  } = usePartyLookup();

  const { data: list, isLoading } = trpc.waybills.list.useQuery({
    search: search || undefined,
    status: statusFilter || undefined,
    specificationId: specFilterId ?? undefined,
    counterpartyId: preselectedCounterpartyId ? parseInt(preselectedCounterpartyId) : undefined,
  });
  const { data: specifications } = trpc.specifications.list.useQuery({});
  const { data: contracts } = trpc.contracts.list.useQuery({});
  const { data: counterparties } = trpc.counterparties.list.useQuery({});
  const { data: deals } = trpc.deals.list.useQuery({});
  const { data: details } = trpc.waybills.getDetails.useQuery(
    { id: detailsId ?? 0 },
    { enabled: detailsId !== null }
  );
  const { data: carrierDefaults } = trpc.waybills.lastCarrierData.useQuery(
    { carrierId: Number(form.carrierId) || 0 },
    { enabled: dialogOpen && Boolean(form.carrierId) }
  );

  const saleSpecifications = useMemo(
    () => specifications?.filter((row) => row.contract?.contractKind === "sale") ?? [],
    [specifications]
  );
  const purchaseSpecifications = useMemo(
    () => specifications?.filter((row) => row.contract?.contractKind === "purchase") ?? [],
    [specifications]
  );
  const sellerCounterparties = useMemo(
    () => counterparties?.filter((party) => party.businessRole === "seller") ?? [],
    [counterparties]
  );
  const filteredPurchaseSpecifications = useMemo(() => {
    if (!form.sellerFilterId) return purchaseSpecifications;
    return purchaseSpecifications.filter(
      (row) => String(row.specification.counterpartyId) === form.sellerFilterId
    );
  }, [purchaseSpecifications, form.sellerFilterId]);

  const selectedSaleSpecRow = useMemo(
    () =>
      form.specificationId
        ? specifications?.find((row) => String(row.specification.id) === form.specificationId) ?? null
        : null,
    [specifications, form.specificationId]
  );
  const selectedPurchaseSpecRow = useMemo(
    () =>
      form.purchaseSpecificationId
        ? specifications?.find((row) => String(row.specification.id) === form.purchaseSpecificationId) ?? null
        : null,
    [specifications, form.purchaseSpecificationId]
  );

  const createMutation = trpc.waybills.create.useMutation({
    onSuccess: () => {
      utils.waybills.list.invalidate();
      utils.deals.list.invalidate();
      utils.specifications.list.invalidate();
      utils.dashboard.stats.invalidate();
      setDialogOpen(false);
      setForm(createEmptyForm());
      toast.success("Накладная создана, данные синхронизированы со сделкой");
    },
    onError: (error) => toast.error(error.message),
  });

  const updateMutation = trpc.waybills.update.useMutation({
    onSuccess: () => {
      utils.waybills.list.invalidate();
      utils.waybills.getDetails.invalidate();
      utils.deals.list.invalidate();
      utils.specifications.list.invalidate();
      setDialogOpen(false);
      setEditId(null);
      toast.success("Накладная обновлена");
    },
    onError: (error) => toast.error(error.message),
  });

  const updateStatusMutation = trpc.waybills.updateStatus.useMutation({
    onSuccess: () => {
      utils.waybills.list.invalidate();
      utils.deals.list.invalidate();
      toast.success("Статус обновлён");
    },
    onError: (error) => toast.error(error.message),
  });

  const closeMutation = trpc.waybills.close.useMutation({
    onSuccess: () => {
      utils.waybills.list.invalidate();
      utils.waybills.getDetails.invalidate();
      utils.specifications.list.invalidate();
      utils.deals.list.invalidate();
      setClosureOpen(false);
      setClosingWaybill(null);
      setClosureForm(createEmptyClosureForm());
      toast.success("ТТН закрыта, фактический вес сохранён");
    },
    onError: (error) => toast.error(error.message),
  });

  const deleteMutation = trpc.waybills.delete.useMutation({
    onSuccess: () => {
      utils.waybills.list.invalidate();
      utils.deals.list.invalidate();
      utils.specifications.list.invalidate();
      utils.recycleBin.list.invalidate();
      utils.dashboard.stats.invalidate();
      toast.success("Накладная удалена");
    },
    onError: (error) => toast.error(error.message),
  });

  const createPartyMutation = trpc.counterparties.create.useMutation({
    onSuccess: (party) => {
      if (!party) return;
      utils.counterparties.list.invalidate();
      applyCounterparty(quickPartyRole, String(party.id), party);
      if (quickPartyRole === "supplier") {
        setForm((previous) => ({ ...previous, sellerFilterId: String(party.id) }));
      }
      setQuickPartyOpen(false);
      setQuickParty(quickPartyEmpty);
      toast.success("Контрагент добавлен и выбран");
    },
    onError: (error) => toast.error(error.message),
  });

  const createContractMutation = trpc.contracts.create.useMutation({
    onSuccess: async () => {
      const updatedContracts = await utils.contracts.list.fetch({});
      const created = updatedContracts?.find((c) => c.contract.number === quickContract.number.trim());
      if (created) {
        if (created.contract.contractKind === "purchase") {
          setForm((previous) => ({
            ...previous,
            purchaseContractId: String(created.contract.id),
            sellerFilterId: String(created.contract.counterpartyId),
            supplierId: String(created.contract.counterpartyId),
            supplierName: created.counterparty?.shortName ?? created.counterparty?.name ?? previous.supplierName,
          }));
        } else if (created.contract.contractKind === "sale") {
          setForm((previous) => ({
            ...previous,
            contractId: String(created.contract.id),
            buyerId: String(created.contract.counterpartyId),
            buyerName: created.counterparty?.shortName ?? created.counterparty?.name ?? previous.buyerName,
          }));
        }
      }
      setQuickContractOpen(false);
      setQuickContract(quickContractEmpty);
      toast.success(`Договор № ${quickContract.number} создан`);
    },
    onError: (error) => toast.error(error.message),
  });

  const createSpecMutation = trpc.specifications.create.useMutation({
    onSuccess: async () => {
      const updatedSpecs = await utils.specifications.list.fetch({});
      const created = updatedSpecs?.find(
        (s) => s.specification.number === quickSpec.number.trim() && String(s.specification.contractId) === quickSpec.contractId
      ) ?? updatedSpecs?.find((s) => s.specification.number === quickSpec.number.trim());
      if (created) {
        if (created.contract?.contractKind === "purchase") {
          applyPurchaseSpecSelection(String(created.specification.id), updatedSpecs);
        } else if (created.contract?.contractKind === "sale") {
          applySaleSpecSelection(String(created.specification.id), updatedSpecs);
        }
      }
      setQuickSpecOpen(false);
      setQuickSpec(quickSpecEmpty);
      toast.success(`Спецификация № ${quickSpec.number} создана и выбрана`);
    },
    onError: (error) => toast.error(error.message),
  });

  useEffect(() => {
    if (!carrierDefaults || editId) return;
    setForm((previous) => ({
      ...previous,
      driverName: previous.driverName || carrierDefaults.driverName || "",
      vehicleMake: previous.vehicleMake || carrierDefaults.vehicleMake || "",
      tractorNumber: previous.tractorNumber || carrierDefaults.tractorNumber || "",
      trailerNumber: previous.trailerNumber || carrierDefaults.trailerNumber || "",
      vehicleOwnerId: previous.vehicleOwnerId || (carrierDefaults.vehicleOwnerId ? String(carrierDefaults.vehicleOwnerId) : ""),
      vehicleOwnerName: previous.vehicleOwnerName || carrierDefaults.vehicleOwnerName || "",
      carrierTariff: previous.carrierTariff || (carrierDefaults.carrierTariff ? String(carrierDefaults.carrierTariff) : ""),
    }));
  }, [carrierDefaults]);

  useEffect(() => {
    if (!props.createFromSpecId || props.createFromSpecId <= 0) return;
    if (specifications === undefined) return;
    openCreateFromSpec(props.createFromSpecId);
    props.onCreateFromSpecHandled?.();
  }, [props.createFromSpecId, specifications]);

  useEffect(() => {
    const action = props.initialAction;
    if (!action) return;
    if (action.type === "filter") {
      setSpecFilterId(action.filterSpecId ?? null);
      props.onInitialActionHandled?.();
      return;
    }
    if (action.type === "details") {
      if (action.filterSpecId !== undefined) {
        setSpecFilterId(action.filterSpecId ?? null);
      }
      setDetailsId(action.waybillId);
      props.onInitialActionHandled?.();
      return;
    }
    if (list === undefined) return;
    if (action.filterSpecId !== undefined) {
      setSpecFilterId(action.filterSpecId ?? null);
    }
    const target = list.find((w) => w.id === action.waybillId);
    if (target) {
      if (action.type === "edit") {
        openEdit(target);
      } else {
        openClosure(target);
      }
    }
    props.onInitialActionHandled?.();
  }, [props.initialAction, list]);

  useEffect(() => {
    if (!shouldAutoOpenCreate) {
      setHasAutoOpenedCreate(false);
      return;
    }
    if (hasAutoOpenedCreate || specifications === undefined) return;
    if (preselectedSpecId) {
      openCreateFromSpec(parseInt(preselectedSpecId, 10));
    } else {
      openCreate();
    }
    setHasAutoOpenedCreate(true);
  }, [hasAutoOpenedCreate, shouldAutoOpenCreate, preselectedSpecId, specifications]);

  function buildSaleSpecPatch(saleSpecId: string, previous: FormState, sourceSpecs = specifications): FormState {
    const row = sourceSpecs?.find((item) => String(item.specification.id) === saleSpecId);
    if (!row) {
      return { ...previous, specificationId: saleSpecId };
    }
    const specification = row.specification;
    const buyer = counterparties?.find((item) => item.id === specification.counterpartyId);
    const buyerId = buyer ? String(buyer.id) : String(specification.counterpartyId);
    const buyerName = buyer?.shortName ?? buyer?.name ?? row.counterparty?.shortName ?? row.counterparty?.name ?? "";

    return {
      ...previous,
      specificationId: saleSpecId,
      contractId: String(specification.contractId),
      buyerId,
      buyerName,
      payerId: previous.payerId || buyerId,
      payerName: previous.payerName || buyerName,
      unloadingAddress: specification.unloadingAddress || buyer?.actualAddress || buyer?.legalAddress || previous.unloadingAddress,
      cargoName: specification.cargoName || previous.cargoName,
      pricePerUnit: specification.pricePerUnit ?? previous.pricePerUnit,
      currency: specification.currency ?? previous.currency,
    };
  }

  function buildPurchaseSpecPatch(purchaseSpecId: string, previous: FormState, sourceSpecs = specifications): FormState {
    const row = sourceSpecs?.find((item) => String(item.specification.id) === purchaseSpecId);
    if (!row) {
      return { ...previous, purchaseSpecificationId: purchaseSpecId };
    }
    const specification = row.specification;
    const seller = counterparties?.find((item) => item.id === specification.counterpartyId);
    const supplierId = seller ? String(seller.id) : String(specification.counterpartyId);
    const supplierName = seller?.shortName ?? seller?.name ?? row.counterparty?.shortName ?? row.counterparty?.name ?? "";

    return {
      ...previous,
      purchaseSpecificationId: purchaseSpecId,
      purchaseContractId: String(specification.contractId),
      sellerFilterId: supplierId,
      supplierId,
      supplierName,
      loadingAddress:
        specification.loadingAddress || seller?.loadingAddress || seller?.actualAddress || seller?.legalAddress || previous.loadingAddress,
      cargoName: specification.cargoName || previous.cargoName || "",
    };
  }

  function applySaleSpecSelection(saleSpecId: string, sourceSpecs = specifications) {
    setForm((previous) => buildSaleSpecPatch(saleSpecId, previous, sourceSpecs));
  }

  function applyPurchaseSpecSelection(purchaseSpecId: string, sourceSpecs = specifications) {
    setForm((previous) => buildPurchaseSpecPatch(purchaseSpecId, previous, sourceSpecs));
  }

  function openCreateFromSpec(saleSpecId: number) {
    setEditId(null);
    let next = createEmptyForm();
    if (Number.isFinite(saleSpecId) && saleSpecId > 0) {
      next = buildSaleSpecPatch(String(saleSpecId), next);
    }
    setForm(next);
    setDialogOpen(true);
  }

  function openCreate() {
    setEditId(null);
    let next = createEmptyForm();
    if (preselectedSpecId) {
      next = buildSaleSpecPatch(preselectedSpecId, next);
    } else if (saleSpecifications.length === 1) {
      next = buildSaleSpecPatch(String(saleSpecifications[0].specification.id), next);
    }
    setForm(next);
    setDialogOpen(true);
  }

  function openEdit(waybill: any) {
    setEditId(waybill.id);
    setForm({
      specificationId: waybill.specificationId ? String(waybill.specificationId) : "",
      contractId: waybill.contractId ? String(waybill.contractId) : "",
      purchaseSpecificationId: waybill.purchaseSpecificationId ? String(waybill.purchaseSpecificationId) : "",
      purchaseContractId: waybill.purchaseContractId ? String(waybill.purchaseContractId) : "",
      sellerFilterId: waybill.supplierId ? String(waybill.supplierId) : "",
      supplierId: waybill.supplierId ? String(waybill.supplierId) : "",
      supplierName: waybill.supplierName ?? "",
      loadingAddress: waybill.loadingAddress ?? "",
      buyerId: waybill.buyerId ? String(waybill.buyerId) : "",
      buyerName: waybill.buyerName ?? "",
      unloadingAddress: waybill.unloadingAddress ?? "",
      carrierId: waybill.carrierId ? String(waybill.carrierId) : "",
      carrierName: waybill.carrierName ?? "",
      carrierTariff: waybill.carrierTariff ?? "",
      printBasisKind: (waybill.printBasisKind as PrintBasisKind) || "sale",
      vehicleOwnerId: waybill.vehicleOwnerId ? String(waybill.vehicleOwnerId) : "",
      vehicleOwnerName: waybill.vehicleOwnerName ?? "",
      payerId: waybill.payerId ? String(waybill.payerId) : "",
      payerName: waybill.payerName ?? "",
      driverName: waybill.driverName ?? "",
      vehicleMake: waybill.vehicleMake ?? "",
      tractorNumber: waybill.tractorNumber ?? "",
      trailerNumber: waybill.trailerNumber ?? "",
      tripSheetNumber: waybill.tripSheetNumber ?? "",
      routeNumber: waybill.routeNumber ?? "",
      garageNumber: waybill.garageNumber ?? "",
      grossWeight: waybill.grossWeight ?? "",
      tareWeight: waybill.tareWeight ?? "",
      netWeight: waybill.netWeight ?? "",
      cargoName: waybill.cargoName ?? "",
      cargoGrade: waybill.cargoGrade ?? "",
      impurityPercent: waybill.impurityPercent ?? "",
      moisturePercent: waybill.moisturePercent ?? "",
      packageType: waybill.packageType ?? DEFAULT_PACKAGE_TYPE,
      quantity: waybill.quantity ?? "",
      cargoClass: waybill.cargoClass ?? "",
      pricePerUnit: waybill.pricePerUnit ?? "",
      currency: waybill.currency ?? DEFAULT_CURRENCY,
      status: waybill.status ?? "draft",
      waybillDate: toIsoDateInput(waybill.waybillDate, getTodayIsoDate()),
      declarationInfo: waybill.declarationInfo ?? "",
      notes: waybill.notes ?? "",
    });
    setDialogOpen(true);
  }

  function openClone(waybill: any) {
    setEditId(null);
    const cloned = cloneWaybillForNewTrip(waybill);
    setForm({
      ...cloned,
      sellerFilterId: cloned.supplierId || "",
    });
    setDialogOpen(true);
  }

  function handleSaleSpecChange(saleSpecId: string) {
    applySaleSpecSelection(saleSpecId);
  }

  function handlePurchaseSpecChange(purchaseSpecId: string) {
    applyPurchaseSpecSelection(purchaseSpecId);
  }

  function handleSellerFilterChange(sellerId: string) {
    const resolvedFilter = sellerId === "all" ? "" : sellerId;
    setForm((previous) => {
      const currentMatchesFilter =
        !resolvedFilter ||
        purchaseSpecifications.some(
          (item) =>
            String(item.specification.id) === previous.purchaseSpecificationId &&
            String(item.specification.counterpartyId) === resolvedFilter
        );
      if (currentMatchesFilter) {
        return { ...previous, sellerFilterId: resolvedFilter };
      }
      const firstForSeller = purchaseSpecifications.find(
        (item) => String(item.specification.counterpartyId) === resolvedFilter
      );
      if (firstForSeller) {
        return buildPurchaseSpecPatch(String(firstForSeller.specification.id), {
          ...previous,
          sellerFilterId: resolvedFilter,
        });
      }
      return {
        ...previous,
        sellerFilterId: resolvedFilter,
        purchaseSpecificationId: "",
        purchaseContractId: "",
      };
    });
  }

  function applyCounterparty(role: WaybillPartyRole, id: string, party: any) {
    const name = party.shortName ?? party.name;
    const address = party.actualAddress ?? party.legalAddress ?? "";

    setForm((previous) => {
      if (role === "supplier") {
        return { ...previous, supplierId: id, supplierName: name, loadingAddress: previous.loadingAddress || address };
      }
      if (role === "buyer") {
        return {
          ...previous,
          buyerId: id,
          buyerName: name,
          unloadingAddress: previous.unloadingAddress || address,
          payerId: previous.payerId || id,
          payerName: previous.payerName || name,
        };
      }
      if (role === "carrier") {
        return {
          ...previous,
          carrierId: id,
          carrierName: name,
          vehicleOwnerId: previous.vehicleOwnerId || id,
          vehicleOwnerName: previous.vehicleOwnerName || name,
        };
      }
      if (role === "vehicleOwner") {
        return { ...previous, vehicleOwnerId: id, vehicleOwnerName: name };
      }
      return { ...previous, payerId: id, payerName: name };
    });
  }

  function handlePartySelect(role: WaybillPartyRole, id: string) {
    if (id === "manual") {
      setForm((previous) => {
        if (role === "supplier") return { ...previous, supplierId: "" };
        if (role === "buyer") return { ...previous, buyerId: "" };
        if (role === "carrier") return { ...previous, carrierId: "" };
        if (role === "vehicleOwner") return { ...previous, vehicleOwnerId: "" };
        return { ...previous, payerId: "" };
      });
      return;
    }
    const party = counterparties?.find((item) => item.id === parseInt(id));
    if (party) applyCounterparty(role, id, party);
  }

  function setManualPartyName(role: WaybillPartyRole, value: string) {
    setForm((previous) => {
      if (role === "supplier") return { ...previous, supplierName: value };
      if (role === "buyer") return { ...previous, buyerName: value };
      if (role === "carrier") return { ...previous, carrierName: value };
      if (role === "vehicleOwner") return { ...previous, vehicleOwnerName: value };
      return { ...previous, payerName: value };
    });
  }

  function applyQuickPartyData(previous: QuickPartyForm, party: PartyLookupResult): QuickPartyForm {
    return {
      ...previous,
      name: party.name || previous.name,
      shortName: party.shortName || previous.shortName,
      type: party.type,
      inn: party.inn || previous.inn,
      okpo: party.okpo || previous.okpo,
      legalAddress: party.legalAddress || previous.legalAddress,
      actualAddress: !previous.actualAddress.trim() && party.legalAddress ? party.legalAddress : previous.actualAddress,
    };
  }

  async function handleQuickPartyInnChange(innValue: string) {
    setQuickParty((previous) => ({ ...previous, inn: innValue }));
    const clean = innValue.replace(/\D/g, "");
    if (clean.length === 10 || clean.length === 12) {
      const party = await lookupQuickParty(clean);
      if (party) {
        setQuickParty((previous) =>
          previous.inn.replace(/\D/g, "") === clean ? applyQuickPartyData(previous, party) : previous
        );
      }
    } else if (quickPartyInfo || quickPartyError) {
      resetQuickParty();
    }
  }

  async function handleManualQuickPartyInnLookup() {
    const clean = quickParty.inn.replace(/\D/g, "");
    if (clean.length === 10 || clean.length === 12) {
      const party = await lookupQuickParty(clean);
      if (party) {
        setQuickParty((previous) =>
          previous.inn.replace(/\D/g, "") === clean ? applyQuickPartyData(previous, party) : previous
        );
      }
    }
  }

  function openQuickParty(role: WaybillPartyRole) {
    resetQuickParty();
    setQuickPartyRole(role);
    setQuickParty(quickPartyEmpty);
    setQuickPartyOpen(true);
  }

  function handleQuickPartySubmit() {
    if (!quickParty.name.trim()) {
      toast.error("Укажите полное наименование");
      return;
    }
    createPartyMutation.mutate({
      name: quickParty.name.trim(),
      businessRole: quickPartyRole === "supplier" ? "seller" : quickPartyRole === "buyer" || quickPartyRole === "payer" ? "buyer" : "carrier",
      shortName: quickParty.shortName || undefined,
      type: quickParty.type,
      inn: quickParty.inn || undefined,
      okpo: quickParty.okpo || undefined,
      legalAddress: quickParty.legalAddress || undefined,
      actualAddress: quickParty.actualAddress || undefined,
      phone: quickParty.phone || undefined,
    });
  }

  function openQuickContract(kind: "purchase" | "sale" | "carriage" = "purchase") {
    const defaultPartyId =
      kind === "sale"
        ? form.buyerId
        : kind === "purchase"
          ? form.sellerFilterId || form.supplierId
          : form.carrierId;
    setQuickContract({
      ...quickContractEmpty,
      number: `ДГ-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      counterpartyId: defaultPartyId || "",
      contractKind: kind,
      startDate: getTodayIsoDate(),
    });
    setQuickContractOpen(true);
  }

  function openQuickSpec(kind: "sale" | "purchase" = "purchase") {
    const targetContracts = contracts?.filter((item) => item.contract.contractKind === kind) ?? [];
    const defaultContractId =
      kind === "purchase"
        ? (form.purchaseContractId || (targetContracts.length === 1 ? String(targetContracts[0].contract.id) : ""))
        : (form.contractId || (targetContracts.length === 1 ? String(targetContracts[0].contract.id) : ""));

    if (!targetContracts.length) {
      toast.error(
        kind === "purchase"
          ? "Сначала создайте договор закупки с СХТП"
          : "Сначала создайте договор реализации с экспортером"
      );
      openQuickContract(kind);
      return;
    }

    const selectedContract = contracts?.find((item) => String(item.contract.id) === defaultContractId);
    const contractParty = selectedContract ? counterparties?.find((p) => p.id === selectedContract.contract.counterpartyId) : undefined;
    setQuickSpecKind(kind);
    setQuickSpec({
      ...quickSpecEmpty,
      number: `СП-${Math.floor(10 + Math.random() * 90)}`,
      contractId: defaultContractId,
      cargoName: form.cargoName || DEFAULT_CARGO_NAME,
      volumeTotal: form.quantity || "",
      pricePerUnit: kind === "sale" ? form.pricePerUnit || "" : "",
      loadingAddress:
        kind === "purchase"
          ? form.loadingAddress || contractParty?.loadingAddress || contractParty?.actualAddress || contractParty?.legalAddress || ""
          : "",
      unloadingAddress:
        kind === "sale"
          ? form.unloadingAddress || contractParty?.actualAddress || contractParty?.legalAddress || ""
          : form.unloadingAddress || "",
    });
    setQuickSpecOpen(true);
  }

  function handleQuickContractSubmit() {
    if (!quickContract.number.trim()) {
      toast.error("Укажите номер договора");
      return;
    }
    if (!quickContract.counterpartyId) {
      toast.error("Выберите контрагента");
      return;
    }
    createContractMutation.mutate({
      number: quickContract.number.trim(),
      counterpartyId: parseInt(quickContract.counterpartyId),
      contractKind: quickContract.contractKind,
      type: quickContract.type,
      startDate: quickContract.startDate ? new Date(quickContract.startDate) : undefined,
      amount: quickContract.amount || undefined,
      status: "active",
    });
  }

  function handleQuickSpecSubmit() {
    if (!quickSpec.number.trim()) {
      toast.error("Укажите номер спецификации");
      return;
    }
    if (!quickSpec.contractId) {
      toast.error("Выберите договор");
      return;
    }
    const contract = contracts?.find((item) => item.contract.id === parseInt(quickSpec.contractId));
    if (!contract) {
      toast.error("Договор не найден");
      return;
    }

    createSpecMutation.mutate({
      number: quickSpec.number.trim(),
      contractId: parseInt(quickSpec.contractId),
      counterpartyId: contract.contract.counterpartyId,
      cargoName: quickSpec.cargoName.trim() || undefined,
      volumeTotal: quickSpec.volumeTotal || undefined,
      pricePerUnit: quickSpec.pricePerUnit || undefined,
      loadingAddress: quickSpec.loadingAddress.trim() || undefined,
      unloadingAddress: quickSpec.unloadingAddress.trim() || undefined,
      status: "active",
    });
  }

  function handleWeightChange(key: "grossWeight" | "tareWeight", value: string) {
    setForm((previous) => {
      const next = { ...previous, [key]: value };
      const gross = Number(key === "grossWeight" ? value : previous.grossWeight);
      const tare = Number(key === "tareWeight" ? value : previous.tareWeight);
      if (Number.isFinite(gross) && Number.isFinite(tare) && gross >= tare && gross > 0) {
        next.netWeight = (gross - tare).toFixed(3);
      }
      return next;
    });
  }

  function openClosure(waybill: any) {
    setClosingWaybill(waybill);
    setClosureForm({
      dispatchedWeight: waybill.dispatchedWeight ?? "",
      receivedWeight: waybill.receivedWeight ?? "",
      closedAt: toIsoDateInput(waybill.closedAt, getTodayIsoDate()),
      closureNotes: waybill.closureNotes ?? "",
    });
    setClosureOpen(true);
  }

  function submitClosure() {
    if (!closingWaybill) return;
    if (!closureForm.dispatchedWeight || Number(closureForm.dispatchedWeight) <= 0) {
      toast.error("Укажите вес отгруженного товара");
      return;
    }
    if (!closureForm.receivedWeight || Number(closureForm.receivedWeight) <= 0) {
      toast.error("Укажите вес, принятый покупателем");
      return;
    }

    const optionalText = (value: string) => value || undefined;
    closeMutation.mutate({
      id: closingWaybill.id,
      dispatchedWeight: optionalText(closureForm.dispatchedWeight),
      receivedWeight: optionalText(closureForm.receivedWeight),
      closedAt: closureForm.closedAt ? new Date(closureForm.closedAt) : undefined,
      closureNotes: optionalText(closureForm.closureNotes),
    });
  }

  function handleSubmit() {
    if (!form.specificationId) {
      return toast.error("Выберите продажную спецификацию — ТТН можно сделать только из спеки");
    }
    if (!form.purchaseSpecificationId) {
      return toast.error("Выберите закупочную спецификацию (СХТП) для сращивания в сделке");
    }
    if (!form.carrierName.trim()) return toast.error("Укажите перевозчика");
    if (!form.cargoName.trim()) return toast.error("Укажите наименование культуры");
    if (form.grossWeight && form.tareWeight && Number(form.grossWeight) < Number(form.tareWeight)) {
      return toast.error("Брутто не может быть меньше тары");
    }

    const optionalNumber = (value: string) => (value ? parseInt(value) : undefined);
    const optionalText = (value: string) => value || undefined;
    const data = {
      specificationId: parseInt(form.specificationId),
      contractId: optionalNumber(form.contractId),
      purchaseSpecificationId: parseInt(form.purchaseSpecificationId),
      purchaseContractId: optionalNumber(form.purchaseContractId),
      supplierId: optionalNumber(form.supplierId),
      supplierName: optionalText(form.supplierName),
      loadingAddress: optionalText(form.loadingAddress),
      buyerId: optionalNumber(form.buyerId),
      buyerName: optionalText(form.buyerName),
      unloadingAddress: optionalText(form.unloadingAddress),
      carrierId: optionalNumber(form.carrierId),
      carrierName: optionalText(form.carrierName),
      carrierTariff: optionalText(form.carrierTariff),
      printBasisKind: form.printBasisKind,
      vehicleOwnerId: optionalNumber(form.vehicleOwnerId),
      vehicleOwnerName: optionalText(form.vehicleOwnerName),
      payerId: optionalNumber(form.payerId),
      payerName: optionalText(form.payerName),
      driverName: optionalText(form.driverName),
      vehicleMake: optionalText(form.vehicleMake),
      tractorNumber: optionalText(form.tractorNumber),
      trailerNumber: optionalText(form.trailerNumber),
      tripSheetNumber: optionalText(form.tripSheetNumber),
      routeNumber: optionalText(form.routeNumber),
      garageNumber: optionalText(form.garageNumber),
      grossWeight: optionalText(form.grossWeight),
      tareWeight: optionalText(form.tareWeight),
      netWeight: optionalText(form.netWeight),
      cargoName: optionalText(form.cargoName),
      cargoGrade: optionalText(form.cargoGrade),
      impurityPercent: optionalText(form.impurityPercent),
      moisturePercent: optionalText(form.moisturePercent),
      packageType: optionalText(form.packageType),
      quantity: optionalText(form.quantity),
      cargoClass: optionalText(form.cargoClass),
      pricePerUnit: optionalText(form.pricePerUnit),
      currency: form.currency,
      status: editId ? undefined : form.status,
      waybillDate: form.waybillDate ? new Date(form.waybillDate) : undefined,
      declarationInfo: optionalText(form.declarationInfo),
      notes: optionalText(form.notes),
    };

    if (editId) updateMutation.mutate({ id: editId, data });
    else {
      createMutation.mutate({
        ...data,
        specificationId: parseInt(form.specificationId),
        purchaseSpecificationId: parseInt(form.purchaseSpecificationId),
        supplierName: form.supplierName.trim() || undefined,
        buyerName: form.buyerName.trim() || undefined,
        carrierName: form.carrierName.trim(),
        cargoName: form.cargoName.trim(),
      });
    }
  }

  const field =
    (key: keyof FormState) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((previous) => ({ ...previous, [key]: event.target.value }));

  const salePricePreview = Number(selectedSaleSpecRow?.specification.pricePerUnit ?? form.pricePerUnit) || 0;
  const purchasePricePreview = Number(selectedPurchaseSpecRow?.specification.pricePerUnit ?? 0) || 0;
  const carrierTariffPreview = Number(form.carrierTariff) || 0;
  const tonnagePreview = Number(form.netWeight) || Number(form.quantity) || 0;
  const marginPerTonPreview = salePricePreview - purchasePricePreview - carrierTariffPreview;
  const profitPreview = marginPerTonPreview * tonnagePreview;
  const linkedDealForSaleSpec = selectedSaleSpecRow
    ? deals?.find(
        (d) =>
          d.id === selectedSaleSpecRow.specification.dealId ||
          d.saleSpecificationId === selectedSaleSpecRow.specification.id
      )
    : undefined;

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold text-foreground" style={{ fontFamily: "'Playfair Display', serif" }}>
            Накладные (ТТН)
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {list?.length ?? 0} документов · ТТН создаётся только из продажной спецификации и сращивается с закупочной
          </p>
        </div>
        <Button onClick={openCreate} size="sm" className="gap-2">
          <Plus className="w-4 h-4" />
          Оформить ТТН из спеки
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Поиск по номеру или участнику..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={statusFilter || "all"} onValueChange={(value) => setStatusFilter(value === "all" ? "" : value)}>
          <SelectTrigger className="w-44"><SelectValue placeholder="Все статусы" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Все статусы</SelectItem>
            {Object.entries(WAYBILL_STATUSES).map(([key, value]) => (
              <SelectItem key={key} value={key}>{value.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {specFilterId !== null && (() => {
          const matchedSpec = specifications?.find((s) => s.specification.id === specFilterId);
          const specLabel = matchedSpec ? `СП № ${matchedSpec.specification.number}` : `#${specFilterId}`;
          return (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900">
              <span>Фильтр: {specLabel}</span>
              <button
                type="button"
                onClick={() => setSpecFilterId(null)}
                className="rounded-full p-0.5 hover:bg-emerald-100 text-emerald-800"
                aria-label="Сбросить фильтр по спецификации"
                title="Сбросить фильтр"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })()}
      </div>

      <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-muted-foreground text-sm">Загрузка...</div>
        ) : !list?.length ? (
          <div className="p-12 text-center">
            <Truck className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">Накладные не найдены</p>
            <Button variant="outline" size="sm" onClick={openCreate} className="mt-4">Оформить первую из спеки</Button>
          </div>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground uppercase">№ ТТН / Спеки</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground uppercase hidden md:table-cell">СХТП → Экспортер</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground uppercase hidden lg:table-cell">Перевозчик / Тариф</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground uppercase hidden xl:table-cell">План / факт</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground uppercase">Статус</th>
                <th className="px-4 py-3 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {list.map((waybill) => {
                const statusInfo = WAYBILL_STATUSES[waybill.status as keyof typeof WAYBILL_STATUSES];
                const planVariance = getWeightVariance(waybill.quantity, waybill.dispatchedWeight);
                const receiptVariance = getWeightVariance(waybill.dispatchedWeight, waybill.receivedWeight);
                const saleSpec = waybill.specificationId
                  ? specifications?.find((s) => s.specification.id === waybill.specificationId)
                  : undefined;
                const purchaseSpec = waybill.purchaseSpecificationId
                  ? specifications?.find((s) => s.specification.id === waybill.purchaseSpecificationId)
                  : undefined;
                return (
                  <tr key={waybill.id} className="hover:bg-muted/20 transition-colors group">
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => setDetailsId(waybill.id)} className="text-left">
                        <p className="text-sm font-medium font-mono hover:text-primary">№ {waybill.number}</p>
                        <p className="text-xs text-muted-foreground">{waybill.cargoName || formatDate(waybill.waybillDate)}</p>
                        {(saleSpec || purchaseSpec) && (
                          <p className="text-[11px] text-emerald-800 mt-0.5">
                            {purchaseSpec ? `Зак. СП №${purchaseSpec.specification.number}` : "Без зак. СП"}
                            {" → "}
                            {saleSpec ? `Прод. СП №${saleSpec.specification.number}` : "Без прод. СП"}
                          </p>
                        )}
                      </button>
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell text-sm">
                      {waybill.supplierName ?? "—"} <span className="text-muted-foreground">→</span> {waybill.buyerName ?? "—"}
                    </td>
                    <td className="px-4 py-3 hidden lg:table-cell">
                      <p className="text-sm">{waybill.carrierName ?? "—"}</p>
                      <p className="text-xs text-muted-foreground font-mono">
                        {[waybill.tractorNumber, waybill.trailerNumber].filter(Boolean).join(" / ")}
                      </p>
                      {waybill.carrierTariff && (
                        <p className="text-[11px] text-amber-800 font-medium mt-0.5">
                          Тариф: {Number(waybill.carrierTariff).toLocaleString("ru-RU")} ₽/т (в сделку)
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 hidden xl:table-cell text-sm">
                      <p>План: {formatWeight(waybill.quantity)}</p>
                      {waybill.dispatchedWeight && waybill.receivedWeight ? (
                        <>
                          <p className="text-muted-foreground">Отгружено: {formatWeight(waybill.dispatchedWeight)}</p>
                          <p className="text-muted-foreground">Принято: {formatWeight(waybill.receivedWeight)}</p>
                          {planVariance && (
                            <p className={planVariance.difference === 0 ? "text-muted-foreground" : planVariance.difference > 0 ? "text-emerald-700" : "text-red-700"}>
                              От плана: {formatSignedWeight(planVariance.difference)} ({planVariance.percent > 0 ? "+" : ""}{planVariance.percent.toFixed(1)}%)
                            </p>
                          )}
                          {receiptVariance && (
                            <p className={receiptVariance.difference === 0 ? "text-muted-foreground" : receiptVariance.difference > 0 ? "text-emerald-700" : "text-red-700"}>
                              Приёмка: {formatSignedWeight(receiptVariance.difference)} ({receiptVariance.percent > 0 ? "+" : ""}{receiptVariance.percent.toFixed(1)}%)
                            </p>
                          )}
                        </>
                      ) : (
                        <p className="text-xs text-muted-foreground">Вес не зафиксирован</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {waybill.status === "delivered" ? (
                        <StatusBadge label={statusInfo?.label ?? waybill.status} color={statusInfo?.color ?? "bg-slate-100 text-slate-600"} />
                      ) : (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button className="cursor-pointer">
                              <StatusBadge label={statusInfo?.label ?? waybill.status} color={statusInfo?.color ?? "bg-slate-100 text-slate-600"} />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start">
                            {Object.entries(WAYBILL_STATUSES).filter(([key]) => key !== "delivered").map(([key, value]) => (
                              <DropdownMenuItem key={key} onClick={() => updateStatusMutation.mutate({ id: waybill.id, status: key as WaybillStatus })}>
                                <StatusBadge label={value.label} color={value.color} />
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            aria-label={`Действия с ТТН № ${waybill.number}`}
                            title="Действия"
                            className="p-1.5 rounded-md hover:bg-muted text-muted-foreground opacity-70 hover:opacity-100 transition-all"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setDetailsId(waybill.id)}><Eye className="mr-2 w-4 h-4" /> Связи и участники</DropdownMenuItem>
                          {waybill.status !== "delivered" && waybill.status !== "cancelled" && (
                            <DropdownMenuItem onClick={() => openClosure(waybill)}><CheckCircle2 className="mr-2 w-4 h-4" /> Закрыть ТТН</DropdownMenuItem>
                          )}
                          <DropdownMenuItem onClick={() => openEdit(waybill)}><Pencil className="mr-2 w-4 h-4" /> Редактировать</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => openClone(waybill)}><Copy className="mr-2 w-4 h-4" /> Дублировать на новый рейс</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => { window.open(API_ENDPOINTS.waybills.print(waybill.id), "_blank"); }}><FileSpreadsheet className="mr-2 w-4 h-4" /> Печатная форма СП-31</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => { window.location.href = API_ENDPOINTS.waybills.xlsx(waybill.id); }}><FileSpreadsheet className="mr-2 w-4 h-4" /> Скачать ТТН XLSX</DropdownMenuItem>
                          <DropdownMenuItem className="text-destructive" onClick={() => {
                            if (confirm("Удалить накладную?")) deleteMutation.mutate({ id: waybill.id });
                          }}>
                            <Trash2 className="mr-2 w-4 h-4" /> Удалить
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[94vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>{editId ? "Редактировать ТТН" : "Оформить ТТН из продажной спецификации"}</DialogTitle>
            <DialogDescription>
              Основа — продажная спецификация (с экспортером). Внутри выберите СХТП и его закупочную спецификацию, а также тариф перевозки ₽/т для просчёта сделки.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 py-2">
            <section className="rounded-xl border border-emerald-200 bg-emerald-50/30 p-4">
              <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <Link2 className="text-emerald-700 w-4 h-4" />
                  <h2 className="text-sm font-semibold">1. Основа ТТН — Продажная спецификация (Экспортер) *</h2>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => openQuickContract("sale")}
                    className="text-xs text-primary hover:underline cursor-pointer"
                  >
                    + договор реализации
                  </button>
                  <button
                    type="button"
                    onClick={() => openQuickSpec("sale")}
                    className="text-xs text-primary hover:underline cursor-pointer"
                  >
                    + продажная спека
                  </button>
                </div>
              </div>

              {!saleSpecifications.length ? (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-2">
                  <p className="font-medium">
                    В системе пока нет продажных спецификаций. ТТН можно сформировать только из продажной спецификации с экспортером.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="outline" className="h-7 text-xs bg-white" onClick={() => openQuickParty("buyer")}>
                      + Добавить экспортера
                    </Button>
                    <Button type="button" size="sm" variant="outline" className="h-7 text-xs bg-white" onClick={() => openQuickContract("sale")}>
                      + Договор реализации
                    </Button>
                    <Button type="button" size="sm" variant="outline" className="h-7 text-xs bg-white" onClick={() => openQuickSpec("sale")}>
                      + Продажная спека
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,2fr)_minmax(10rem,1fr)]">
                  <div className="min-w-0">
                    <Label>Продажная спецификация (с экспортером) *</Label>
                    <Select value={form.specificationId} onValueChange={handleSaleSpecChange}>
                      <SelectTrigger className="mt-1 bg-white">
                        <SelectValue placeholder="Выберите продажную спецификацию" />
                      </SelectTrigger>
                      <SelectContent>
                        {saleSpecifications.map((row) => (
                          <SelectItem key={row.specification.id} value={String(row.specification.id)}>
                            СП № {row.specification.number} (Дог. {row.contract?.number ?? "—"}) — {row.counterparty?.shortName ?? row.counterparty?.name ?? "Экспортер"}
                            {row.specification.cargoName ? ` · ${row.specification.cargoName}` : ""}
                            {row.specification.pricePerUnit ? ` · ${Number(row.specification.pricePerUnit).toLocaleString("ru-RU")} ₽/т` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="min-w-0">
                    <Label>Дата ТТН</Label>
                    <Input type="date" value={form.waybillDate} onChange={field("waybillDate")} className="mt-1 bg-white" />
                  </div>
                </div>
              )}

              {selectedSaleSpecRow && (
                <div className="mt-3 rounded-lg border border-emerald-200 bg-white p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="font-semibold text-foreground">
                      Экспортер (покупатель): {selectedSaleSpecRow.counterparty?.shortName ?? selectedSaleSpecRow.counterparty?.name ?? "—"}
                    </div>
                    <div className="text-muted-foreground">
                      Договор реализации № {selectedSaleSpecRow.contract?.number ?? "—"} · Спека № {selectedSaleSpecRow.specification.number}
                      {selectedSaleSpecRow.specification.pricePerUnit
                        ? ` · Цена продажи: ${Number(selectedSaleSpecRow.specification.pricePerUnit).toLocaleString("ru-RU")} ₽/т`
                        : ""}
                      {selectedSaleSpecRow.specification.volumeTotal
                        ? ` · Объём: ${selectedSaleSpecRow.specification.volumeShipped ?? "0"} / ${selectedSaleSpecRow.specification.volumeTotal} т`
                        : ""}
                    </div>
                  </div>
                  {linkedDealForSaleSpec && props.onOpenDeal && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => {
                        setDialogOpen(false);
                        props.onOpenDeal?.(linkedDealForSaleSpec.id);
                      }}
                    >
                      ⇄ Сделка № {linkedDealForSaleSpec.number}
                    </Button>
                  )}
                </div>
              )}

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                <ScanAttachments
                  entityType="contract"
                  entityId={form.contractId ? Number(form.contractId) : null}
                  documentKind="contract_scan"
                  title="Сканы продажного договора"
                  compact
                />
                <ScanAttachments
                  entityType="contract"
                  entityId={form.contractId ? Number(form.contractId) : null}
                  documentKind="specification_scan"
                  specificationId={form.specificationId ? Number(form.specificationId) : null}
                  title="Сканы продажной спецификации"
                  compact
                />
              </div>
            </section>

            <section className="rounded-xl border border-amber-200 bg-amber-50/25 p-4">
              <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <Building2 className="text-amber-700 w-4 h-4" />
                  <h2 className="text-sm font-semibold">2. Сращивание с закупкой — СХТП и закупочная спецификация *</h2>
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                  <button
                    type="button"
                    onClick={() => openQuickParty("supplier")}
                    className="text-xs text-primary hover:underline cursor-pointer"
                  >
                    + добавить СХТП
                  </button>
                  <button
                    type="button"
                    onClick={() => openQuickContract("purchase")}
                    className="text-xs text-primary hover:underline cursor-pointer"
                  >
                    + договор закупки
                  </button>
                  <button
                    type="button"
                    onClick={() => openQuickSpec("purchase")}
                    className="text-xs text-primary hover:underline cursor-pointer"
                  >
                    + закупочная спека
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="min-w-0">
                  <Label>Фильтр по СХТП (продавцу)</Label>
                  <Select value={form.sellerFilterId || "all"} onValueChange={handleSellerFilterChange}>
                    <SelectTrigger className="mt-1 bg-white">
                      <SelectValue placeholder="Все СХТП" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Все продавцы (СХТП)</SelectItem>
                      {sellerCounterparties.map((party) => (
                        <SelectItem key={party.id} value={String(party.id)}>
                          {party.shortName ?? party.name}{party.inn ? ` (ИНН ${party.inn})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="min-w-0">
                  <Label>Закупочная спецификация (СХТП) *</Label>
                  <Select value={form.purchaseSpecificationId} onValueChange={handlePurchaseSpecChange}>
                    <SelectTrigger className="mt-1 bg-white">
                      <SelectValue placeholder="Выберите закупочную спеку (СХТП)" />
                    </SelectTrigger>
                    <SelectContent>
                      {filteredPurchaseSpecifications.map((row) => (
                        <SelectItem key={row.specification.id} value={String(row.specification.id)}>
                          СП № {row.specification.number} (Дог. {row.contract?.number ?? "—"}) — {row.counterparty?.shortName ?? row.counterparty?.name ?? "СХТП"}
                          {row.specification.cargoName ? ` · ${row.specification.cargoName}` : ""}
                          {row.specification.pricePerUnit ? ` · ${Number(row.specification.pricePerUnit).toLocaleString("ru-RU")} ₽/т` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {!purchaseSpecifications.length && (
                <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                  Нет закупочных спецификаций. Добавьте СХТП, договор закупки и закупочную спеку кнопками выше — её цена и продавец подтянутся в сделку.
                </div>
              )}

              {selectedPurchaseSpecRow && (
                <div className="mt-3 rounded-lg border border-amber-200 bg-white p-3 text-xs space-y-0.5">
                  <div className="font-semibold text-foreground">
                    СХТП (продавец): {selectedPurchaseSpecRow.counterparty?.shortName ?? selectedPurchaseSpecRow.counterparty?.name ?? form.supplierName}
                  </div>
                  <div className="text-muted-foreground">
                    Договор закупки № {selectedPurchaseSpecRow.contract?.number ?? "—"} · Спека № {selectedPurchaseSpecRow.specification.number}
                    {selectedPurchaseSpecRow.specification.pricePerUnit
                      ? ` · Цена закупки: ${Number(selectedPurchaseSpecRow.specification.pricePerUnit).toLocaleString("ru-RU")} ₽/т`
                      : ""}
                    {selectedPurchaseSpecRow.specification.loadingAddress
                      ? ` · Погрузка: ${selectedPurchaseSpecRow.specification.loadingAddress}`
                      : ""}
                  </div>
                </div>
              )}

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                <ScanAttachments
                  entityType="contract"
                  entityId={form.purchaseContractId ? Number(form.purchaseContractId) : null}
                  documentKind="contract_scan"
                  title="Сканы закупочного договора"
                  compact
                />
                <ScanAttachments
                  entityType="contract"
                  entityId={form.purchaseContractId ? Number(form.purchaseContractId) : null}
                  documentKind="specification_scan"
                  specificationId={form.purchaseSpecificationId ? Number(form.purchaseSpecificationId) : null}
                  title="Сканы закупочной спецификации"
                  compact
                />
              </div>
            </section>

            <section className="rounded-xl border border-border p-4 space-y-4">
              <div className="flex items-center gap-2"><Calculator className="text-teal-700 w-4 h-4" /><h2 className="text-sm font-semibold">3. Перевозчик, стоимость перевозки (₽/т для сделки) и участники</h2></div>

              <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 grid grid-cols-1 md:grid-cols-[240px_1fr] gap-4 items-center">
                <div>
                  <Label className="text-amber-950 font-semibold">Стоимость перевозки, ₽/т (в сделку)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.carrierTariff}
                    onChange={field("carrierTariff")}
                    placeholder={`Например, ${DEFAULT_DEAL_CARRIER_TARIFF}`}
                    className="mt-1 bg-white font-mono"
                  />
                  <p className="mt-1 text-[11px] text-amber-900">
                    Не выводится в печатную ТТН (СП-31 / XLSX) — только для расчёта маржи в сделке.
                  </p>
                </div>
                <div className="rounded-lg border border-amber-200 bg-white p-3 text-xs grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <span className="text-muted-foreground block text-[10.5px] uppercase">Продажа</span>
                    <b className="text-sm">{salePricePreview > 0 ? `${salePricePreview.toLocaleString("ru-RU")} ₽/т` : "—"}</b>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[10.5px] uppercase">Закупка СХТП</span>
                    <b className="text-sm">{purchasePricePreview > 0 ? `${purchasePricePreview.toLocaleString("ru-RU")} ₽/т` : "—"}</b>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[10.5px] uppercase">Перевозка</span>
                    <b className="text-sm">{carrierTariffPreview > 0 ? `${carrierTariffPreview.toLocaleString("ru-RU")} ₽/т` : "0 ₽/т"}</b>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[10.5px] uppercase">Маржа рейса M</span>
                    <b className={`text-sm ${marginPerTonPreview > 0 ? "text-emerald-700" : marginPerTonPreview < 0 ? "text-red-700" : "text-foreground"}`}>
                      {salePricePreview > 0 || purchasePricePreview > 0
                        ? `${marginPerTonPreview >= 0 ? "+" : ""}${marginPerTonPreview.toLocaleString("ru-RU")} ₽/т`
                        : "—"}
                    </b>
                    {tonnagePreview > 0 && (salePricePreview > 0 || purchasePricePreview > 0) && (
                      <span className="block text-[10.5px] text-muted-foreground">
                        Рейс ({tonnagePreview} т): {profitPreview >= 0 ? "+" : ""}{Math.round(profitPreview).toLocaleString("ru-RU")} ₽
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <PartySelector label={WAYBILL_PARTY_LABELS.carrier} value={form.carrierId} manualName={form.carrierName} counterparties={counterparties} onSelect={(value) => handlePartySelect("carrier", value)} onManualName={(value) => setManualPartyName("carrier", value)} onAdd={() => openQuickParty("carrier")} />
                <div>
                  <Label>Водитель</Label>
                  <Input value={form.driverName} onChange={field("driverName")} placeholder="Фамилия, имя, отчество" className="mt-1" />
                </div>
                <PartySelector label={WAYBILL_PARTY_LABELS.vehicleOwner} value={form.vehicleOwnerId} manualName={form.vehicleOwnerName} counterparties={counterparties} onSelect={(value) => handlePartySelect("vehicleOwner", value)} onManualName={(value) => setManualPartyName("vehicleOwner", value)} onAdd={() => openQuickParty("vehicleOwner")} />
                <PartySelector label={WAYBILL_PARTY_LABELS.payer} value={form.payerId} manualName={form.payerName} counterparties={counterparties} onSelect={(value) => handlePartySelect("payer", value)} onManualName={(value) => setManualPartyName("payer", value)} onAdd={() => openQuickParty("payer")} />
                <PartySelector label={WAYBILL_PARTY_LABELS.supplier} value={form.supplierId} manualName={form.supplierName} counterparties={counterparties} onSelect={(value) => handlePartySelect("supplier", value)} onManualName={(value) => setManualPartyName("supplier", value)} onAdd={() => openQuickParty("supplier")} />
                <PartySelector label={WAYBILL_PARTY_LABELS.buyer} value={form.buyerId} manualName={form.buyerName} counterparties={counterparties} onSelect={(value) => handlePartySelect("buyer", value)} onManualName={(value) => setManualPartyName("buyer", value)} onAdd={() => openQuickParty("buyer")} />
              </div>
            </section>

            <section className="rounded-xl border border-border p-4">
              <div className="flex items-center gap-2 mb-3"><Truck className="text-violet-600 w-4 h-4" /><h2 className="text-sm font-semibold">4. Транспорт, маршрут и основание для печати СП-31</h2></div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div><Label>Марка автомобиля</Label><Input value={form.vehicleMake} onChange={field("vehicleMake")} className="mt-1" /></div>
                <div><Label>Госномер тягача</Label><Input value={form.tractorNumber} onChange={field("tractorNumber")} className="mt-1 font-mono uppercase" /></div>
                <div><Label>Госномер прицепа</Label><Input value={form.trailerNumber} onChange={field("trailerNumber")} className="mt-1 font-mono uppercase" /></div>
                <div><Label>Путевой лист №</Label><Input value={form.tripSheetNumber} onChange={field("tripSheetNumber")} className="mt-1" /></div>
                <div className="col-span-2"><Label>Пункт погрузки</Label><Input value={form.loadingAddress} onChange={field("loadingAddress")} className="mt-1" /></div>
                <div className="col-span-2"><Label>Пункт разгрузки</Label><Input value={form.unloadingAddress} onChange={field("unloadingAddress")} className="mt-1" /></div>
                <div className="col-span-2 md:col-span-4">
                  <Label>Основание в строке «Приложение» печатной ТТН (СП-31 / XLSX)</Label>
                  <Select
                    value={form.printBasisKind}
                    onValueChange={(value) => setForm((previous) => ({ ...previous, printBasisKind: value as PrintBasisKind }))}
                  >
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sale">{PRINT_BASIS_LABELS.sale}</SelectItem>
                      <SelectItem value="purchase">{PRINT_BASIS_LABELS.purchase}</SelectItem>
                      <SelectItem value="carriage">{PRINT_BASIS_LABELS.carriage}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-border p-4">
              <div className="flex items-center gap-2 mb-3"><Package className="text-amber-600 w-4 h-4" /><h2 className="text-sm font-semibold">5. Груз и весовые характеристики</h2></div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="col-span-2"><Label>Наименование культуры *</Label><Input value={form.cargoName} onChange={field("cargoName")} className="mt-1" /></div>
                <div><Label>Сорт / класс</Label><Input value={form.cargoGrade} onChange={field("cargoGrade")} className="mt-1" /></div>
                <div><Label>Плановый вес рейса, т</Label><Input value={form.quantity} onChange={field("quantity")} type="number" step="0.001" placeholder="Например, 25" className="mt-1 font-mono" /></div>
                <div><Label>Брутто, т</Label><Input value={form.grossWeight} onChange={(event) => handleWeightChange("grossWeight", event.target.value)} type="number" step="0.001" className="mt-1 font-mono" /></div>
                <div><Label>Тара, т</Label><Input value={form.tareWeight} onChange={(event) => handleWeightChange("tareWeight", event.target.value)} type="number" step="0.001" className="mt-1 font-mono" /></div>
                <div><Label>Нетто, т</Label><Input value={form.netWeight} onChange={field("netWeight")} type="number" step="0.001" className="mt-1 font-mono bg-muted/50" /></div>
                <div><Label>Влажность / Сор, %</Label><div className="flex gap-1.5 mt-1"><Input value={form.moisturePercent} onChange={field("moisturePercent")} placeholder="Вл." type="number" step="0.01" /><Input value={form.impurityPercent} onChange={field("impurityPercent")} placeholder="Сор" type="number" step="0.01" /></div></div>
              </div>
            </section>

            <section className="rounded-xl border border-border p-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><Label>Декларации, сертификаты, приложения</Label><Textarea value={form.declarationInfo} onChange={field("declarationInfo")} rows={2} className="mt-1 resize-none" /></div>
                <div><Label>Примечания</Label><Textarea value={form.notes} onChange={field("notes")} rows={2} className="mt-1 resize-none" /></div>
                <div>
                  <Label>Статус</Label>
                  <Select
                    value={form.status}
                    disabled={Boolean(editId)}
                    onValueChange={(value) => setForm((previous) => ({ ...previous, status: value as WaybillStatus }))}
                  >
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {form.status === "delivered" ? (
                        <SelectItem value="delivered">{WAYBILL_STATUSES.delivered.label}</SelectItem>
                      ) : (
                        Object.entries(WAYBILL_STATUSES).filter(([key]) => key !== "delivered").map(([key, value]) => <SelectItem key={key} value={key}>{value.label}</SelectItem>)
                      )}
                    </SelectContent>
                  </Select>
                  {editId && (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Статус меняется в списке ТТН или через «Закрыть ТТН».
                    </p>
                  )}
                </div>
              </div>
            </section>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Отмена</Button>
            <Button onClick={handleSubmit} disabled={createMutation.isPending || updateMutation.isPending}>
              {editId ? "Сохранить" : "Создать ТТН"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={closureOpen} onOpenChange={(open) => {
        setClosureOpen(open);
        if (!open) setClosingWaybill(null);
      }}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Закрыть ТТН № {closingWaybill?.number ?? ""}</DialogTitle>
            <DialogDescription>Зафиксируйте вес при отгрузке и вес, принятый покупателем.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><Label>Нетто, т</Label><div className="mt-1 flex h-9 items-center rounded-md border border-input bg-muted/40 px-3 text-sm font-medium">{formatWeight(closingWaybill?.netWeight ?? closingWaybill?.quantity)}</div></div>
              <div><Label>Дата закрытия</Label><Input type="date" value={closureForm.closedAt} onChange={(event) => setClosureForm((previous) => ({ ...previous, closedAt: event.target.value }))} className="mt-1" /></div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><Label>Отгружено, т *</Label><Input value={closureForm.dispatchedWeight} onChange={(event) => setClosureForm((previous) => ({ ...previous, dispatchedWeight: event.target.value }))} type="number" min="0" step="0.001" className="mt-1 font-mono" /></div>
              <div><Label>Принято покупателем, т *</Label><Input value={closureForm.receivedWeight} onChange={(event) => setClosureForm((previous) => ({ ...previous, receivedWeight: event.target.value }))} type="number" min="0" step="0.001" className="mt-1 font-mono" /></div>
            </div>
            {(() => {
              const planVariance = getWeightVariance(closingWaybill?.quantity, closureForm.dispatchedWeight);
              const receiptVariance = getWeightVariance(closureForm.dispatchedWeight, closureForm.receivedWeight);
              if (!planVariance && !receiptVariance) return null;
              return (
                <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
                  {planVariance && <p className="font-medium">Отгружено к плану: <span className={planVariance.difference === 0 ? "text-foreground" : planVariance.difference > 0 ? "text-emerald-700" : "text-red-700"}>{formatSignedWeight(planVariance.difference)} ({planVariance.percent > 0 ? "+" : ""}{planVariance.percent.toFixed(1)}%)</span></p>}
                  {receiptVariance && <p className="mt-1 font-medium">Принято к отгрузке: <span className={receiptVariance.difference === 0 ? "text-foreground" : receiptVariance.difference > 0 ? "text-emerald-700" : "text-red-700"}>{formatSignedWeight(receiptVariance.difference)} ({receiptVariance.percent > 0 ? "+" : ""}{receiptVariance.percent.toFixed(1)}%)</span></p>}
                </div>
              );
            })()}
            <div><Label>Комментарий по закрытию</Label><Textarea value={closureForm.closureNotes} onChange={(event) => setClosureForm((previous) => ({ ...previous, closureNotes: event.target.value }))} rows={3} className="mt-1 resize-none" /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClosureOpen(false)}>Отмена</Button>
            <Button onClick={submitClosure} disabled={closeMutation.isPending}><CheckCircle2 /> Закрыть ТТН</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={quickPartyOpen} onOpenChange={setQuickPartyOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Новый контрагент</DialogTitle>
            <DialogDescription>После сохранения будет выбран как «{WAYBILL_PARTY_LABELS[quickPartyRole]}».</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2"><Label>Полное наименование *</Label><Input value={quickParty.name} onChange={(event) => setQuickParty((previous) => ({ ...previous, name: event.target.value }))} className="mt-1" /></div>
            <div><Label>Краткое наименование</Label><Input value={quickParty.shortName} onChange={(event) => setQuickParty((previous) => ({ ...previous, shortName: event.target.value }))} className="mt-1" /></div>
            <div>
              <Label>Тип</Label>
              <Select value={quickParty.type} onValueChange={(value) => setQuickParty((previous) => ({ ...previous, type: value as CounterpartyOrgType }))}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="legal">Организация</SelectItem><SelectItem value="sole_trader">ИП</SelectItem><SelectItem value="individual">Физлицо</SelectItem></SelectContent>
              </Select>
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <Label>ИНН</Label>
                {(quickParty.inn.replace(/\D/g, "").length === 10 || quickParty.inn.replace(/\D/g, "").length === 12) && (
                  <button
                    type="button"
                    onClick={handleManualQuickPartyInnLookup}
                    disabled={quickPartyLoading}
                    className="text-xs text-primary hover:underline font-medium"
                  >
                    {quickPartyLoading ? "Поиск..." : "Найти по ИНН"}
                  </button>
                )}
              </div>
              <Input
                value={quickParty.inn}
                onChange={(event) => handleQuickPartyInnChange(event.target.value)}
                placeholder="10 или 12 цифр"
                maxLength={12}
                className="mt-1 font-mono"
              />
            </div>
            <div><Label>ОКПО</Label><Input value={quickParty.okpo} onChange={(event) => setQuickParty((previous) => ({ ...previous, okpo: event.target.value }))} className="mt-1 font-mono" /></div>
            {quickPartyLoading && (
              <div className="col-span-2 text-xs bg-blue-50 text-blue-700 p-2 rounded border border-blue-200">
                Поиск организации по ИНН через DaData / ЕГРЮЛ...
              </div>
            )}
            {quickPartyInfo && (
              <div className="col-span-2 text-xs bg-green-50 text-green-800 p-2 rounded border border-green-200 flex justify-between items-center gap-2 flex-wrap">
                <div>
                  <span className="font-semibold">{quickPartyInfo.shortName || quickPartyInfo.name}</span>
                  {quickPartyInfo.ogrn ? <span className="ml-2 text-muted-foreground font-mono">ОГРН: {quickPartyInfo.ogrn}</span> : null}
                </div>
                <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-black/5">
                  {PARTY_LOOKUP_SOURCE_LABELS[quickPartyInfo.source]}
                </span>
              </div>
            )}
            {quickPartyError && (
              <div className="col-span-2 text-xs bg-red-50 text-red-700 p-2 rounded border border-red-200">
                {quickPartyError}
              </div>
            )}
            <div className="col-span-2"><Label>Юридический адрес</Label><Input value={quickParty.legalAddress} onChange={(event) => setQuickParty((previous) => ({ ...previous, legalAddress: event.target.value }))} className="mt-1" /></div>
            <div className="col-span-2"><Label>Фактический адрес</Label><Input value={quickParty.actualAddress} onChange={(event) => setQuickParty((previous) => ({ ...previous, actualAddress: event.target.value }))} className="mt-1" /></div>
            <div><Label>Телефон</Label><Input value={quickParty.phone} onChange={(event) => setQuickParty((previous) => ({ ...previous, phone: event.target.value }))} className="mt-1" /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setQuickPartyOpen(false)}>Отмена</Button>
            <Button onClick={handleQuickPartySubmit} disabled={createPartyMutation.isPending}>Добавить и выбрать</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={quickContractOpen} onOpenChange={setQuickContractOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Новый договор</DialogTitle>
            <DialogDescription>
              Договор будет сохранён в реестре и сразу выбран для оформления ТТН.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2">
            <div className="col-span-2">
              <Label>Номер договора *</Label>
              <Input
                value={quickContract.number}
                onChange={(e) => setQuickContract((prev) => ({ ...prev, number: e.target.value }))}
                placeholder="Например, ДГ-2026-01"
                className="mt-1"
              />
            </div>
            <div>
              <Label>Вид договора</Label>
              <Select
                value={quickContract.contractKind}
                onValueChange={(val: "purchase" | "sale" | "carriage") =>
                  setQuickContract((prev) => ({ ...prev, contractKind: val, counterpartyId: "" }))
                }
              >
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="purchase">{CONTRACT_KIND_LABELS.purchase} (с продавцом)</SelectItem>
                  <SelectItem value="sale">{CONTRACT_KIND_LABELS.sale} (с покупателем)</SelectItem>
                  <SelectItem value="carriage">{CONTRACT_KIND_LABELS.carriage} (с перевозчиком)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Тип договора</Label>
              <Select
                value={quickContract.type}
                onValueChange={(val: "framework" | "one_time" | "service") =>
                  setQuickContract((prev) => ({ ...prev, type: val }))
                }
              >
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(CONTRACT_TYPES).map(([key, label]) => (
                    <SelectItem key={key} value={key}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <div className="flex items-center justify-between">
                <Label>Контрагент *</Label>
                <span className="text-[11px] text-muted-foreground">
                  (роль: {quickContract.contractKind === "purchase" ? "продавец" : quickContract.contractKind === "sale" ? "покупатель" : "перевозчик"})
                </span>
              </div>
              <Select
                value={quickContract.counterpartyId}
                onValueChange={(val) => setQuickContract((prev) => ({ ...prev, counterpartyId: val }))}
              >
                <SelectTrigger className="mt-1"><SelectValue placeholder="Выберите контрагента" /></SelectTrigger>
                <SelectContent>
                  {counterparties
                    ?.filter((p) => {
                      const expectedRole = quickContract.contractKind === "purchase" ? "seller" : quickContract.contractKind === "sale" ? "buyer" : "carrier";
                      return p.businessRole === expectedRole;
                    })
                    .map((p) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.shortName ?? p.name} {p.inn ? `(ИНН ${p.inn})` : ""}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              {counterparties?.filter((p) => {
                const expectedRole = quickContract.contractKind === "purchase" ? "seller" : quickContract.contractKind === "sale" ? "buyer" : "carrier";
                return p.businessRole === expectedRole;
              }).length === 0 && (
                <p className="mt-1 text-xs text-amber-600">
                  Нет контрагента с требуемой ролью. Добавьте контрагента перед созданием договора.
                </p>
              )}
            </div>
            <div>
              <Label>Дата договора</Label>
              <Input
                type="date"
                value={quickContract.startDate}
                onChange={(e) => setQuickContract((prev) => ({ ...prev, startDate: e.target.value }))}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Сумма договора, руб.</Label>
              <Input
                value={quickContract.amount}
                onChange={(e) => setQuickContract((prev) => ({ ...prev, amount: e.target.value }))}
                placeholder="Необязательно"
                className="mt-1 font-mono"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setQuickContractOpen(false)}>Отмена</Button>
            <Button onClick={handleQuickContractSubmit} disabled={createContractMutation.isPending}>
              Создать и выбрать
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={quickSpecOpen} onOpenChange={setQuickSpecOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {quickSpecKind === "purchase" ? "Новая закупочная спецификация (СХТП)" : "Новая продажная спецификация (Экспортер)"}
            </DialogTitle>
            <DialogDescription>
              Спецификация зафиксирует условия поставки и сразу подставится в ТТН.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2">
            <div className="col-span-2">
              <Label>Договор *</Label>
              <Select
                value={quickSpec.contractId}
                onValueChange={(val) => setQuickSpec((prev) => ({ ...prev, contractId: val }))}
              >
                <SelectTrigger className="mt-1"><SelectValue placeholder="Выберите договор" /></SelectTrigger>
                <SelectContent>
                  {contracts
                    ?.filter((row) => row.contract.contractKind === quickSpecKind)
                    .map((row) => (
                      <SelectItem key={row.contract.id} value={String(row.contract.id)}>
                        {row.contract.number}{row.counterparty ? ` — ${row.counterparty.shortName ?? row.counterparty.name}` : ""}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <Label>Номер спецификации *</Label>
              <Input
                value={quickSpec.number}
                onChange={(e) => setQuickSpec((prev) => ({ ...prev, number: e.target.value }))}
                placeholder="Например, СП-01"
                className="mt-1"
              />
            </div>
            <div className="col-span-2">
              <Label>Наименование культуры / груза *</Label>
              <Input
                value={quickSpec.cargoName}
                onChange={(e) => setQuickSpec((prev) => ({ ...prev, cargoName: e.target.value }))}
                placeholder="Пшеница 3 класс, ячмень и т.д."
                className="mt-1"
              />
            </div>
            <div>
              <Label>Объём (план), т</Label>
              <Input
                type="number"
                step="0.001"
                value={quickSpec.volumeTotal}
                onChange={(e) => setQuickSpec((prev) => ({ ...prev, volumeTotal: e.target.value }))}
                placeholder="Например, 25.5"
                className="mt-1 font-mono"
              />
            </div>
            <div>
              <Label>Цена за тонну, руб.</Label>
              <Input
                type="number"
                step="0.01"
                value={quickSpec.pricePerUnit}
                onChange={(e) => setQuickSpec((prev) => ({ ...prev, pricePerUnit: e.target.value }))}
                placeholder="Например, 14500"
                className="mt-1 font-mono"
              />
            </div>
            <div className="col-span-2">
              <Label>Пункт погрузки</Label>
              <Input
                value={quickSpec.loadingAddress}
                onChange={(e) => setQuickSpec((prev) => ({ ...prev, loadingAddress: e.target.value }))}
                placeholder="Элеватор / ток / склад"
                className="mt-1"
              />
            </div>
            <div className="col-span-2">
              <Label>Пункт разгрузки</Label>
              <Input
                value={quickSpec.unloadingAddress}
                onChange={(e) => setQuickSpec((prev) => ({ ...prev, unloadingAddress: e.target.value }))}
                placeholder="Порт / комбинат / склад покупателя"
                className="mt-1"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setQuickSpecOpen(false)}>Отмена</Button>
            <Button onClick={handleQuickSpecSubmit} disabled={createSpecMutation.isPending}>
              Создать и выбрать
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={detailsId !== null} onOpenChange={(open) => !open && setDetailsId(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Связи и участники ТТН № {details?.waybill.number ?? ""}</DialogTitle>
            <DialogDescription>Все документы и стороны, задействованные в этой перевозке.</DialogDescription>
          </DialogHeader>
          {details && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/30 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">Продажа (Экспортер)</p>
                  <p className="mt-1 text-sm font-medium">
                    Договор № {details.contract?.number ?? "—"} · Спека № {details.specification?.number ?? "—"}
                  </p>
                  {details.specification?.pricePerUnit && (
                    <p className="text-xs text-muted-foreground">
                      Цена продажи: {Number(details.specification.pricePerUnit).toLocaleString("ru-RU")} ₽/т
                    </p>
                  )}
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50/30 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">Закупка (СХТП)</p>
                  <p className="mt-1 text-sm font-medium">
                    Договор № {details.purchaseContract?.number ?? "—"} · Спека № {details.purchaseSpecification?.number ?? "—"}
                  </p>
                  {details.purchaseSpecification?.pricePerUnit && (
                    <p className="text-xs text-muted-foreground">
                      Цена закупки: {Number(details.purchaseSpecification.pricePerUnit).toLocaleString("ru-RU")} ₽/т
                    </p>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-lg border border-border p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Тариф перевозки (для сделки, не в печать)</p>
                  <p className="mt-1 text-sm font-medium">
                    {details.waybill.carrierTariff
                      ? `${Number(details.waybill.carrierTariff).toLocaleString("ru-RU")} ₽/т`
                      : "Не указан"}
                  </p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Основание в печатной ТТН (СП-31)</p>
                  <p className="mt-1 text-sm font-medium">
                    {details.waybill.printBasisKind === "purchase"
                      ? "Закупочный договор и спека (СХТП)"
                      : details.waybill.printBasisKind === "carriage"
                        ? "Договор перевозки (перевозчик)"
                        : "Продажный договор и спека (экспортер)"}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <DetailParty label={WAYBILL_PARTY_LABELS.supplier} party={details.supplier} fallback={details.waybill.supplierName} />
                <DetailParty label={WAYBILL_PARTY_LABELS.buyer} party={details.buyer} fallback={details.waybill.buyerName} />
                <DetailParty label={WAYBILL_PARTY_LABELS.carrier} party={details.carrier} fallback={details.waybill.carrierName} />
                <DetailParty label={WAYBILL_PARTY_LABELS.vehicleOwner} party={details.vehicleOwner} fallback={details.waybill.vehicleOwnerName} />
                <DetailParty label={WAYBILL_PARTY_LABELS.payer} party={details.payer} fallback={details.waybill.payerName} />
                <div className="rounded-lg border border-border p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Водитель и транспорт</p>
                  <p className="mt-1 text-sm font-medium">{details.waybill.driverName || "Не указан"}</p>
                  <p className="text-xs text-muted-foreground">{[details.waybill.vehicleMake, details.waybill.tractorNumber, details.waybill.trailerNumber].filter(Boolean).join(" / ")}</p>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <ScanAttachments
                  entityType="contract"
                  entityId={details.waybill.contractId}
                  documentKind="contract_scan"
                  title="Сканы договора"
                  compact
                />
                <ScanAttachments
                  entityType="contract"
                  entityId={details.waybill.contractId}
                  documentKind="specification_scan"
                  specificationId={details.waybill.specificationId}
                  title="Сканы спецификации / заявки"
                  compact
                />
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Закрытие и вес товара</p>
                {details.waybill.dispatchedWeight && details.waybill.receivedWeight ? (
                  (() => {
                    const planVariance = getWeightVariance(details.waybill.quantity, details.waybill.dispatchedWeight);
                    const receiptVariance = getWeightVariance(details.waybill.dispatchedWeight, details.waybill.receivedWeight);
                    return (
                      <div className="mt-1 text-sm">
                        <p>План: {formatWeight(details.waybill.quantity)} · отгружено: {formatWeight(details.waybill.dispatchedWeight)} · принято: {formatWeight(details.waybill.receivedWeight)}</p>
                        {planVariance && <p className={planVariance.difference === 0 ? "text-muted-foreground" : planVariance.difference > 0 ? "text-emerald-700" : "text-red-700"}>Отгружено к плану: {formatSignedWeight(planVariance.difference)} ({planVariance.percent > 0 ? "+" : ""}{planVariance.percent.toFixed(1)}%)</p>}
                        {receiptVariance && <p className={receiptVariance.difference === 0 ? "text-muted-foreground" : receiptVariance.difference > 0 ? "text-emerald-700" : "text-red-700"}>Принято к отгрузке: {formatSignedWeight(receiptVariance.difference)} ({receiptVariance.percent > 0 ? "+" : ""}{receiptVariance.percent.toFixed(1)}%)</p>}
                        <p className="text-xs text-muted-foreground">Закрыта: {formatDate(details.waybill.closedAt)}</p>
                        {details.waybill.closureNotes && <p className="mt-2 text-sm text-muted-foreground">{details.waybill.closureNotes}</p>}
                      </div>
                    );
                  })()
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground">Вес отгрузки и приёмки пока не внесён.</p>
                )}
              </div>
            </div>
          )}
          <DialogFooter>
            {detailsId && <Button variant="outline" onClick={() => { window.location.href = API_ENDPOINTS.waybills.xlsx(detailsId); }}><FileSpreadsheet /> Скачать ТТН XLSX</Button>}
            <Button onClick={() => setDetailsId(null)}>Закрыть</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
