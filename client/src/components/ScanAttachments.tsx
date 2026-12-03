import { Button } from "@/components/ui/button";
import { API_ENDPOINTS } from "@/config/api";
import { ATTACHMENT_UPLOAD_CONFIG } from "@/constants/defaults";
import { trpc } from "@/lib/trpc";
import { Download, Eye, Paperclip, Trash2, Upload } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";

export type AttachmentEntityType = "contract" | "specification" | "counterparty" | "organization";
export type AttachmentDocumentKind = "contract_scan" | "specification_scan" | "statutory_document" | "other";

export interface StagedAttachment {
  id: string;
  fileName: string;
  contentType: string;
  size: number;
  dataUrl: string;
}

interface ScanAttachmentsProps {
  entityType: AttachmentEntityType;
  entityId?: number | null;
  documentKind?: AttachmentDocumentKind;
  specificationId?: number | null;
  title?: string;
  compact?: boolean;
  stagedFiles?: StagedAttachment[];
  onStagedFilesChange?: (files: StagedAttachment[]) => void;
}

const acceptedScanTypes = ATTACHMENT_UPLOAD_CONFIG.ACCEPTED_EXTENSIONS;
const maxSize = ATTACHMENT_UPLOAD_CONFIG.MAX_FILE_SIZE_BYTES;

function formatFileSize(size: number) {
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} КБ`;
  return `${(size / 1024 / 1024).toFixed(1)} МБ`;
}

function readAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
    reader.readAsDataURL(file);
  });
}

export function ScanAttachments({
  entityType,
  entityId,
  documentKind,
  specificationId,
  title = "Сканы",
  compact = false,
  stagedFiles,
  onStagedFilesChange,
}: ScanAttachmentsProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const utils = trpc.useUtils();
  const enabled = Boolean(entityId);
  const canAttach = Boolean(entityId || onStagedFilesChange);

  const { data: attachments = [], isLoading } = trpc.attachments.list.useQuery(
    {
      entityType,
      entityId: entityId ?? 0,
      documentKind,
      specificationId: specificationId ?? undefined,
    },
    { enabled },
  );

  const createMutation = trpc.attachments.create.useMutation({
    onSuccess: () => {
      utils.attachments.list.invalidate({ entityType, entityId: entityId ?? 0, documentKind, specificationId: specificationId ?? undefined });
      toast.success("Скан прикреплён");
      if (inputRef.current) inputRef.current.value = "";
    },
    onError: (error) => toast.error(error.message),
  });

  const deleteMutation = trpc.attachments.delete.useMutation({
    onSuccess: () => {
      utils.attachments.list.invalidate({ entityType, entityId: entityId ?? 0, documentKind, specificationId: specificationId ?? undefined });
      toast.success("Скан удалён");
    },
    onError: (error) => toast.error(error.message),
  });

  async function handleFile(file?: File) {
    if (!file) return;
    if (!entityId && !onStagedFilesChange) return;
    if (file.size <= 0) {
      toast.error("Файл пустой. Выберите непустой файл");
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    if (file.size > maxSize) {
      toast.error(`Файл слишком большой. Максимум ${ATTACHMENT_UPLOAD_CONFIG.MAX_FILE_SIZE_MB} МБ`);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    try {
      const dataUrl = await readAsDataUrl(file);
      if (entityId) {
        createMutation.mutate({
          entityType,
          entityId,
          documentKind,
          specificationId: specificationId ?? undefined,
          fileName: file.name,
          contentType: file.type || ATTACHMENT_UPLOAD_CONFIG.DEFAULT_CONTENT_TYPE,
          size: file.size,
          dataUrl,
        });
      } else if (onStagedFilesChange) {
        const newStaged: StagedAttachment = {
          id: `staged-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          fileName: file.name,
          contentType: file.type || ATTACHMENT_UPLOAD_CONFIG.DEFAULT_CONTENT_TYPE,
          size: file.size,
          dataUrl,
        };
        onStagedFilesChange([...(stagedFiles ?? []), newStaged]);
        toast.success("Скан добавлен в список");
        if (inputRef.current) inputRef.current.value = "";
      }
    } catch (error) {
      if (inputRef.current) inputRef.current.value = "";
      const message = error instanceof Error ? error.message : "Не удалось прикрепить файл";
      toast.error(message);
    }
  }

  function openAttachment(url: string, fileName: string) {
    const isDataUrl = url.startsWith("data:");
    if (!isDataUrl) {
      const win = window.open(url, "_blank", "noopener,noreferrer");
      if (!win) {
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName;
        link.click();
      }
      return;
    }

    const win = window.open("", "_blank");
    if (!win) {
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      return;
    }
    win.document.open();
    win.document.write("<!doctype html><html><body style='margin:0'></body></html>");
    win.document.close();
    const iframe = win.document.createElement("iframe");
    iframe.src = url;
    iframe.title = fileName;
    iframe.style.border = "0";
    iframe.style.width = "100%";
    iframe.style.height = "100vh";
    win.document.body.appendChild(iframe);
  }

  function getAttachmentUrl(attachment: (typeof attachments)[number], options?: { inline?: boolean }) {
    return attachment.dataUrl ?? API_ENDPOINTS.attachments.file(attachment.id, options);
  }

  const stagedCount = stagedFiles?.length ?? 0;

  return (
    <div className={compact ? "rounded-lg border border-border p-3" : "rounded-xl border border-border p-4"}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Paperclip className="h-4 w-4 text-muted-foreground" />
          <div>
            <p className="text-sm font-semibold text-foreground">{title}</p>
            <p className="text-xs text-muted-foreground">
              {enabled
                ? `${attachments.length} файл(ов)`
                : onStagedFilesChange
                ? stagedCount > 0
                  ? `${stagedCount} файл(ов) (будут сохранены при создании)`
                  : "Прикрепите скан перед сохранением"
                : "Сохраните запись, чтобы прикрепить скан"}
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-2"
          disabled={!canAttach || createMutation.isPending}
          onClick={() => inputRef.current?.click()}
        >
          <Upload className="h-4 w-4" />
          Прикрепить
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept={acceptedScanTypes}
          className="hidden"
          onChange={(event) => handleFile(event.target.files?.[0])}
        />
      </div>

      {enabled ? (
        <div className="mt-3 space-y-2">
          {isLoading ? (
            <p className="text-xs text-muted-foreground">Загрузка сканов...</p>
          ) : attachments.length === 0 ? (
            <p className="text-xs text-muted-foreground">Сканов пока нет</p>
          ) : (
            attachments.map((attachment) => {
              const downloadUrl = getAttachmentUrl(attachment);
              const previewUrl = getAttachmentUrl(attachment, { inline: true });
              return (
                <div key={attachment.id} className="flex items-center justify-between gap-3 rounded-md bg-muted/40 px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{attachment.fileName}</p>
                    <p className="text-xs text-muted-foreground">{formatFileSize(attachment.size)}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-background hover:text-foreground"
                      onClick={() => openAttachment(previewUrl, attachment.fileName)}
                      title="Открыть"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                    <a
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-background hover:text-foreground"
                      href={downloadUrl}
                      download={attachment.fileName}
                      title="Скачать"
                    >
                      <Download className="h-4 w-4" />
                    </a>
                    <button
                      type="button"
                      disabled={deleteMutation.isPending}
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-background hover:text-destructive disabled:opacity-50"
                      onClick={() => deleteMutation.mutate({ id: attachment.id })}
                      title="Удалить"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : onStagedFilesChange && stagedCount > 0 ? (
        <div className="mt-3 space-y-2">
          {stagedFiles!.map((attachment) => (
            <div key={attachment.id} className="flex items-center justify-between gap-3 rounded-md bg-muted/40 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{attachment.fileName}</p>
                <p className="text-xs text-muted-foreground">{formatFileSize(attachment.size)} (будет сохранён)</p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className="rounded-md p-1.5 text-muted-foreground hover:bg-background hover:text-foreground"
                  onClick={() => openAttachment(attachment.dataUrl, attachment.fileName)}
                  title="Открыть"
                >
                  <Eye className="h-4 w-4" />
                </button>
                <a
                  className="rounded-md p-1.5 text-muted-foreground hover:bg-background hover:text-foreground"
                  href={attachment.dataUrl}
                  download={attachment.fileName}
                  title="Скачать"
                >
                  <Download className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  className="rounded-md p-1.5 text-muted-foreground hover:bg-background hover:text-destructive"
                  onClick={() => {
                    onStagedFilesChange(stagedFiles!.filter((item) => item.id !== attachment.id));
                    toast.success("Скан удалён");
                  }}
                  title="Удалить"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
