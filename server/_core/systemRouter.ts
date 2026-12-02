import { z } from "zod";
import { anonymousProcedure, router } from "./trpc";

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
});
