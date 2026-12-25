import "server-only";
import { oauthProvider } from "@better-auth/oauth-provider";
import {
  admitAppRegistration,
  assertWithinLimit,
  claimPushDevice,
  clearEmailVerification,
  discardResetLink,
  isCoreError,
  isRateLimited,
  newAccountProfile,
  requireEmailVerification,
  reserveResetEmail,
  resolveNewHandle,
  secureLinkedAccount,
  secureResetAccount,
} from "@memcard/core";
import { startingAvatar } from "@memcard/core/avatars";
import { getDb } from "@memcard/db";
import {
  authAccounts,
  authJwks,
  authSessions,
  authVerifications,
  oauthAccessTokens,
  oauthClientAssertions,
  oauthClientResources,
  oauthClients,
  oauthConsents,
  oauthRefreshTokens,
  oauthResources,
  users,
} from "@memcard/db/schema";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { jwt } from "better-auth/plugins";
import { after } from "next/server";
import { z } from "zod";
import { ASSISTANT_SCOPES, mcpAccountUrl } from "./assistants";
import { emailAvailable, sendPasswordResetEmail, sendVerificationEmail } from "./email";
import { t } from "./i18n";
import { configuredSiteUrl, previewOrigins } from "./integrations";
import { deleteAllAvatars } from "./media";
import { PUSH_COOKIE, pushAvailable } from "./push";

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

const createAuth = () =>
  betterAuth({
    baseURL: configuredSiteUrl(),
    trustedOrigins: previewOrigins(),
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: {
        user: users,
        session: authSessions,
        account: authAccounts,
        verification: authVerifications,
        jwks: authJwks,
        oauthClient: oauthClients,
        oauthResource: oauthResources,
        oauthClientResource: oauthClientResources,
        oauthRefreshToken: oauthRefreshTokens,
        oauthAccessToken: oauthAccessTokens,
        oauthConsent: oauthConsents,
        oauthClientAssertion: oauthClientAssertions,
      },
    }),
    // The JWT plugin's own session-token endpoint; assistants get tokens from /oauth2/token.
    disabledPaths: ["/token"],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      // Unverified accounts can sign in and log; core keeps their writing private until they
      // verify (core/email-verification.ts). Resets only go to the address on the account.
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
              await secureResetAccount(getDb(), user.id);
            },
            resetPasswordTokenExpiresIn: 60 * 60,
            revokeSessionsOnPasswordReset: true,
          }
        : {}),
    },
    // Verification emails, when an email provider is configured: one at sign-up, more from the
    // banner (verify-email/actions.ts), three an hour per account in all. Without a provider
    // nothing is sent and no account waits to verify. Google and Discord vouch for addresses.
    ...(emailAvailable()
      ? {
          emailVerification: {
            sendOnSignUp: true,
            // No sign-in from the link: someone who signed up with another person's address
            // mustn't get that person signed in to the account they control.
            autoSignInAfterVerification: false,
            expiresIn: 24 * 60 * 60,
            sendVerificationEmail: async ({
              user,
              url,
            }: {
              user: { id: string; email: string };
              url: string;
            }) => {
              try {
                await assertWithinLimit(getDb(), user.id, "verify-email");
              } catch (error) {
                if (isRateLimited(error))
                  throw new APIError("TOO_MANY_REQUESTS", { message: t("errors.rateLimited") });
                throw error;
              }
              // Wherever the request came from, the link lands on our own page.
              const link = new URL(url);
              link.searchParams.set("callbackURL", "/verify-email");
              // After the response, like resets: a slow provider doesn't hold up sign-up.
              after(async () => {
                try {
                  await sendVerificationEmail(user, link.toString());
                } catch (error) {
                  console.error("Verification email failed:", error);
                }
              });
            },
            afterEmailVerification: async (user: { id: string }) => {
              await clearEmailVerification(getDb(), user.id);
            },
          },
        }
      : {}),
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
      // reference to users cascades, tested in core); uploaded pictures live in media storage, so
      // they're removed here, the current one and any it replaced.
      deleteUser: {
        enabled: true,
        afterDelete: async (user: { id: string }) => {
          await deleteAllAvatars(user.id).catch((error) =>
            console.error("Deleting a removed account's pictures failed:", error),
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
        // Passwords change in Settings, which limits wrong guesses per account (five an hour,
        // shared with deleting); the open route had only the per-IP limit.
        if (ctx.request && ctx.path === "/verify-password") {
          throw new APIError("FORBIDDEN", { message: "Passwords are checked in Settings." });
        }
        if (ctx.request && ctx.path === "/change-password") {
          throw new APIError("FORBIDDEN", { message: "Change your password in Settings." });
        }
        // Assistants register before anyone signs in: small, and so many an hour.
        if (ctx.request && ctx.path === "/oauth2/register") {
          const headers = ctx.request.headers;
          const address =
            headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0] ?? "";
          try {
            await admitAppRegistration(getDb(), { address, body: ctx.body });
          } catch (error) {
            if (!isCoreError(error)) throw error;
            throw new APIError(isRateLimited(error) ? "TOO_MANY_REQUESTS" : "BAD_REQUEST", {
              message: error.message,
            });
          }
        }
        // Verification emails are resent from the banner, signed in. The open route would take
        // any address, which tells strangers whether it has an unverified account.
        if (ctx.request && ctx.path === "/send-verification-email") {
          throw new APIError("FORBIDDEN", { message: "Resend the email from the banner." });
        }
      }),
    },
    databaseHooks: {
      session: {
        create: {
          // Someone else signs in on this browser: whoever had notifications on in it, and didn't
          // sign out, stops getting them here.
          after: async (session, ctx) => {
            const device = z.uuid().safeParse(ctx?.getCookie(PUSH_COOKIE));
            if (device.success && pushAvailable())
              await claimPushDevice(getDb(), session.userId, device.data);
          },
        },
      },
      account: {
        create: {
          // Google or Discord linked to an existing account by its address: whoever set its
          // password may not own that address, so the password and every session go
          // (core/account.ts). Better Auth signs the new owner in after this runs.
          after: async (account) => {
            if (account.providerId !== "credential")
              await secureLinkedAccount(getDb(), account.userId);
          },
        },
      },
      user: {
        create: {
          // Every account gets a valid, unique handle (the one asked for, or one derived from the
          // name), a name within the profile limit, and only a picture we allow.
          before: async (user) => {
            const requested = typeof user.handle === "string" ? user.handle : undefined;
            try {
              const handle = await resolveNewHandle(getDb(), requested, user.name || "player");
              const { name, image } = newAccountProfile(user);
              return { data: { ...user, handle, name, image: image ?? startingAvatar(handle) } };
            } catch (error) {
              if (isCoreError(error)) throw new APIError("BAD_REQUEST", { message: error.message });
              throw error;
            }
          },
          // A new email-and-password account waits for its address to be verified. Better Auth
          // runs this once sign-up's transaction commits, before answering, so the player never
          // sees the account without the mark. Social sign-ins and older accounts never get it.
          after: async (user, ctx) => {
            if (ctx?.path === "/sign-up/email" && emailAvailable() && !user.emailVerified)
              await requireEmailVerification(getDb(), user.id);
          },
        },
      },
    },
    plugins: [
      // Signs the access tokens assistants get (keys in auth_jwks), so /mcp/me checks them
      // without a database read.
      jwt({ disableSettingJwtHeader: true }),
      // Sign-in for AI assistants (lib/assistants.ts). Assistants register themselves (RFC 7591,
      // as MCP clients do), send the player to sign in and approve them on /connect, and get
      // tokens for /mcp/me only. Public clients must use PKCE.
      oauthProvider({
        loginPage: "/sign-in",
        consentPage: "/connect",
        scopes: ASSISTANT_SCOPES,
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultScopes: ASSISTANT_SCOPES,
        clientRegistrationAllowedScopes: ASSISTANT_SCOPES,
        clientRegistrationRequirePKCE: true,
        resources: [mcpAccountUrl()],
        clientRegistrationDefaultResources: [mcpAccountUrl()],
        accessTokenExpiresIn: 60 * 60,
      }),
      // Last, as Better Auth asks.
      nextCookies(),
    ],
  });

let shared: ReturnType<typeof createAuth> | undefined;

/**
 * Better Auth, set up on first use. Creating it already queries the database (it registers the
 * address assistants connect to), so it must not run while the module loads: on Vercel that can
 * happen with no request to wait for it, and the query dies when the function is frozen.
 */
export function getAuth() {
  shared ??= createAuth();
  return shared;
}
