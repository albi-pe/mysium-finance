import NextAuth from "next-auth";
import Authentik from "next-auth/providers/authentik";

declare module "next-auth" {
  interface Session {
    username: string;
  }
}

/**
 * Identity only: this app never calls Authentik's API, so there is no access
 * token to refresh. Access is decided by the Authentik policy binding; the
 * FINANCE_ALLOWED_USERS check is a second lock in case that binding is lost.
 * The config is a function so the build reads no environment.
 */
export const {
  handlers: { GET, POST },
  auth,
  signIn,
  signOut,
} = NextAuth(() => ({
  trustHost: true,
  session: { maxAge: 12 * 3600 },
  pages: { signIn: "/signin", error: "/signin" },
  providers: [
    Authentik({
      clientId: process.env.AUTH_AUTHENTIK_ID,
      clientSecret: process.env.AUTH_AUTHENTIK_SECRET,
      issuer: process.env.AUTH_AUTHENTIK_ISSUER,
    }),
  ],
  callbacks: {
    signIn({ profile }) {
      const allowed = (process.env.FINANCE_ALLOWED_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      return allowed.includes(String(profile?.preferred_username ?? ""));
    },
    jwt({ token, profile }) {
      if (profile) token.username = String(profile.preferred_username);
      return token;
    },
    session({ session, token }) {
      session.username = String(token.username ?? "");
      return session;
    },
  },
}));
