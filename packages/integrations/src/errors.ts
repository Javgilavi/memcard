/** A failure we can explain: its message is written for the player and safe to show and store. */
export class IntegrationError extends Error {}

/**
 * What to tell the player about a failed connection. Anything unexpected (a database error's text
 * carries the query and its values) goes to the log and only says that it didn't work.
 */
export function playerMessage(error: unknown): string {
  if (error instanceof IntegrationError) return error.message;
  if (error instanceof Error && error.name === "TimeoutError")
    return "The other service took too long to answer. Please try again later.";
  console.error("[integrations]", error);
  return "Something went wrong while syncing. Please try again later.";
}
