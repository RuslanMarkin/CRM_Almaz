import { describe, expect, it, vi } from "vitest";
import { syncSpecificationShippedVolume } from "./db";

describe("syncSpecificationShippedVolume", () => {
  it("calculates the sum of dispatched weights for delivered waybills and updates specification", async () => {
    const mockWhere = vi.fn().mockReturnValue(Promise.resolve([{ total: "142.500" }]));
    const mockFrom = vi.fn().mockReturnValue({ where: mockWhere });
    const mockSelect = vi.fn().mockReturnValue({ from: mockFrom });

    const mockUpdateWhere = vi.fn().mockResolvedValue(undefined);
    const mockSet = vi.fn().mockReturnValue({ where: mockUpdateWhere });
    const mockUpdate = vi.fn().mockReturnValue({ set: mockSet });

    const tx = {
      select: mockSelect,
      update: mockUpdate,
    };

    await syncSpecificationShippedVolume(tx, 42);

    expect(mockSelect).toHaveBeenCalled();
    expect(mockUpdate).toHaveBeenCalled();
    expect(mockSet).toHaveBeenCalledWith({ volumeShipped: "142.500" });
  });

  it("handles null total gracefully by defaulting to 0", async () => {
    const mockWhere = vi.fn().mockReturnValue(Promise.resolve([{ total: null }]));
    const mockFrom = vi.fn().mockReturnValue({ where: mockWhere });
    const mockSelect = vi.fn().mockReturnValue({ from: mockFrom });

    const mockUpdateWhere = vi.fn().mockResolvedValue(undefined);
    const mockSet = vi.fn().mockReturnValue({ where: mockUpdateWhere });
    const mockUpdate = vi.fn().mockReturnValue({ set: mockSet });

    const tx = {
      select: mockSelect,
      update: mockUpdate,
    };

    await syncSpecificationShippedVolume(tx, 42);

    expect(mockSet).toHaveBeenCalledWith({ volumeShipped: "0" });
  });
});
