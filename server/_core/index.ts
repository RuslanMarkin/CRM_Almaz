import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import { createServer } from "http";
import { getContractById, getDocumentAttachmentById, getOrganizationProfile, getWaybillDetails, migrateDatabase } from "../db";
import { getAttachmentDownloadUrl, getAttachmentStream, decodeDataUrl } from "../attachmentStorage";
import { generateContractPrintHtml } from "../contractPrintService";
import { generateWaybillPrintHtml } from "../waybillPrintService";
import { generateWaybillXlsx } from "../waybillXlsxService";
import { lookupBankByBik } from "../bankLookupService";
import { lookupPartyByInn } from "../partyLookupService";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic } from "./static";
import { getAuthenticatedUser } from "./passwordAuth";

async function requireAuthenticatedRequest(req: Request, res: Response, next: NextFunction) {
  try {
    if (!(await getAuthenticatedUser(req))) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    next();
  } catch (error) {
    console.error("Request authentication error:", error);
    res.status(500).json({ error: "Authentication unavailable" });
  }
}

function safeDownloadName(value: string): string {
  const cleaned = value
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "waybill";
}

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  await migrateDatabase();
  console.log("[Database] Migrations are up to date");

  const app = express();
  const server = createServer(app);
  app.set("trust proxy", 1);
  // Configure body parser with appropriate size limit for file uploads (up to 15MB file in base64 is ~20MB)
  app.use(express.json({ limit: "25mb" }));
  app.use(express.urlencoded({ limit: "25mb", extended: true }));
  app.get("/api/health", (_req, res) => {
    res.status(200).json({ ok: true });
  });
  app.use(
    ["/api/attachments", "/api/waybills", "/api/contracts"],
    requireAuthenticatedRequest,
  );
  app.get("/api/attachments/:id/file", async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid attachment ID" });
      return;
    }
    try {
      const attachment = await getDocumentAttachmentById(id);
      if (!attachment) {
        res.status(404).json({ error: "Attachment file not found" });
        return;
      }

      const isInlineRequested = req.query.inline === "1" || req.query.view === "1";
      const SAFE_INLINE_MIME_TYPES = new Set([
        "application/pdf",
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
      ]);
      const isSafeInline =
        isInlineRequested &&
        attachment.contentType &&
        SAFE_INLINE_MIME_TYPES.has(attachment.contentType.toLowerCase());
      const dispositionType = isSafeInline ? "inline" : "attachment";
      const encodedFileName = encodeURIComponent(attachment.fileName || "document");

      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader(
        "Content-Disposition",
        `${dispositionType}; filename*=UTF-8''${encodedFileName}`
      );
      if (attachment.contentType) {
        res.setHeader("Content-Type", isSafeInline ? attachment.contentType : "application/octet-stream");
      }

      if (attachment.storageKey) {
        try {
          const downloadUrl = await getAttachmentDownloadUrl(attachment.storageKey);
          res.redirect(302, downloadUrl);
          return;
        } catch (s3Error) {
          console.warn("Direct presigned redirect failed, attempting fallback stream:", s3Error);
          const stream = await getAttachmentStream(attachment.storageKey);
          stream.pipe(res);
          return;
        }
      }

      if (attachment.dataUrl) {
        const buffer = decodeDataUrl(attachment.dataUrl);
        res.setHeader("Content-Length", String(buffer.length));
        res.send(buffer);
        return;
      }

      res.status(404).json({ error: "Attachment content not found" });
    } catch (error) {
      console.error("Attachment download error:", error);
      res.status(500).json({ error: "Failed to get attachment file" });
    }
  });
  // Keep legacy PDF links pointed at the single approved SP-31 print form.
  app.get("/api/waybills/:id/pdf", async (req, res) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) {
      res.status(400).json({ error: "Invalid ID" });
      return;
    }
    res.redirect(307, `/api/waybills/${id}/print`);
  });

  // Printable grain waybill form based on the SP-31 sample.
  app.get("/api/waybills/:id/print", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) {
        res.status(400).json({ error: "Invalid ID" });
        return;
      }
      const details = await getWaybillDetails(id);
      if (!details) {
        res.status(404).json({ error: "Waybill not found" });
        return;
      }

      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      if (req.query.download === "1") {
        const filename = `TTN-${safeDownloadName(details.waybill.number)}.html`;
        res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
      }
      res.send(generateWaybillPrintHtml(details));
    } catch (err) {
      console.error("Waybill print generation error:", err);
      res.status(500).json({ error: "Failed to generate waybill print form" });
    }
  });

  app.get("/api/waybills/:id/xlsx", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) {
        res.status(400).json({ error: "Invalid ID" });
        return;
      }
      const details = await getWaybillDetails(id);
      if (!details) {
        res.status(404).json({ error: "Waybill not found" });
        return;
      }

      const filename = `TTN-${safeDownloadName(details.waybill.number)}.xlsx`;
      const xlsx = await generateWaybillXlsx(details);
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
      res.setHeader("Cache-Control", "no-store");
      res.send(xlsx);
    } catch (err) {
      console.error("Waybill XLSX generation error:", err);
      res.status(500).json({ error: "Failed to generate waybill XLSX" });
    }
  });

  // Contract print form endpoint
  app.get("/api/contracts/:id/print", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) {
        res.status(400).json({ error: "Invalid ID" });
        return;
      }
      const contractData = await getContractById(id);
      if (!contractData) {
        res.status(404).json({ error: "Contract not found" });
        return;
      }

      const html = generateContractPrintHtml({
        contract: contractData.contract,
        counterparty: contractData.counterparty,
        organization: await getOrganizationProfile(),
      });

      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.send(html);
    } catch (err) {
      console.error("Contract print generation error:", err);
      res.status(500).json({ error: "Failed to generate contract print form" });
    }
  });

  // Contract print form preview from draft fields (without DB save)
  app.post("/api/contracts/print-preview", async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        contract?: Record<string, unknown>;
        counterparty?: Record<string, unknown> | null;
      };

      const html = generateContractPrintHtml({
        contract: (body.contract ?? {}) as any,
        counterparty: (body.counterparty ?? null) as any,
        organization: await getOrganizationProfile(),
      });

      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.send(html);
    } catch (err) {
      console.error("Contract print preview generation error:", err);
      res.status(500).json({ error: "Failed to generate contract print preview" });
    }
  });

  // Bank details lookup by BIK (DaData / CBR catalog)
  app.get("/api/bank/:bik", async (req, res) => {
    try {
      const bank = await lookupBankByBik(req.params.bik);
      if (!bank) {
        res.status(404).json({ error: "Банк не найден по указанному БИК" });
        return;
      }
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.json(bank);
    } catch (err) {
      console.error("Bank lookup error:", err);
      res.status(500).json({ error: "Ошибка при получении данных банка" });
    }
  });

  // Company / IE details lookup by INN (DaData / local catalog / EGRUL)
  app.get("/api/party/:inn", async (req, res) => {
    try {
      const party = await lookupPartyByInn(req.params.inn);
      if (!party) {
        res.status(404).json({ error: "Организация не найдена по указанному ИНН" });
        return;
      }
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.json(party);
    } catch (err) {
      console.error("Party lookup error:", err);
      res.status(500).json({ error: "Ошибка при получении данных организации" });
    }
  });

  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    const { setupVite } = await import("./vite");
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port =
    process.env.NODE_ENV === "production"
      ? preferredPort
      : await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

startServer().catch(console.error);
