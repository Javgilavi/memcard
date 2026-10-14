import "server-only";
import { isCoreError, newAccountProfile, resolveNewHandle } from "@memcard/core";
import { getDb } from "@memcard/db";
import { authAccounts, authSessions, authVerifications, users } from "@memcard/db/schema";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { emailAvailable, sendPasswordResetEmail } from "./email";
import { configuredSiteUrl, previewOrigins } from "./integrations";

const env = process.env;

const socialProviders = {
  ...(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
    : {}),
  ...(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET
    ? { discord: { clientId: env.DISCORD_CLIENT_ID, clientSecret: env.DISCORD_CLIENT_SECRET } }
    : {}),
};

export const enabledSocialProviders = Object.keys(socialProviders) as ("google" | "discord")[];

export const auth = betterAuth({
  baseURL: configuredSiteUrl(),
  trustedOrigins: previewOrigins(),
  database: drizzleAdapter(getDb(), {
    provider: "pg",
    schema: {
      user: users,
      session: authSessions,
      account: authAccounts,
      verification: authVerifications,
    },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    // Addresses aren't verified yet; resets only go to the address on the account.
    requireEmailVerification: false,
    // Password resets, when an email provider is configured (lib/email.ts). The link works
    // once, for an hour, and setting a new password signs the account out everywhere.
    ...(emailAvailable()
      ? {
          // A failed send is logged, not shown: an error only for existing accounts would
          // tell anyone which emails are signed up. The page says the same thing either way.
          sendResetPassword: async ({
            user,
            url,
          }: {
            user: { email: string; name: string };
            url: string;
          }) => {
            await sendPasswordResetEmail(user, url).catch((error) =>
              console.error("Password reset email failed:", error),
            );
          },
          resetPasswordTokenExpiresIn: 60 * 60,
          revokeSessionsOnPasswordReset: true,
        }
      : {}),
  },
  socialProviders,
  session: {
    // A signed copy of the session in a cookie, so pages don't ask the database who's signed in
    // on every request (two round trips each time). After 5 minutes it's checked again, so a
    // session ended elsewhere stops working within 5 minutes. Settings refreshes it right after
    // a profile change (refreshViewer in lib/session.ts).
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  user: {
    additionalFields: {
      handle: { type: "string", required: false, input: true },
      bio: { type: "string", required: false, input: false, defaultValue: "" },
    },
  },
  // Per-IP limit on auth endpoints. Turned off only for end-to-end tests, which sign up many users from one IP.
  rateLimit: { enabled: env.AUTH_RATE_LIMIT !== "off", window: 60, max: 30 },
  hooks: {
    // Profiles change only through Settings, whose actions validate in core. Better Auth's
    // own /update-user would let anyone set any handle, name or picture, so it's closed.
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/update-user") {
        throw new APIError("FORBIDDEN", { message: "Change your profile in Settings." });
      }
    }),
  },
  databaseHooks: {
    user: {
      create: {
        // Every account gets a valid, unique handle (the one asked for, or one derived from the
        // name), a name within the profile limit, and only a picture we allow.
        before: async (user) => {
          const requested = typeof user.handle === "string" ? user.handle : undefined;
          try {
            const handle = await resolveNewHandle(getDb(), requested, user.name || user.email);
            const { name, image } = newAccountProfile(user);
            return { data: { ...user, handle, name, image } };
          } catch (error) {
            if (isCoreError(error)) throw new APIError("BAD_REQUEST", { message: error.message });
            throw error;
          }
        },
      },
    },
  },
  plugins: [nextCookies()],
});
