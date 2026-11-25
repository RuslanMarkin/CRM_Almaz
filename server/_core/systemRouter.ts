import { z } from "zod";
import { adminProcedure, anonymousProcedure, router } from "./trpc";

export const systemRouter = router({
  health: anonymousProcedure
    .input(
      z.object({
        timestamp: z.number().min(0, "timestamp cannot be negative"),
      })
    )
    .query(() => ({
      ok: true,
    })),

  notifyOwner: adminProcedure
    .input(
      z.object({
        title: z.string().min(1, "title is required"),
        content: z.string().min(1, "content is required"),
      })
    )
    .mutation(async () => {
      return {
        success: true,
      } as const;
    }),
});
