import { Suspense } from "react";
import { AuthForm, AuthShell } from "@/components/auth-form";

export default function AuthPage() {
  // AuthForm lee ?error= con useSearchParams → requiere Suspense (cacheComponents).
  return (
    <Suspense fallback={<AuthShell subtitle="ACCESO AL SISTEMA · v2.6" />}>
      <AuthForm />
    </Suspense>
  );
}
