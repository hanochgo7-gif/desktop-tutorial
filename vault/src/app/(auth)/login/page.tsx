import { CredentialsForm } from "@/components/app/auth-forms";

export const metadata = { title: "כניסה" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  return <CredentialsForm mode="login" next={next} linkError={sp.error === "link"} />;
}
