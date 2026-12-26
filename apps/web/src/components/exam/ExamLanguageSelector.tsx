import { Languages, Loader2 } from 'lucide-react';

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  hi: 'Hindi',
  ta: 'Tamil',
  te: 'Telugu',
  kn: 'Kannada',
  ml: 'Malayalam',
  mr: 'Marathi',
  bn: 'Bengali',
  gu: 'Gujarati',
  pa: 'Punjabi',
  or: 'Odia',
  ur: 'Urdu',
};

function labelForLanguage(code: string): string {
  return LANGUAGE_NAMES[code.toLowerCase()] ?? code.toUpperCase();
}

export function ExamLanguageSelector({
  value,
  available,
  loading,
  onChange,
}: {
  value: string;
  available: string[];
  loading: boolean;
  onChange: (language: string) => void;
}) {
  if (available.length <= 1) return null;

  return (
    <label className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-background px-3 text-[13px] font-semibold text-foreground">
      {loading ? (
        <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" aria-hidden="true" />
      ) : (
        <Languages className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
      )}
      <span className="sr-only">Question language</span>
      <select
        aria-label="Question language"
        value={value}
        disabled={loading}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 bg-transparent text-[13px] font-semibold text-foreground focus:outline-none pr-1 cursor-pointer"
      >
        {available.map((code) => (
          <option key={code} value={code} className="bg-card text-foreground">
            {labelForLanguage(code)}
          </option>
        ))}
      </select>
    </label>
  );
}
