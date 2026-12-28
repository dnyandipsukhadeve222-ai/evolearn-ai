export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        {/* Original EVOLearn AI interlocking feedback loop emblem */}
        <rect
          x="16"
          y="2.5"
          width="8.5"
          height="8.5"
          rx="2.2"
          transform="rotate(45 16 2.5)"
          fill="#FF6B35"
        />
        <rect
          x="24.2"
          y="10.7"
          width="7.8"
          height="7.8"
          rx="2"
          transform="rotate(45 24.2 10.7)"
          fill="#FF8C5E"
        />
        <rect
          x="16"
          y="17.8"
          width="8.5"
          height="8.5"
          rx="2.2"
          transform="rotate(45 16 17.8)"
          fill="#8B5CF6"
        />
        <rect
          x="7.8"
          y="10.7"
          width="7.8"
          height="7.8"
          rx="2"
          transform="rotate(45 7.8 10.7)"
          fill="#FF6B35"
          fillOpacity="0.82"
        />
        <circle cx="16" cy="16" r="2.2" fill="#0B0D10" />
      </svg>
      {!compact && (
        <span className="font-display text-[17px] font-bold tracking-tight text-[#F8FAFC] whitespace-nowrap">
          EVOLearn <span className="text-[#FF6B35]">AI</span>
        </span>
      )}
    </div>
  );
}
