"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";

/** Signs out on the server, so pages don't ship the auth client just for this button. */
export async function signOutAction() {
  await getAuth().api.signOut({ headers: await headers() });
  revalidatePath("/", "layout");
  redirect("/");
}
