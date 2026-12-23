import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from "jose";

/**
 * Lets memcard's own GitHub workflow ask the site to sync accounts, with no
 * shared secret: GitHub signs a short-lived token saying which repository,
 * workflow and branch a run belongs to, and we check it's ours.
 */

const ISSUER = "https://token.actions.githubusercontent.com";
/** Javgilavi/memcard. The number, since a deleted name can be taken by someone else. */
const REPOSITORY_ID = "1398019382";
const WORKFLOW = "Javgilavi/memcard/.github/workflows/accounts-sync.yml@refs/heads/main";

let githubKeys: JWTVerifyGetKey | undefined;

export async function isAccountsWorkflow(
  token: string,
  audience: string,
  keys?: JWTVerifyGetKey,
): Promise<boolean> {
  githubKeys ??= createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks`));
  try {
    const { payload } = await jwtVerify(token, keys ?? githubKeys, {
      issuer: ISSUER,
      audience,
      algorithms: ["RS256"],
    });
    return payload.repository_id === REPOSITORY_ID && payload.workflow_ref === WORKFLOW;
  } catch {
    return false;
  }
}
