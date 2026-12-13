import { CredentialsForm } from "@/components/app/auth-forms";

export const metadata = { title: "הרשמה" };

export default function SignupPage() {
  return <CredentialsForm mode="signup" />;
}
