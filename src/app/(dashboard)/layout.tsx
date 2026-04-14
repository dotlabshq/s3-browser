// ================================
// Dashboard Layout
// ================================

import { redirect } from "next/navigation";
import { auth, signOut } from "@/lib/auth";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session?.user) {
    redirect("/auth/signin");
  }

  // Get username for display
  const user = session.user as { email?: string; username?: string };
  const displayName = user.username || user.email || "User";

  return (
    <div className="min-h-dvh bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/60">
        <div className="mx-auto flex min-h-14 w-full max-w-screen-2xl items-center justify-between gap-3 px-3 py-2 sm:px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-4">
            <h1 className="truncate text-base font-bold sm:text-xl">🚀 S3-Browser</h1>
          </div>
          <div className="flex shrink-0 items-center gap-3 sm:gap-4">
            <span className="max-w-28 truncate text-sm text-muted-foreground sm:max-w-48">
              {displayName}
            </span>
            <ThemeToggle />
            <form
              suppressHydrationWarning
              action={async () => {
                "use server";
                await signOut({ redirectTo: "/" });
              }}
            >
              <button
                type="submit"
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                <span className="hidden sm:inline">Sign out</span>
                <span className="sm:hidden">Exit</span>
              </button>
            </form>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="mx-auto w-full max-w-screen-2xl px-2 py-3 sm:px-4 sm:py-5 lg:px-6">
        {children}
      </main>
    </div>
  );
}
