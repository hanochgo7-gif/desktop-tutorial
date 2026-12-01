import { ResetForm } from "@/components/app/auth-forms";
import { requireUser } from "@/lib/data/load";

export const metadata = { title: "סיסמה חדשה" };

export default async function ResetPasswordPage() {
  await requireUser();
  return (
    <main className="flex min-h-dvh items-center justify-center px-6">
      <div className="w-full max-w-sm"><ResetForm /></div>
    </main>
  );
}
