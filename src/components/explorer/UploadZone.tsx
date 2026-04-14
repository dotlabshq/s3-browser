// ================================
// Upload Zone Component
// ================================

"use client";

import { useCallback, useState } from "react";
import { Upload, FileUp, X, Check, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface UploadZoneProps {
  currentPath: string;
  onUploadComplete?: () => void;
  className?: string;
}

interface UploadingFile {
  id: string;
  file: File;
  targetName: string;
  progress: number;
  status: "pending" | "uploading" | "success" | "error";
  error?: string;
}

interface UploadNotice {
  type: "success" | "error";
  message: string;
}

function createUploadId(file: File, index: number) {
  return `${Date.now()}-${index}-${file.name}-${file.size}`;
}

function getExtension(fileName: string) {
  const dotIndex = fileName.lastIndexOf(".");
  if (dotIndex <= 0 || dotIndex === fileName.length - 1) return "";
  return fileName.slice(dotIndex);
}

function normalizeTargetName(upload: UploadingFile) {
  const typedName = upload.targetName.trim();
  if (!typedName) return "";
  if (typedName.includes(".")) return typedName;

  const originalExtension = getExtension(upload.file.name);
  return originalExtension ? `${typedName}${originalExtension}` : typedName;
}

function uploadWithProgress({
  path,
  file,
  fileName,
  onProgress,
}: {
  path: string;
  file: File;
  fileName: string;
  onProgress: (progress: number) => void;
}) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const formData = new FormData();

    formData.set("path", path);
    formData.set("fileName", fileName);
    formData.set("file", file);

    request.open("POST", "/api/files/upload");

    request.upload.onprogress = (event) => {
      if (!event.lengthComputable || event.total === 0) return;
      const percent = Math.round((event.loaded / event.total) * 100);
      onProgress(Math.min(99, Math.max(1, percent)));
    };

    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress(100);
        resolve();
        return;
      }

      try {
        const response = JSON.parse(request.responseText) as {
          error?: string;
          message?: string;
        };
        reject(
          new Error(
            response.message ||
              response.error ||
              `Upload failed with status ${request.status}`
          )
        );
      } catch {
        reject(new Error(`Upload failed with status ${request.status}`));
      }
    };

    request.onerror = () => reject(new Error("Upload failed"));
    request.onabort = () => reject(new Error("Upload cancelled"));
    request.send(formData);
  });
}

export function UploadZone({
  currentPath,
  onUploadComplete,
  className,
}: UploadZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState<UploadingFile[]>([]);
  const [notice, setNotice] = useState<UploadNotice | null>(null);

  const addFiles = useCallback((files: File[]) => {
    if (files.length === 0) return;

    const newUploadingFiles: UploadingFile[] = files.map((file, index) => ({
      id: createUploadId(file, index),
      file,
      targetName: file.name,
      progress: 0,
      status: "pending",
    }));

    setUploadingFiles((prev) => [...prev, ...newUploadingFiles]);
    setNotice({
      type: "success",
      message:
        files.length === 1
          ? "File ready. You can rename it before upload."
          : `${files.length} files ready. You can rename them before upload.`,
    });
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const uploadFile = useCallback(
    async (upload: UploadingFile) => {
      const fileName = normalizeTargetName(upload);

      if (!fileName) {
        setUploadingFiles((prev) =>
          prev.map((item) =>
            item.id === upload.id
              ? {
                  ...item,
                  status: "error",
                  error: "File name is required",
                }
              : item
          )
        );
        return false;
      }

      try {
        setUploadingFiles((prev) =>
          prev.map((item) =>
            item.id === upload.id
              ? {
                  ...item,
                  targetName: fileName,
                  status: "uploading",
                  progress: 0,
                  error: undefined,
                }
              : item
          )
        );

        setUploadingFiles((prev) =>
          prev.map((item) =>
            item.id === upload.id ? { ...item, progress: 1 } : item
          )
        );

        await uploadWithProgress({
          path: currentPath,
          file: upload.file,
          fileName,
          onProgress: (progress) => {
            setUploadingFiles((prev) =>
              prev.map((item) =>
                item.id === upload.id ? { ...item, progress } : item
              )
            );
          },
        });

        setUploadingFiles((prev) =>
          prev.map((item) =>
            item.id === upload.id
              ? { ...item, status: "success", progress: 100 }
              : item
          )
        );
        return true;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Upload failed";

        setUploadingFiles((prev) =>
          prev.map((item) =>
            item.id === upload.id
              ? {
                  ...item,
                  status: "error",
                  error: message,
                }
              : item
          )
        );
        return false;
      }
    },
    [currentPath]
  );

  const showUploadSummary = useCallback((results: boolean[]) => {
    const failedCount = results.filter((result) => !result).length;
    const successCount = results.length - failedCount;

    if (failedCount > 0) {
      setNotice({
        type: "error",
        message:
          failedCount === results.length
            ? "Upload failed. Check the file list below for details."
            : `${successCount} uploaded, ${failedCount} failed.`,
      });
      return;
    }

    setNotice({
      type: "success",
      message:
        results.length === 1
          ? "File uploaded successfully."
          : `${results.length} files uploaded successfully.`,
    });
  }, []);

  const uploadQueuedFiles = useCallback(async () => {
    const filesToUpload = uploadingFiles.filter(
      (upload) => upload.status === "pending" || upload.status === "error"
    );
    if (filesToUpload.length === 0) return;

    const results = await Promise.all(filesToUpload.map(uploadFile));
    showUploadSummary(results);

    if (results.some(Boolean)) {
      onUploadComplete?.();
    }
  }, [onUploadComplete, showUploadSummary, uploadFile, uploadingFiles]);

  const retryUpload = useCallback(
    async (upload: UploadingFile) => {
      const result = await uploadFile(upload);
      showUploadSummary([result]);

      if (result) {
        onUploadComplete?.();
      }
    },
    [onUploadComplete, showUploadSummary, uploadFile]
  );

  const updateTargetName = useCallback((id: string, targetName: string) => {
    setUploadingFiles((prev) =>
      prev.map((upload) =>
        upload.id === id ? { ...upload, targetName, error: undefined } : upload
      )
    );
  }, []);

  const removeUpload = useCallback((id: string) => {
    setUploadingFiles((prev) => prev.filter((upload) => upload.id !== id));
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
      addFiles(Array.from(e.dataTransfer.files));
    },
    [addFiles]
  );

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      addFiles(Array.from(e.target.files || []));
      e.target.value = "";
    },
    [addFiles]
  );

  const clearCompleted = useCallback(() => {
    setUploadingFiles((prev) =>
      prev.filter((upload) => upload.status !== "success")
    );
  }, []);

  const hasCompletedUploads = uploadingFiles.some(
    (upload) => upload.status === "success"
  );
  const hasQueuedUploads = uploadingFiles.some(
    (upload) => upload.status === "pending" || upload.status === "error"
  );

  return (
    <div className={className}>
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            "mb-3 flex items-start gap-3 rounded-md border px-3 py-2 text-sm",
            notice.type === "success"
              ? "border-green-500/30 bg-green-500/10 text-green-600"
              : "border-destructive/30 bg-destructive/10 text-destructive"
          )}
        >
          {notice.type === "success" ? (
            <Check className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span className="min-w-0 flex-1">{notice.message}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="rounded-sm opacity-70 transition-opacity hover:opacity-100"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          "rounded-md border-2 border-dashed p-5 text-center transition-colors sm:p-8",
          isDragging
            ? "border-primary bg-primary/5"
            : "border-muted-foreground/25 hover:border-muted-foreground/50"
        )}
      >
        <Upload
          className={cn(
            "mx-auto mb-3 h-8 w-8 sm:mb-4 sm:h-10 sm:w-10",
            isDragging ? "text-primary" : "text-muted-foreground"
          )}
        />
        <p className="mb-1 text-base font-medium sm:text-lg">
          {isDragging ? "Drop files here" : "Drag and drop files here"}
        </p>
        <p className="mb-4 text-sm text-muted-foreground">
          or select from your device
        </p>
        <label>
          <input
            type="file"
            multiple
            onChange={handleFileSelect}
            className="hidden"
          />
          <Button variant="outline" asChild>
            <span className="w-full sm:w-auto">
              <FileUp className="mr-2 h-4 w-4" />
              Select Files
            </span>
          </Button>
        </label>
      </div>

      {uploadingFiles.length > 0 && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h4 className="text-sm font-medium">Uploads</h4>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              {hasCompletedUploads && (
                <Button variant="ghost" size="sm" onClick={clearCompleted} className="w-full sm:w-auto">
                  Clear done
                </Button>
              )}
              <Button
                size="sm"
                onClick={uploadQueuedFiles}
                disabled={!hasQueuedUploads}
                className="w-full sm:w-auto"
              >
                Upload
              </Button>
            </div>
          </div>

          {uploadingFiles.map((upload) => (
            <div
              key={upload.id}
              className="grid gap-3 rounded-md border border-muted-foreground/25 bg-muted/35 p-3 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center"
            >
              <div className="flex items-center gap-3">
                {upload.status === "success" && (
                  <Check className="h-4 w-4 shrink-0 text-green-500" />
                )}
                {upload.status === "error" && (
                  <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
                )}
                {upload.status === "uploading" && (
                  <div className="h-4 w-4 shrink-0 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                )}
                {upload.status === "pending" && (
                  <FileUp className="h-4 w-4 shrink-0 text-muted-foreground" />
                )}
                <span className="text-xs text-muted-foreground">
                  {Math.round(upload.file.size / 1024)} KB
                </span>
              </div>

              <div className="min-w-0">
                <label className="mb-1 block text-xs text-muted-foreground">
                  File name
                </label>
                <input
                  value={upload.targetName}
                  onChange={(event) =>
                    updateTargetName(upload.id, event.target.value)
                  }
                  disabled={
                    upload.status === "uploading" || upload.status === "success"
                  }
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                />
                {upload.error && (
                  <p className="mt-1 text-xs text-destructive">
                    {upload.error}
                  </p>
                )}
                <div className="mt-2 flex items-center gap-2">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-background">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all",
                        upload.status === "error"
                          ? "bg-destructive"
                          : upload.status === "success"
                            ? "bg-green-500"
                            : "bg-primary"
                      )}
                      style={{ width: `${upload.progress}%` }}
                    />
                  </div>
                  <span className="w-10 text-right text-xs text-muted-foreground">
                    {upload.progress}%
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 md:justify-start">
                {upload.status === "error" && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => retryUpload(upload)}
                    className="flex-1 sm:flex-none"
                  >
                    Retry
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => removeUpload(upload.id)}
                  disabled={upload.status === "uploading"}
                  aria-label={`Remove ${upload.targetName}`}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
