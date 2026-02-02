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
  file: File;
  progress: number;
  status: "pending" | "uploading" | "success" | "error";
  error?: string;
}

export function UploadZone({
  currentPath,
  onUploadComplete,
  className,
}: UploadZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState<UploadingFile[]>([]);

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

  const uploadFile = async (file: File, index: number) => {
    try {
      // Update status to uploading
      setUploadingFiles((prev) =>
        prev.map((f, i) =>
          i === index ? { ...f, status: "uploading" as const } : f
        )
      );

      // Get presigned URL
      const response = await fetch("/api/files/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          path: currentPath,
          fileName: file.name,
          contentType: file.type || "application/octet-stream",
          fileSize: file.size,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to get upload URL");
      }

      const { data } = await response.json();

      // Upload file using presigned URL
      const uploadResponse = await fetch(data.uploadUrl, {
        method: "PUT",
        body: file,
        headers: {
          "Content-Type": file.type || "application/octet-stream",
        },
      });

      if (!uploadResponse.ok) {
        throw new Error("Failed to upload file");
      }

      // Update status to success
      setUploadingFiles((prev) =>
        prev.map((f, i) =>
          i === index ? { ...f, status: "success" as const, progress: 100 } : f
        )
      );
    } catch (error) {
      // Update status to error
      setUploadingFiles((prev) =>
        prev.map((f, i) =>
          i === index
            ? {
                ...f,
                status: "error" as const,
                error: error instanceof Error ? error.message : "Upload failed",
              }
            : f
        )
      );
    }
  };

  const handleDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);

      const files = Array.from(e.dataTransfer.files);
      if (files.length === 0) return;

      // Add files to uploading list
      const newUploadingFiles: UploadingFile[] = files.map((file) => ({
        file,
        progress: 0,
        status: "pending" as const,
      }));

      setUploadingFiles((prev) => [...prev, ...newUploadingFiles]);

      // Upload files
      const startIndex = uploadingFiles.length;
      await Promise.all(
        files.map((file, i) => uploadFile(file, startIndex + i))
      );

      // Notify parent
      onUploadComplete?.();
    },
    [currentPath, uploadingFiles.length, onUploadComplete]
  );

  const handleFileSelect = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files || []);
      if (files.length === 0) return;

      // Add files to uploading list
      const newUploadingFiles: UploadingFile[] = files.map((file) => ({
        file,
        progress: 0,
        status: "pending" as const,
      }));

      setUploadingFiles((prev) => [...prev, ...newUploadingFiles]);

      // Upload files
      const startIndex = uploadingFiles.length;
      await Promise.all(
        files.map((file, i) => uploadFile(file, startIndex + i))
      );

      // Notify parent
      onUploadComplete?.();

      // Reset input
      e.target.value = "";
    },
    [currentPath, uploadingFiles.length, onUploadComplete]
  );

  const clearCompleted = useCallback(() => {
    setUploadingFiles((prev) =>
      prev.filter((f) => f.status !== "success" && f.status !== "error")
    );
  }, []);

  const hasCompletedUploads = uploadingFiles.some(
    (f) => f.status === "success" || f.status === "error"
  );

  return (
    <div className={className}>
      {/* Drop zone */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          "border-2 border-dashed rounded-lg p-8 text-center transition-colors",
          isDragging
            ? "border-primary bg-primary/5"
            : "border-muted-foreground/25 hover:border-muted-foreground/50"
        )}
      >
        <Upload
          className={cn(
            "h-10 w-10 mx-auto mb-4",
            isDragging ? "text-primary" : "text-muted-foreground"
          )}
        />
        <p className="text-lg font-medium mb-1">
          {isDragging ? "Drop files here" : "Drag and drop files here"}
        </p>
        <p className="text-sm text-muted-foreground mb-4">
          or click to select files
        </p>
        <label>
          <input
            type="file"
            multiple
            onChange={handleFileSelect}
            className="hidden"
          />
          <Button variant="outline" asChild>
            <span>
              <FileUp className="h-4 w-4 mr-2" />
              Select Files
            </span>
          </Button>
        </label>
      </div>

      {/* Upload progress */}
      {uploadingFiles.length > 0 && (
        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-medium">Uploads</h4>
            {hasCompletedUploads && (
              <Button variant="ghost" size="sm" onClick={clearCompleted}>
                Clear completed
              </Button>
            )}
          </div>
          {uploadingFiles.map((upload, index) => (
            <div
              key={index}
              className="flex items-center gap-3 p-2 bg-muted/50 rounded-lg"
            >
              {upload.status === "success" && (
                <Check className="h-4 w-4 text-green-500 flex-shrink-0" />
              )}
              {upload.status === "error" && (
                <AlertCircle className="h-4 w-4 text-destructive flex-shrink-0" />
              )}
              {(upload.status === "pending" || upload.status === "uploading") && (
                <div className="h-4 w-4 border-2 border-primary border-t-transparent rounded-full animate-spin flex-shrink-0" />
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm truncate">{upload.file.name}</p>
                {upload.error && (
                  <p className="text-xs text-destructive">{upload.error}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
