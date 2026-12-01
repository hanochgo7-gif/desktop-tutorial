// Public configuration. Only the Supabase URL and publishable (anon) key reach the browser; they grant nothing
// beyond what RLS allows the signed-in user. No secret key is used anywhere in the app.
export function supabaseEnv(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url.includes("YOUR-PROJECT-REF")) return null;
  return { url, key };
}

export const isConfigured = () => supabaseEnv() !== null;
