interface CeilingAlertProps {
  message: string | null;
}

/** Sticky inline `role="alert"` for a change refused by the army points ceiling (task 6.21). */
export default function CeilingAlert({ message }: CeilingAlertProps) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="sticky top-14 z-50 mx-4 mb-3 rounded border border-red-500 bg-red-900 px-3 py-2 text-sm text-red-100 shadow-md"
    >
      {message}
    </div>
  );
}
