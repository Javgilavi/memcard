import "server-only";
import {
  clearResetLinks,
  discardResetLink,
  isCoreError,
  newAccountProfile,
  reserveResetEmail,
  resolveNewHandle,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { authAccounts, authSessions, authVerifications, users } from "@memcard/db/schema";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { after } from "next/server";
import { emailAvailable, sendPasswordResetEmail } from "./email";
import { configuredSiteUrl, previewOrigins } from "./integrations";
import { deleteStoredAvatar } from "./media";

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
    // Password resets, when an email provider is configured (lib/email.ts). A link works once,
    // for an hour; a new password ends every other link and deletes every session (a session
    // already cached in a cookie lasts up to 5 more minutes, see cookieCache below).
    ...(emailAvailable()
      ? {
          // Sent after the response, so an address with an account answers exactly as fast as
          // one without, and a failed send is only logged: either would otherwise tell anyone
          // which emails are signed up. Limits count emails sent (core/password-reset.ts): the
          // forms call Better Auth directly, which skips its per-IP limiter. A link that isn't
          // emailed is deleted.
          sendResetPassword: async ({
            user,
            url,
            token,
          }: {
            user: { id: string; email: string };
            url: string;
            token: string;
          }) => {
            after(async () => {
              try {
                const verdict = await reserveResetEmail(getDb(), user.id);
                if (verdict !== "send") {
                  await discardResetLink(getDb(), token);
                  console.warn(`Password reset not emailed (${verdict})`);
                  return;
                }
                await sendPasswordResetEmail(user, url);
              } catch (error) {
                console.error("Password reset email failed:", error);
              }
            });
          },
          onPasswordReset: async ({ user }: { user: { id: string } }) => {
            await clearResetLinks(getDb(), user.id);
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
    // Settings → Delete account (settings/actions.ts) calls this on the server after checking the
    // typed handle and the password. Everything the player owns goes with the user row (every
    // reference to users cascades, tested in core); an uploaded picture lives in media storage,
    // so it's removed here.
    deleteUser: {
      enabled: true,
      afterDelete: async (user: { id: string; image?: string | null }) => {
        await deleteStoredAvatar(user.id, user.image ?? null).catch((error) =>
          console.error("Deleting a removed account's picture failed:", error),
        );
      },
    },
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
      // Deleting goes through Settings, which also asks for the handle and limits wrong passwords;
      // the HTTP route (without those checks) is closed. Server-side calls carry no request.
      if (ctx.request && ctx.path.startsWith("/delete-user")) {
        throw new APIError("FORBIDDEN", { message: "Delete your account in Settings." });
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
