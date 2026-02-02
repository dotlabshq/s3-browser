// ================================
// File Item Component
// ================================

"use client";

import { useState } from "react";
import Link from "next/link";
import {
  File,
  Folder,
  Download,
  Trash2,
  Edit3,
  MoreVertical,
  FileText,
  FileImage,
  FileArchive,
  FileSpreadsheet,
  Eye,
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
function getFileIcon(fileName: string) {
  const ext = fileName.split(".").pop()?.toLowerCase();

  switch (ext) {
    case "pdf":
    case "doc":
    case "docx":
    case "txt":
    case "md":
      return FileText;
    case "jpg":
    case "jpeg":
    case "png":
    case "gif":
    case "svg":
    case "webp":
      return FileImage;
    case "zip":
    case "rar":
    case "7z":
    case "tar":
    case "gz":
      return FileArchive;
    case "xls":
    case "xlsx":
    case "csv":
      return FileSpreadsheet;
    default:
      return File;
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
  onPreview,
  isSelected,
  onSelect,
}: FileItemProps) {
  const [isHovered, setIsHovered] = useState(false);

  const isFolder = item.type === "folder";
  const Icon = isFolder ? Folder : getFileIcon(item.name);
  const canEdit = item.permissionLevel === "EDITOR" || item.permissionLevel === "OWNER";
  const canDelete = item.permissionLevel === "OWNER";
  const canPreview = !isFolder && isPreviewable(item.name);

  const content = (
    <div
      className={cn(
        "group flex items-center gap-4 p-3 rounded-lg transition-colors",
        "hover:bg-accent cursor-pointer",
        isSelected && "bg-accent"
      )}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={() => onSelect?.(item)}
    >
      {/* Icon */}
      <div className="flex-shrink-0">
        <Icon
          className={cn(
            "h-8 w-8",
            isFolder ? "text-blue-500" : "text-gray-500"
          )}
        />
      </div>

      {/* File info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-medium truncate">{item.name}</span>
          <PermissionBadge level={item.permissionLevel} showIcon={false} />
        </div>
        <div className="flex items-center gap-4 text-sm text-muted-foreground">
          <span>{formatFileSize(item.size)}</span>
          <span>{formatDate(new Date(item.lastModified))}</span>
        </div>
      </div>

      {/* Actions */}
      <div
        className={cn(
          "flex items-center gap-1 transition-opacity",
          isHovered ? "opacity-100" : "opacity-0"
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
              onRename?.(item);
            }}
            title="Rename"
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
            className="text-destructive hover:text-destructive"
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
