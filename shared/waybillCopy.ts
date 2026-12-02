import { DEFAULT_CURRENCY, DEFAULT_PACKAGE_TYPE, type PrintBasisKind } from "./const";

export interface WaybillSourceLike {
  id?: number;
  number?: string | null;
  specificationId?: number | null;
  contractId?: number | null;
  purchaseSpecificationId?: number | null;
  purchaseContractId?: number | null;
  supplierId?: number | null;
  supplierName?: string | null;
  loadingAddress?: string | null;
  buyerId?: number | null;
  buyerName?: string | null;
  unloadingAddress?: string | null;
  carrierId?: number | null;
  carrierName?: string | null;
  carrierTariff?: string | null;
  printBasisKind?: PrintBasisKind | null;
  vehicleOwnerId?: number | null;
  vehicleOwnerName?: string | null;
  payerId?: number | null;
  payerName?: string | null;
  driverName?: string | null;
  vehicleMake?: string | null;
  tractorNumber?: string | null;
  trailerNumber?: string | null;
  tripSheetNumber?: string | null;
  routeNumber?: string | null;
  garageNumber?: string | null;
  grossWeight?: string | null;
  tareWeight?: string | null;
  netWeight?: string | null;
  dispatchedWeight?: string | null;
  receivedWeight?: string | null;
  cargoName?: string | null;
  cargoGrade?: string | null;
  impurityPercent?: string | null;
  moisturePercent?: string | null;
  packageType?: string | null;
  quantity?: string | null;
  cargoClass?: string | null;
  pricePerUnit?: string | null;
  currency?: string | null;
  status?: string | null;
  declarationInfo?: string | null;
  notes?: string | null;
}

export interface WaybillClonedFormData {
  specificationId: string;
  contractId: string;
  purchaseSpecificationId: string;
  purchaseContractId: string;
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
  // Cleared transport and weight fields for a new trip:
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
  quantity: string;
  // Preserved cargo and commercial details:
  cargoName: string;
  cargoGrade: string;
  impurityPercent: string;
  moisturePercent: string;
  packageType: string;
  cargoClass: string;
  pricePerUnit: string;
  currency: string;
  status: "draft";
  waybillDate: string;
  declarationInfo: string;
  notes: string;
}

/**
 * Prepares cloned form data for duplicating a waybill.
 * Preserves core contract, party, cargo, and destination details.
 * Clears driver, vehicle, trip sheet, weights, and tonnage for a fresh trip.
 */
export function cloneWaybillForNewTrip(
  source: WaybillSourceLike,
  targetDate?: string
): WaybillClonedFormData {
  return {
    specificationId: source.specificationId ? String(source.specificationId) : "",
    contractId: source.contractId ? String(source.contractId) : "",
    purchaseSpecificationId: source.purchaseSpecificationId ? String(source.purchaseSpecificationId) : "",
    purchaseContractId: source.purchaseContractId ? String(source.purchaseContractId) : "",
    supplierId: source.supplierId ? String(source.supplierId) : "",
    supplierName: source.supplierName ?? "",
    loadingAddress: source.loadingAddress ?? "",
    buyerId: source.buyerId ? String(source.buyerId) : "",
    buyerName: source.buyerName ?? "",
    unloadingAddress: source.unloadingAddress ?? "",
    carrierId: source.carrierId ? String(source.carrierId) : "",
    carrierName: source.carrierName ?? "",
    carrierTariff: source.carrierTariff ?? "",
    printBasisKind: source.printBasisKind ?? "sale",
    vehicleOwnerId: source.vehicleOwnerId ? String(source.vehicleOwnerId) : "",
    vehicleOwnerName: source.vehicleOwnerName ?? "",
    payerId: source.payerId ? String(source.payerId) : "",
    payerName: source.payerName ?? "",

    // Reset transport & tonnage for the new trip ("все кроме номера машины водилы и тонножа")
    driverName: "",
    vehicleMake: "",
    tractorNumber: "",
    trailerNumber: "",
    tripSheetNumber: "",
    routeNumber: source.routeNumber ?? "",
    garageNumber: "",
    grossWeight: "",
    tareWeight: "",
    netWeight: "",
    quantity: "",

    // Preserved cargo and commercial details
    cargoName: source.cargoName ?? "",
    cargoGrade: source.cargoGrade ?? "",
    impurityPercent: source.impurityPercent ?? "",
    moisturePercent: source.moisturePercent ?? "",
    packageType: source.packageType ?? DEFAULT_PACKAGE_TYPE,
    cargoClass: source.cargoClass ?? "",
    pricePerUnit: source.pricePerUnit ?? "",
    currency: source.currency ?? DEFAULT_CURRENCY,
    status: "draft",
    waybillDate: targetDate || new Date().toISOString().split("T")[0],
    declarationInfo: source.declarationInfo ?? "",
    notes: source.notes ?? "",
  };
}
