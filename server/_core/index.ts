import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { getContractById, getDocumentAttachmentById, getOrganizationProfile, getWaybillDetails, migrateDatabase } from "../db";
import { getAttachmentObject, decodeDataUrl } from "../attachmentStorage";
import { generateContractPrintHtml } from "../contractPrintService";
import { generateWaybillPrintHtml } from "../waybillPrintService";
import { generateWaybillXlsx } from "../waybillXlsxService";
import { lookupBankByBik } from "../bankLookupService";
import { lookupPartyByInn } from "../partyLookupService";
import { appRouter } from "../routers";
import { SERVER_CONFIG } from "./config";
import { createContext } from "./context";
import { ENV } from "./env";
import { contractPrintPreviewSchema, parsePositiveIntId } from "./httpValidation";
import { getAuthenticatedUser } from "./passwordAuth";
import { serveStatic } from "./static";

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
  return cleaned || SERVER_CONFIG.downloads.waybillFallbackName;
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

async function findAvailablePort(startPort: number = SERVER_CONFIG.server.port): Promise<number> {
  for (let port = startPort; port < startPort + SERVER_CONFIG.server.portScanRange; port++) {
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
  app.set("trust proxy", SERVER_CONFIG.server.trustProxyHops);
  // Configure body parser with appropriate size limit for file uploads (up to 15MB file in base64 is ~20MB)
  app.use(express.json({ limit: SERVER_CONFIG.server.requestBodyLimit }));
  app.use(express.urlencoded({ limit: SERVER_CONFIG.server.requestBodyLimit, extended: true }));
  app.get("/api/health", (_req, res) => {
    res.status(200).json({ ok: true });
  });
  app.use(
    ["/api/attachments", "/api/waybills", "/api/contracts"],
    requireAuthenticatedRequest,
  );
  app.get("/api/attachments/:id/file", async (req, res) => {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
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
      const isSafeInline =
        isInlineRequested &&
        Boolean(attachment.contentType) &&
        SERVER_CONFIG.attachments.safeInlineMimeTypes.has(attachment.contentType.toLowerCase());
      const dispositionType = isSafeInline ? "inline" : "attachment";
      const encodedFileName = encodeURIComponent(
        attachment.fileName || SERVER_CONFIG.attachments.defaultDownloadFileName,
      );

      const applyAttachmentHeaders = () => {
        res.setHeader("Cache-Control", SERVER_CONFIG.httpCache.privateNoStore);
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader(
          "Content-Disposition",
          `${dispositionType}; filename*=UTF-8''${encodedFileName}`,
        );
        res.setHeader(
          "Content-Type",
          isSafeInline && attachment.contentType
            ? attachment.contentType
            : SERVER_CONFIG.attachments.defaultFallbackContentType,
        );
      };

      if (attachment.storageKey) {
        try {
          const { stream, contentLength } = await getAttachmentObject(attachment.storageKey);
          applyAttachmentHeaders();
          if (typeof contentLength === "number" && contentLength >= 0) {
            res.setHeader("Content-Length", String(contentLength));
          }
          stream.on("error", (streamErr) => {
            console.error("Attachment stream error:", streamErr);
            if (!res.headersSent) {
              res.status(500).json({ error: "Failed to stream attachment file" });
            } else {
              res.destroy();
            }
          });
          res.on("close", () => {
            if (!stream.destroyed) {
              stream.destroy();
            }
          });
          stream.pipe(res);
          return;
        } catch (s3Error: any) {
          const isNotFound =
            s3Error?.name === "NoSuchKey" ||
            s3Error?.name === "NotFound" ||
            s3Error?.Code === "NoSuchKey" ||
            s3Error?.$metadata?.httpStatusCode === 404;
          if (isNotFound) {
            if (!attachment.dataUrl) {
              res.status(404).json({ error: "Attachment file not found in storage" });
              return;
            }
            console.warn("Attachment object missing in S3, falling back to dataUrl:", attachment.storageKey);
          } else {
            throw s3Error;
          }
        }
      }

      if (attachment.dataUrl) {
        const buffer = decodeDataUrl(attachment.dataUrl);
        applyAttachmentHeaders();
        res.setHeader("Content-Length", String(buffer.length));
        res.send(buffer);
        return;
      }

      res.status(404).json({ error: "Attachment content not found" });
    } catch (error) {
      console.error("Attachment download error:", error);
      if (!res.headersSent) {
        res.status(500).json({ error: "Failed to get attachment file" });
      }
    }
  });
  // Keep legacy PDF links pointed at the single approved SP-31 print form.
  app.get("/api/waybills/:id/pdf", async (req, res) => {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid ID" });
      return;
    }
    res.redirect(307, `/api/waybills/${id}/print`);
  });

  // Printable grain waybill form based on the SP-31 sample.
  app.get("/api/waybills/:id/print", async (req, res) => {
    try {
      const id = parsePositiveIntId(req.params.id);
      if (!id) {
        res.status(400).json({ error: "Invalid ID" });
        return;
      }
      const details = await getWaybillDetails(id);
      if (!details) {
        res.status(404).json({ error: "Waybill not found" });
        return;
      }

      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", SERVER_CONFIG.httpCache.noStore);
      if (req.query.download === "1") {
        const filename = `${SERVER_CONFIG.downloads.waybillFilePrefix}${safeDownloadName(details.waybill.number)}.html`;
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
      const id = parsePositiveIntId(req.params.id);
      if (!id) {
        res.status(400).json({ error: "Invalid ID" });
        return;
      }
      const details = await getWaybillDetails(id);
      if (!details) {
        res.status(404).json({ error: "Waybill not found" });
        return;
      }

      const filename = `${SERVER_CONFIG.downloads.waybillFilePrefix}${safeDownloadName(details.waybill.number)}.xlsx`;
      const xlsx = await generateWaybillXlsx(details);
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
      res.setHeader("Cache-Control", SERVER_CONFIG.httpCache.noStore);
      res.send(xlsx);
    } catch (err) {
      console.error("Waybill XLSX generation error:", err);
      res.status(500).json({ error: "Failed to generate waybill XLSX" });
    }
  });

  // Contract print form endpoint
  app.get("/api/contracts/:id/print", async (req, res) => {
    try {
      const id = parsePositiveIntId(req.params.id);
      if (!id) {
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
      res.setHeader("Cache-Control", SERVER_CONFIG.httpCache.noStore);
      res.send(html);
    } catch (err) {
      console.error("Contract print generation error:", err);
      res.status(500).json({ error: "Failed to generate contract print form" });
    }
  });

  // Contract print form preview from draft fields (without DB save)
  app.post("/api/contracts/print-preview", async (req, res) => {
    try {
      const parsed = contractPrintPreviewSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid print preview payload" });
        return;
      }

      const html = generateContractPrintHtml({
        contract: parsed.data.contract ?? {},
        counterparty: parsed.data.counterparty ?? null,
        organization: await getOrganizationProfile(),
      });

      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", SERVER_CONFIG.httpCache.noStore);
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
      res.setHeader("Cache-Control", SERVER_CONFIG.httpCache.lookupPublic);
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
      res.setHeader("Cache-Control", SERVER_CONFIG.httpCache.lookupPublic);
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

  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const errObj = err as { type?: string; status?: number } | null;
    if (errObj?.type === "entity.too.large") {
      res.status(413).json({ error: "Request body exceeds maximum allowed size" });
      return;
    }
    if (errObj?.type === "entity.parse.failed" || err instanceof SyntaxError) {
      res.status(400).json({ error: "Malformed request payload" });
      return;
    }
    next(err);
  });

  // development mode uses Vite, production mode uses static files.
  // Keep literal `process.env.NODE_ENV === "development"` so esbuild
  // (`--define:process.env.NODE_ENV='"production"'`) tree-shakes `./vite` and
  // its devDependencies out of the production `dist/index.js` bundle.
  if (process.env.NODE_ENV === "development") {
    const { setupVite } = await import("./vite");
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = SERVER_CONFIG.server.port;
  const port = ENV.isProduction
    ? preferredPort
    : await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, SERVER_CONFIG.server.host, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

startServer().catch(console.error);
