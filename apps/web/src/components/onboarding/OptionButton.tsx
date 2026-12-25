import React from "react";
import { CheckCircle2, Circle } from "lucide-react";

interface OptionButtonProps {
  label: string;
  value?: string;
  selected: boolean;
  onClick: () => void;
  icon?: React.ReactNode;
}

export const OptionButton: React.FC<OptionButtonProps> = ({
  label,
  selected,
  onClick,
  icon,
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group w-full min-h-[4rem] sm:min-h-[4.5rem] px-5 sm:px-6 border rounded-2xl flex items-center gap-4 text-left transition-colors duration-150 ${selected
          ? "border-primary bg-primary/10 text-primary ring-1 ring-primary"
          : "border-input bg-card text-foreground hover:border-primary/60 hover:bg-secondary/40 pointer-events-auto"
        }`}
    >
      <div className="shrink-0 flex items-center justify-center">
        {selected ? (
          <CheckCircle2 className="w-6 h-6 sm:w-7 sm:h-7 text-primary" />
        ) : (
          <Circle className="w-6 h-6 sm:w-7 sm:h-7 text-muted-foreground/60 group-hover:text-primary/70 transition-colors" />
        )}
      </div>

      {icon && (
        <span className="text-2xl sm:text-3xl flex-shrink-0 drop-shadow-sm">
          {icon}
        </span>
      )}
      <span className={`truncate flex-1 text-base sm:text-lg ${selected ? 'font-semibold' : 'font-medium'}`}>
        {label}
      </span>
    </button>
  );
};
