import NextAuth from "next-auth";

declare module "next-auth" {
  interface Session {
    username: string;
  }
}

/**
 * Sign-in through any OpenID Connect provider (Authentik, Keycloak, Authelia, Zitadel, …).
 * Identity only: the app never calls the provider's API, so there is no access token to
 * refresh. FINANCE_ALLOWED_USERS is required — with it empty, nobody can sign in, so a
 * misconfigured provider cannot open the app to everyone it knows.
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
    {
      id: "oidc",
      name: process.env.OIDC_NAME ?? "OpenID Connect",
      type: "oidc",
      issuer: process.env.OIDC_ISSUER,
      clientId: process.env.OIDC_CLIENT_ID,
      clientSecret: process.env.OIDC_CLIENT_SECRET,
    },
  ],
  callbacks: {
    signIn({ profile }) {
      const allowed = (process.env.FINANCE_ALLOWED_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      return allowed.includes(username(profile));
    },
    jwt({ token, profile }) {
      if (profile) token.username = username(profile);
      return token;
    },
    session({ session, token }) {
      session.username = String(token.username ?? "");
      return session;
    },
  },
}));

const username = (profile: Record<string, unknown> | undefined) =>
  String(profile?.[process.env.OIDC_USERNAME_CLAIM ?? "preferred_username"] ?? "");
