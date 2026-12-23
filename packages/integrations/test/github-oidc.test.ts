import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { isAccountsWorkflow } from "../src/index.ts";

const site = "https://memcard.test";
const ours = {
  repository_id: "1398019382",
  workflow_ref: "Javgilavi/memcard/.github/workflows/accounts-sync.yml@refs/heads/main",
};
let keys: ReturnType<typeof createLocalJWKSet>;
let sign: (
  claims: object,
  options?: { issuer?: string; audience?: string; expires?: string },
) => Promise<string>;

beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), alg: "RS256" }] });
  sign = (claims, options = {}) =>
    new SignJWT({ ...claims })
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer(options.issuer ?? "https://token.actions.githubusercontent.com")
      .setAudience(options.audience ?? site)
      .setExpirationTime(options.expires ?? "5m")
      .sign(pair.privateKey);
});

describe("the scheduled sync's GitHub token", () => {
  it("lets our own workflow in", async () => {
    expect(await isAccountsWorkflow(await sign(ours), site, keys)).toBe(true);
  });

  it("refuses other repositories, workflows, branches, sites, and old or foreign tokens", async () => {
    const tokens = [
      sign({ ...ours, repository_id: "1" }),
      sign({ ...ours, workflow_ref: ours.workflow_ref.replace("accounts-sync", "ci") }),
      sign({ ...ours, workflow_ref: ours.workflow_ref.replace("main", "feature") }),
      sign(ours, { audience: "https://elsewhere.test" }),
      sign(ours, { issuer: "https://elsewhere.test" }),
      sign(ours, { expires: "-5m" }),
      "not-a-token",
    ];
    for (const token of tokens)
      expect(await isAccountsWorkflow(await token, site, keys)).toBe(false);
    const other = await generateKeyPair("RS256");
    const forged = await new SignJWT(ours)
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer("https://token.actions.githubusercontent.com")
      .setAudience(site)
      .setExpirationTime("5m")
      .sign(other.privateKey);
    expect(await isAccountsWorkflow(forged, site, keys)).toBe(false);
  });
});
