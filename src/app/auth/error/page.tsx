"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Suspense } from "react";

function ErrorContent() {
  const searchParams = useSearchParams();
  const error = searchParams.get("error");

  const errorMessages: Record<string, string> = {
    Configuration: "There is a problem with the server configuration.",
    AccessDenied: "You do not have permission to sign in.",
    Verification: "The verification link has expired or has already been used.",
    OAuthSignin: "Error during the OAuth sign-in process.",
    OAuthCallback: "Error during the OAuth callback process.",
    OAuthCreateAccount: "Could not create OAuth provider user account.",
    EmailCreateAccount: "Could not create email provider user account.",
    Callback: "Error during the callback process.",
    OAuthAccountNotLinked: "This email is already associated with another account.",
    EmailSignin: "Error sending the email verification link.",
    CredentialsSignin: "The email or password you entered is incorrect.",
    SessionRequired: "Please sign in to access this page.",
    Default: "An unknown error occurred.",
  };

  const errorMessage = error ? errorMessages[error] || errorMessages.Default : errorMessages.Default;

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8 text-center">
        <div>
          <h1 className="text-6xl font-bold text-red-500">⚠️</h1>
          <h2 className="mt-4 text-2xl font-bold text-gray-900 dark:text-white">
            Authentication Error
          </h2>
          <p className="mt-2 text-gray-600 dark:text-gray-400">{errorMessage}</p>
          {error && (
            <p className="mt-2 text-sm text-gray-500 dark:text-gray-500">
              Error code: {error}
            </p>
          )}
        </div>

        <div className="space-y-4">
          <Link href="/auth/signin">
            <Button className="w-full">Try Again</Button>
          </Link>
          <Link href="/">
            <Button variant="outline" className="w-full">
              Go to Home
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function AuthErrorPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Loading...</div>}>
      <ErrorContent />
    </Suspense>
  );
}
