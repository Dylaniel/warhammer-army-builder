'use client';

interface ArmySourceFieldProps {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export default function ArmySourceField({ value, onChange }: ArmySourceFieldProps) {
  return (
    <div className="flex items-center mb-2">
      <label
        className="w-32 shrink-0 text-sm font-medium mr-2 text-of-muted dark:text-of-muted-dark"
        htmlFor="armySource"
      >
        Source (optional)
      </label>
      <input
        id="armySource"
        name="source"
        type="text"
        value={value}
        onChange={onChange}
        className="min-w-0 flex-1 px-3 py-2 rounded-control border border-of-border dark:border-of-border-dark bg-of-inset dark:bg-of-inset-dark text-of-ink dark:text-of-ink-dark placeholder:text-of-subtle dark:placeholder:text-of-subtle-dark focus:outline-none focus:ring-2 focus:ring-of-primary dark:focus:ring-of-primary-dark"
        placeholder="e.g. player name or event"
      />
    </div>
  );
}
