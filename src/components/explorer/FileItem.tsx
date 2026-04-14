// ================================
// File Item Component
// ================================

"use client";

import Link from "next/link";
import {
  File,
  Folder,
  Download,
  Trash2,
  Edit3,
  FileText,
  FileImage,
  FileArchive,
  FileSpreadsheet,
  Eye,
  MoveRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PermissionBadge } from "./PermissionBadge";
import type { FileItem as FileItemType } from "@/types";
import { cn } from "@/lib/utils";

interface FileItemProps {
  item: FileItemType;
  onDownload?: (item: FileItemType) => void;
  onDelete?: (item: FileItemType) => void;
  onRename?: (item: FileItemType) => void;
  onMove?: (item: FileItemType) => void;
  onPreview?: (item: FileItemType) => void;
  isSelected?: boolean;
  onSelect?: (item: FileItemType) => void;
}

/**
 * Check if file can be previewed
 */
function isPreviewable(fileName: string): boolean {
  const ext = fileName.split(".").pop()?.toLowerCase();
  const previewableExtensions = [
    "jpg", "jpeg", "png", "gif", "svg", "webp", "bmp", "ico", "pdf"
  ];
  return previewableExtensions.includes(ext || "");
}

/**
 * Get icon for file type
 */
function FileTypeIcon({
  fileName,
  className,
}: {
  fileName: string;
  className?: string;
}) {
  const ext = fileName.split(".").pop()?.toLowerCase();

  switch (ext) {
    case "pdf":
    case "doc":
    case "docx":
    case "txt":
    case "md":
      return <FileText className={className} />;
    case "jpg":
    case "jpeg":
    case "png":
    case "gif":
    case "svg":
    case "webp":
      return <FileImage className={className} />;
    case "zip":
    case "rar":
    case "7z":
    case "tar":
    case "gz":
      return <FileArchive className={className} />;
    case "xls":
    case "xlsx":
    case "csv":
      return <FileSpreadsheet className={className} />;
    default:
      return <File className={className} />;
  }
}

/**
 * Format file size for display
 */
function formatFileSize(bytes: number): string {
  if (bytes === 0) return "—";

  const units = ["B", "KB", "MB", "GB", "TB"];
  const k = 1024;
  const i = Math.floor(Math.log(bytes) / Math.log(k));

  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${units[i]}`;
}

/**
 * Format date for display
 */
function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("tr-TR", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function FileItem({
  item,
  onDownload,
  onDelete,
  onRename,
  onMove,
  onPreview,
  isSelected,
  onSelect,
}: FileItemProps) {
  const isFolder = item.type === "folder";
  const canEdit = item.permissionLevel === "EDITOR" || item.permissionLevel === "OWNER";
  const canDelete = item.permissionLevel === "OWNER";
  const canPreview = !isFolder && isPreviewable(item.name);
  const iconClassName = cn(
    "h-7 w-7 sm:h-8 sm:w-8",
    isFolder ? "text-blue-500" : "text-gray-500"
  );

  const content = (
    <div
      className={cn(
        "group grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-md border border-muted-foreground/25 bg-muted/35 p-3 shadow-sm transition-colors",
        "md:grid-cols-[2rem_minmax(0,1fr)_auto] md:items-center md:gap-4",
        "hover:border-muted-foreground/45 hover:bg-muted/55 cursor-pointer",
        isSelected && "border-muted-foreground/60 bg-muted/65"
      )}
      onClick={() => onSelect?.(item)}
    >
      {/* Icon */}
      <div className="shrink-0 pt-0.5 sm:pt-0">
        {isFolder ? (
          <Folder className={iconClassName} />
        ) : (
          <FileTypeIcon fileName={item.name} className={iconClassName} />
        )}
      </div>

      {/* File info */}
      <div className="min-w-0">
        <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
          <span className="min-w-0 break-words text-sm font-medium leading-tight sm:text-base md:truncate">
            {item.name}
          </span>
          <PermissionBadge level={item.permissionLevel} showIcon={false} />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground sm:text-sm">
          <span>{formatFileSize(item.size)}</span>
          <span>{formatDate(new Date(item.lastModified))}</span>
        </div>
      </div>

      {/* Actions */}
      <div
        className={cn(
          "col-span-2 flex min-w-0 items-center justify-end gap-1 border-t border-muted-foreground/20 pt-2 pl-10 transition-opacity",
          "md:col-span-1 md:shrink-0 md:border-t-0 md:pt-0 md:pl-0",
          "opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
        )}
      >
        {/* Preview button for images and PDFs */}
        {canPreview && (
          <Button
            variant="ghost"
            size="icon"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onPreview?.(item);
            }}
            title="Preview"
            className="h-9 w-9"
          >
            <Eye className="h-4 w-4" />
          </Button>
        )}

        {!isFolder && (
          <Button
            variant="ghost"
            size="icon"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDownload?.(item);
            }}
            title="Download"
            className="h-9 w-9"
          >
            <Download className="h-4 w-4" />
          </Button>
        )}

        {canEdit && (
          <Button
            variant="ghost"
            size="icon"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onMove?.(item);
            }}
            title="Move"
            className="h-9 w-9"
          >
            <MoveRight className="h-4 w-4" />
          </Button>
        )}

        {canEdit && (
          <Button
            variant="ghost"
            size="icon"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onRename?.(item);
            }}
            title="Rename"
            className="h-9 w-9"
          >
            <Edit3 className="h-4 w-4" />
          </Button>
        )}

        {canDelete && (
          <Button
            variant="ghost"
            size="icon"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDelete?.(item);
            }}
            title="Delete"
            className="h-9 w-9 text-destructive hover:text-destructive"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );

  // Folders are links, files are not
  if (isFolder) {
    return (
      <Link href={`/explorer/${item.key}`} className="block">
        {content}
      </Link>
    );
  }

  return content;
}
