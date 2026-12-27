import "server-only";
import { connectAccount, requireEmailVerification, STEAM_SIGN_IN } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";
import { emailAvailable } from "./email";

/** An assistant that's waiting for the player to sign in: Better Auth answers with where that goes on. */
const waiting = { oauth_query: z.string().optional() };

/**
 * Signing in with Steam, which speaks OpenID 2.0 and Better Auth doesn't. Only our own code can call
 * these, once Steam has confirmed whose account it is (app/api/connect/steam/callback). Who a Steam
 * account signs in is in core/steam-sign-in.ts.
 */
export const steamAuth = () =>
  ({
    id: "steam",
    endpoints: {
      signInWithSteam: createAuthEndpoint.serverOnly(
        { method: "POST", body: z.object({ userId: z.string(), ...waiting }) },
        async (ctx) => {
          const user = await ctx.context.internalAdapter.findUserById(ctx.body.userId);
          if (!user) throw new APIError("NOT_FOUND");
          const session = await ctx.context.internalAdapter.createSession(user.id);
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ ok: true });
        },
      ),
      /** The name, handle and address are checked already (checkNewSteamPlayer). */
      signUpWithSteam: createAuthEndpoint.serverOnly(
        {
          method: "POST",
          body: z.object({
            name: z.string(),
            handle: z.string(),
            email: z.string(),
            steam: z.object({
              id: z.string(),
              name: z.string(),
              picture: z.string().nullable(),
              timeZone: z.string().nullable(),
            }),
            ...waiting,
          }),
        },
        async (ctx) => {
          const { name, handle, email, steam } = ctx.body;
          const player = { name, handle, email, emailVerified: false };
          const { user } = await ctx.context.internalAdapter.createOAuthUser(player, {
            providerId: STEAM_SIGN_IN,
            accountId: steam.id,
          });
          await connectAccount(getDb(), user.id, {
            provider: "steam",
            externalId: steam.id,
            displayName: steam.name,
            avatarUrl: steam.picture,
            timeZone: steam.timeZone,
          });
          // Steam doesn't say anybody's address: they typed it, like with a password.
          if (emailAvailable()) await requireEmailVerification(getDb(), user.id);
          const session = await ctx.context.internalAdapter.createSession(user.id);
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ userId: user.id });
        },
      ),
    },
  }) satisfies BetterAuthPlugin;
