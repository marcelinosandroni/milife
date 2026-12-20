import "server-only";
import { cache } from "react";
import { createServerAuthClient } from "@/shared/server/auth";

/**
 * The signed-in owner's display name for the sidebar footer (Stitch shows
 * "Rafael Mendes", not the sign-in email). Null when the profile has no name
 * yet — the shell then falls back to the email so the footer never goes blank.
 */
export const loadProfileName = cache(async (ownerId: string): Promise<string | null> => {
  const supabase = await createServerAuthClient();
  const { data } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", ownerId)
    .maybeSingle<{ display_name: string }>();
  const name = data?.display_name?.trim();
  return name ? name : null;
});
