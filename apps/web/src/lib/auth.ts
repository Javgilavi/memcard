import "server-only";
import { isCoreError, resolveNewHandle } from "@memcard/core";
import { getDb } from "@memcard/db";
import { authAccounts, authSessions, authVerifications, users } from "@memcard/db/schema";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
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
    // No email provider yet (task B13); verification comes with it.
    requireEmailVerification: false,
  },
  socialProviders,
  user: {
    additionalFields: {
      handle: { type: "string", required: false, input: true },
      bio: { type: "string", required: false, input: false, defaultValue: "" },
    },
  },
  // Per-IP limit on auth endpoints. Turned off only for end-to-end tests, which sign up many users from one IP.
  rateLimit: { enabled: env.AUTH_RATE_LIMIT !== "off", window: 60, max: 30 },
  databaseHooks: {
    user: {
      create: {
        // Every account gets a valid, unique handle: the one asked for, or one derived from the name.
        before: async (user) => {
          const requested = typeof user.handle === "string" ? user.handle : undefined;
          try {
            const handle = await resolveNewHandle(getDb(), requested, user.name || user.email);
            return { data: { ...user, handle } };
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
