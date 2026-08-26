type BrandMarkProps = {
  className?: string;
};

/** Twin-rhombus W: editor + preview panes overlapping as a geometric Web mark. */
export function BrandMark({ className }: BrandMarkProps) {
  return (
    <svg viewBox="0 0 32 32" fill="currentColor" className={className} aria-hidden="true">
      <path d="M11 4 19 16 11 28 3 16Z" />
      <path d="M21 4 29 16 21 28 13 16Z" />
    </svg>
  );
}
