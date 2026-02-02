// ================================
// Breadcrumb Navigation Component
// ================================

"use client";

import Link from "next/link";
import { ChevronRight, Home } from "lucide-react";
import { cn } from "@/lib/utils";

interface BreadcrumbProps {
  path: string;
  className?: string;
}

export function Breadcrumb({ path, className }: BreadcrumbProps) {
  // Split path into segments
  const segments = path
    .split("/")
    .filter(Boolean)
    .map((segment, index, array) => ({
      name: segment,
      path: "/" + array.slice(0, index + 1).join("/"),
    }));

  return (
    <nav
      className={cn(
        "flex items-center space-x-1 text-sm text-muted-foreground",
        className
      )}
      aria-label="Breadcrumb"
    >
      {/* Home */}
      <Link
        href="/explorer"
        className="flex items-center hover:text-foreground transition-colors"
      >
        <Home className="h-4 w-4" />
      </Link>

      {segments.map((segment, index) => (
        <div key={segment.path} className="flex items-center">
          <ChevronRight className="h-4 w-4 mx-1" />
          {index === segments.length - 1 ? (
            // Current segment (not a link)
            <span className="font-medium text-foreground">{segment.name}</span>
          ) : (
            // Parent segment (link)
            <Link
              href={`/explorer${segment.path}`}
              className="hover:text-foreground transition-colors"
            >
              {segment.name}
            </Link>
          )}
        </div>
      ))}
    </nav>
  );
}
