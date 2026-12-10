import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  plugins: [
    // Carries an AI assistant's signed sign-in request through sign-in and the /connect page.
    oauthProviderClient(),
    inferAdditionalFields({
      user: {
        handle: { type: "string", required: false },
      },
    }),
  ],
});
