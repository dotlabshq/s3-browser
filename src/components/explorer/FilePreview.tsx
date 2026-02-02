// ================================
// File Preview Component
// ================================

"use client";

import { useState, useEffect } from "react";
import { X, Download, ZoomIn, ZoomOut, RotateCw, Loader2, AlertCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { FileItem } from "@/types";
import { cn } from "@/lib/utils";

interface FilePreviewProps {
  item: FileItem | null;
  isOpen: boolean;
  onClose: () => void;
  onDownload?: (item: FileItem) => void;
}

/**
 * Check if file is previewable
 */
export function isPreviewable(fileName: string): boolean {
  const ext = fileName.split(".").pop()?.toLowerCase();
  const previewableExtensions = [
    // Images
    "jpg", "jpeg", "png", "gif", "svg", "webp", "bmp", "ico",
    // PDF
    "pdf",
  ];
  return previewableExtensions.includes(ext || "");
}

/**
 * Get preview type
 */
function getPreviewType(fileName: string): "image" | "pdf" | null {
  const ext = fileName.split(".").pop()?.toLowerCase();
  
  const imageExtensions = ["jpg", "jpeg", "png", "gif", "svg", "webp", "bmp", "ico"];
  const pdfExtensions = ["pdf"];
  
  if (imageExtensions.includes(ext || "")) return "image";
  if (pdfExtensions.includes(ext || "")) return "pdf";
  return null;
}

export function FilePreview({ item, isOpen, onClose, onDownload }: FilePreviewProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  // Reset state when item changes
  useEffect(() => {
    if (item && isOpen) {
      setPreviewUrl(null);
      setError(null);
      setZoom(1);
      setRotation(0);
      fetchPreviewUrl();
    }
  }, [item, isOpen]);

  // Fetch presigned URL for preview
  const fetchPreviewUrl = async () => {
    if (!item) return;

    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/files/preview-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: item.key }),
      });

      const data = await response.json();

      if (!data.success) {
        throw new Error(data.error || "Failed to get preview URL");
      }

      setPreviewUrl(data.data.previewUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Preview failed");
    } finally {
      setIsLoading(false);
    }
  };

  const previewType = item ? getPreviewType(item.name) : null;

  const handleZoomIn = () => setZoom((z) => Math.min(z + 0.25, 3));
  const handleZoomOut = () => setZoom((z) => Math.max(z - 0.25, 0.25));
  const handleRotate = () => setRotation((r) => (r + 90) % 360);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-[90vw] max-h-[90vh] w-full h-full flex flex-col p-0 gap-0">
        {/* Header */}
        <DialogHeader className="flex-shrink-0 flex flex-row items-center justify-between p-4 border-b">
          <DialogTitle className="truncate pr-4">
            {item?.name || "Preview"}
          </DialogTitle>
          <div className="flex items-center gap-2">
            {/* Zoom controls (for images) */}
            {previewType === "image" && previewUrl && (
              <>
                <Button variant="ghost" size="icon" onClick={handleZoomOut} title="Zoom out">
                  <ZoomOut className="h-4 w-4" />
                </Button>
                <span className="text-sm text-muted-foreground w-12 text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <Button variant="ghost" size="icon" onClick={handleZoomIn} title="Zoom in">
                  <ZoomIn className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="icon" onClick={handleRotate} title="Rotate">
                  <RotateCw className="h-4 w-4" />
                </Button>
                <div className="w-px h-6 bg-border mx-2" />
              </>
            )}
            {/* Download button */}
            {item && onDownload && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onDownload(item);
                  onClose();
                }}
              >
                <Download className="h-4 w-4 mr-2" />
                Download
              </Button>
            )}
          </div>
        </DialogHeader>

        {/* Content */}
        <div className="flex-1 overflow-auto flex items-center justify-center bg-muted/30 p-4">
          {isLoading && (
            <div className="flex flex-col items-center gap-4 text-muted-foreground">
              <Loader2 className="h-8 w-8 animate-spin" />
              <span>Loading preview...</span>
            </div>
          )}

          {error && (
            <div className="flex flex-col items-center gap-4 text-destructive">
              <AlertCircle className="h-8 w-8" />
              <span>{error}</span>
              <Button variant="outline" onClick={fetchPreviewUrl}>
                Try Again
              </Button>
            </div>
          )}

          {previewUrl && previewType === "image" && (
            <div
              className="transition-transform duration-200 ease-out"
              style={{
                transform: `scale(${zoom}) rotate(${rotation}deg)`,
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt={item?.name || "Preview"}
                className="max-w-full max-h-[calc(90vh-120px)] object-contain rounded-lg shadow-lg"
                onError={() => setError("Failed to load image")}
              />
            </div>
          )}

          {previewUrl && previewType === "pdf" && (
            <iframe
              src={previewUrl}
              className="w-full h-full min-h-[calc(90vh-120px)] rounded-lg border"
              title={item?.name || "PDF Preview"}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
