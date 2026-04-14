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
        "flex min-w-0 items-center overflow-x-auto overscroll-x-contain whitespace-nowrap text-sm text-muted-foreground [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        className
      )}
      aria-label="Breadcrumb"
    >
      {/* Home */}
      <Link
        href="/explorer"
        className="flex h-9 shrink-0 items-center hover:text-foreground transition-colors"
      >
        <Home className="h-4 w-4" />
      </Link>

      {segments.map((segment, index) => (
        <div key={segment.path} className="flex min-w-0 shrink-0 items-center">
          <ChevronRight className="h-4 w-4 mx-1 shrink-0" />
          {index === segments.length - 1 ? (
            // Current segment (not a link)
            <span className="max-w-44 truncate font-medium text-foreground sm:max-w-72 lg:max-w-none">
              {segment.name}
            </span>
          ) : (
            // Parent segment (link)
            <Link
              href={`/explorer${segment.path}`}
              className="max-w-28 truncate hover:text-foreground transition-colors sm:max-w-48 lg:max-w-none"
            >
              {segment.name}
            </Link>
          )}
        </div>
      ))}
    </nav>
  );
}
