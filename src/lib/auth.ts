// ================================
// NextAuth Configuration with ZITADEL
// ================================

import NextAuth from "next-auth";
import type { NextAuthConfig } from "next-auth";
import type { JWT } from "next-auth/jwt";

/**
 * Extended user type with roles and username
 */
interface ExtendedUser {
  id: string;
  email: string;
  name?: string | null;
  image?: string | null;
  username: string;
  roles: string[];
}

/**
 * Extended session type
 */
interface ExtendedSession {
  user: ExtendedUser;
  accessToken?: string;
  expiresAt?: number;
}

/**
 * Extended JWT type
 */
interface ExtendedJWT extends JWT {
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  roles?: string[];
  username?: string;
}

/**
 * ZITADEL Profile type from userinfo/token
 */
interface ZitadelProfile {
  sub: string;
  name?: string;
  email?: string;
  email_verified?: boolean;
  picture?: string;
  preferred_username?: string;
  "urn:zitadel:iam:org:project:roles"?: Record<string, unknown>;
}

/**
 * ZITADEL OIDC Provider configuration
 * Compatible with Auth.js v5
 */
function ZitadelProvider() {
  const issuer = process.env.ZITADEL_ISSUER!;
  
  return {
    id: "zitadel",
    name: "ZITADEL",
    type: "oidc" as const,
    issuer,
    clientId: process.env.ZITADEL_CLIENT_ID!,
    clientSecret: process.env.ZITADEL_CLIENT_SECRET!,
    authorization: {
      params: {
        scope: "openid profile email",
      },
    },
    profile(profile: ZitadelProfile) {
      // Extract roles from ZITADEL claims
      const rolesObj = profile["urn:zitadel:iam:org:project:roles"] || {};
      const roles = Object.keys(rolesObj);
      
      return {
        id: profile.sub,
        name: profile.name || profile.preferred_username,
        email: profile.email || "",
        image: profile.picture,
        // Extract username from preferred_username or email
        username: profile.preferred_username || profile.email?.split("@")[0] || profile.sub,
        roles,
      };
    },
  };
}

/**
 * Development Credentials Provider (for testing without ZITADEL)
 */
const CredentialsProvider = {
  id: "credentials",
  name: "Test Account",
  type: "credentials" as const,
  credentials: {
    email: { label: "Email", type: "email", placeholder: "test@example.com" },
    password: { label: "Password", type: "password" },
  },
  async authorize(credentials: Partial<Record<string, unknown>>) {
    // Only allow in development
    if (process.env.NODE_ENV !== "development") {
      return null;
    }
    
    // Simple test users for development
    const testUsers: Record<string, { password: string; roles: string[] }> = {
      "admin@example.com": { password: "admin123", roles: ["admin"] },
      "user@example.com": { password: "user123", roles: ["user"] },
      "engineer@example.com": { password: "eng123", roles: ["engineering"] },
    };
    
    const email = credentials?.email as string | undefined;
    const password = credentials?.password as string | undefined;
    
    if (!email || !password) {
      return null;
    }
    
    const user = testUsers[email];
    if (user && user.password === password) {
      return {
        id: email,
        email: email,
        name: email.split("@")[0],
        username: email.split("@")[0],
        roles: user.roles,
      };
    }
    
    return null;
  },
};

/**
 * Get providers based on environment
 */
function getProviders() {
  const providers = [];
  
  // Add ZITADEL if configured
  if (process.env.ZITADEL_ISSUER && process.env.ZITADEL_CLIENT_ID) {
    providers.push(ZitadelProvider());
  }
  
  // Add credentials provider in development
  if (process.env.NODE_ENV === "development") {
    providers.push(CredentialsProvider);
  }
  
  return providers;
}

/**
 * NextAuth configuration
 */
export const authConfig: NextAuthConfig = {
  providers: getProviders(),

  pages: {
    signIn: "/auth/signin",
    error: "/auth/error",
  },

  callbacks: {
    /**
     * JWT callback - called whenever a JWT is created or updated
     */
    async jwt({ token, user, account, profile }): Promise<ExtendedJWT> {
      // Initial sign in
      if (account && user) {
        // Debug: log profile to see what ZITADEL sends
        if (process.env.NODE_ENV === "development") {
          console.log("[Auth] ZITADEL Profile:", JSON.stringify(profile, null, 2));
          console.log("[Auth] User object:", JSON.stringify(user, null, 2));
        }
        
        // Extract username from multiple sources
        const zitadelProfile = profile as ZitadelProfile | undefined;
        const extUser = user as unknown as ExtendedUser;
        const username = 
          extUser.username ||
          zitadelProfile?.preferred_username ||
          zitadelProfile?.email?.split("@")[0] ||
          (user.email as string | undefined)?.split("@")[0] ||
          zitadelProfile?.name?.toLowerCase().replace(/\s+/g, ".") ||
          token.sub?.slice(-8) || // Last 8 chars of ID as fallback
          "user";

        return {
          ...token,
          accessToken: account.access_token,
          refreshToken: account.refresh_token,
          expiresAt: account.expires_at,
          roles: extUser.roles || [],
          username,
        };
      }

      // Return previous token if the access token has not expired yet
      const extendedToken = token as ExtendedJWT;
      if (extendedToken.expiresAt && Date.now() < extendedToken.expiresAt * 1000) {
        return extendedToken;
      }

      // Access token has expired, try to refresh it
      // Note: Refresh token logic would go here if needed
      // For now, we'll just return the token and let the session expire
      return extendedToken;
    },

    /**
     * Session callback - called whenever a session is checked
     */
    async session({ session, token }) {
      const extendedToken = token as ExtendedJWT;

      return {
        ...session,
        user: {
          ...session.user,
          id: token.sub || "",
          username: extendedToken.username || session.user?.email?.split("@")[0] || "unknown",
          roles: extendedToken.roles || [],
        },
        accessToken: extendedToken.accessToken,
        expiresAt: extendedToken.expiresAt,
      };
    },

    /**
     * Authorized callback - determines if the request is authorized
     */
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user;
      const isProtected = nextUrl.pathname.startsWith("/explorer") ||
                          nextUrl.pathname.startsWith("/api/files");

      if (isProtected) {
        if (isLoggedIn) return true;
        return false; // Redirect to login page
      }

      return true;
    },
  },

  session: {
    strategy: "jwt",
    maxAge: 24 * 60 * 60, // 24 hours
  },

  // Trust the host header (required for localhost)
  trustHost: true,

  // Cookie settings for development
  cookies: {
    sessionToken: {
      name: `authjs.session-token`,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
    callbackUrl: {
      name: `authjs.callback-url`,
      options: {
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
    csrfToken: {
      name: `authjs.csrf-token`,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
  },

  // Enable debug in development
  debug: process.env.NODE_ENV === "development",
};

/**
 * NextAuth handlers and helpers
 */
export const { handlers, auth, signIn, signOut } = NextAuth(authConfig);

/**
 * Get the current user from the session
 * Server-side helper function
 */
export async function getCurrentUser(): Promise<ExtendedUser | null> {
  const session = await auth();
  if (!session?.user) return null;
  return session.user as ExtendedUser;
}

/**
 * Check if the current user has a specific role
 */
export async function hasRole(role: string): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;
  return user.roles.includes(role);
}

/**
 * Require authentication - throws if not authenticated
 */
export async function requireAuth(): Promise<ExtendedUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("Authentication required");
  }
  return user;
}

// Re-export types
export type { ExtendedUser, ExtendedSession, ExtendedJWT };
