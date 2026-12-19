interface CeilingAlertProps {
  message: string | null;
}

/** Sticky inline `role="alert"` for a change refused by the army points ceiling (task 6.21). */
export default function CeilingAlert({ message }: CeilingAlertProps) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="sticky top-14 z-50 mx-4 mb-3 rounded-card border border-of-danger-border bg-of-danger-bg px-3 py-2 text-sm text-of-danger-ink shadow-card dark:border-of-danger-border-dark dark:bg-of-danger-bg-dark dark:text-of-danger-ink-dark dark:shadow-card-dark"
    >
      {message}
    </div>
  );
}
