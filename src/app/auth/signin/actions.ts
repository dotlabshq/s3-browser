"use server";

import { signIn } from "@/lib/auth";
import { redirect } from "next/navigation";

export async function signInWithZitadel() {
  await signIn("zitadel", { redirectTo: "/explorer" });
}

export async function signInWithCredentials(formData: FormData) {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  try {
    await signIn("credentials", {
      email,
      password,
      redirectTo: "/explorer",
    });
  } catch (error) {
    // Check if it's a redirect (which is expected on success)
    if ((error as Error)?.message?.includes("NEXT_REDIRECT")) {
      throw error;
    }
    // Return error for display
    redirect("/auth/signin?error=CredentialsSignin");
  }
}
