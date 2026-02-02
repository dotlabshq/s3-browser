// ================================
// Home Page
// ================================

import Link from "next/link";
import { auth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { FolderOpen, Shield, Zap } from "lucide-react";

export default async function Home() {
  const session = await auth();

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b">
        <div className="container flex h-16 items-center justify-between">
          <h1 className="text-2xl font-bold">🚀 S3-Browser</h1>
          <div>
            {session?.user ? (
              <Link href="/explorer">
                <Button>Open Explorer</Button>
              </Link>
            ) : (
              <Link href="/auth/signin">
                <Button>Sign In</Button>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="container py-24">
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="text-4xl font-bold tracking-tight sm:text-6xl">
            High-Performance, Secure File Management
          </h2>
          <p className="mt-6 text-lg text-muted-foreground">
            A modern file management system built with Next.js 16, powered by
            S3-compatible storage and enterprise-grade RBAC permissions.
          </p>
          <div className="mt-10 flex items-center justify-center gap-4">
            {session?.user ? (
              <Link href="/explorer">
                <Button size="lg">
                  <FolderOpen className="mr-2 h-5 w-5" />
                  Go to File Explorer
                </Button>
              </Link>
            ) : (
              <Link href="/auth/signin">
                <Button size="lg">Get Started</Button>
              </Link>
            )}
          </div>
        </div>

        {/* Features */}
        <div className="mt-24 grid gap-8 md:grid-cols-3">
          <div className="rounded-lg border p-6">
            <FolderOpen className="h-10 w-10 text-primary" />
            <h3 className="mt-4 text-xl font-semibold">S3-Compatible Storage</h3>
            <p className="mt-2 text-muted-foreground">
              Built on MinIO with multi-bucket architecture for optimal
              organization and performance.
            </p>
          </div>
          <div className="rounded-lg border p-6">
            <Shield className="h-10 w-10 text-primary" />
            <h3 className="mt-4 text-xl font-semibold">YAML-based RBAC</h3>
            <p className="mt-2 text-muted-foreground">
              Enterprise-grade access control with role-based permissions and
              prefix matching.
            </p>
          </div>
          <div className="rounded-lg border p-6">
            <Zap className="h-10 w-10 text-primary" />
            <h3 className="mt-4 text-xl font-semibold">Redis Caching</h3>
            <p className="mt-2 text-muted-foreground">
              Lightning-fast permission checks and file listings with
              intelligent caching.
            </p>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t py-8">
        <div className="container text-center text-sm text-muted-foreground">
          S3-Browser - Secure File Management System
        </div>
      </footer>
    </div>
  );
}
