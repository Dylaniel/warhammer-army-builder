'use client';

interface ArmySourceFieldProps {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export default function ArmySourceField({ value, onChange }: ArmySourceFieldProps) {
  return (
    <div className="flex items-center mb-2">
      <label
        className="w-32 text-sm font-medium mr-2 text-gray-700 dark:text-gray-300"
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
        className="flex-1 px-3 py-2 rounded bg-gray-100 dark:bg-gray-700 focus:outline-none focus:ring text-gray-900 dark:text-white"
        placeholder="e.g. player name or event"
      />
    </div>
  );
}
