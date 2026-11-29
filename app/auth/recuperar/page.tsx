import { Suspense } from "react";
import { AuthShell } from "@/components/auth-form";
import { RecoverForm } from "@/components/recover-form";

export default function RecoverPage() {
  // RecoverForm lee ?error= con useSearchParams → requiere Suspense (cacheComponents).
  return (
    <Suspense fallback={<AuthShell subtitle="RECUPERAR ACCESO" />}>
      <RecoverForm />
    </Suspense>
  );
}
