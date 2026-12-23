import { passwordChecks } from "@/lib/auth";

/**
 * SPEC 14: checklist en vivo de las reglas de contraseña. Cada regla es un
 * LED pixel que se enciende al cumplirse. Enlazar con el input vía
 * `aria-describedby={id}`.
 */
export function PasswordRules({ id, value }: { id: string; value: string }) {
  const checks = passwordChecks(value);
  return (
    <ul id={id} className="pw-rules" aria-label="Requisitos de la contraseña">
      {checks.map((c) => (
        <li key={c.id} className={c.ok ? "ok" : undefined}>
          <span className="pw-led" aria-hidden="true" />
          {c.label}
          <span className="sr-only">
            {c.ok ? " (cumplido)" : " (pendiente)"}
          </span>
        </li>
      ))}
    </ul>
  );
}
