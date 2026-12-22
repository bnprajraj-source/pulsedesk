import type { ReactNode } from "react";

interface CardProps {
  children: ReactNode;
  className?: string;
  padded?: boolean;
  /** Subtle accent-tinted surface (used for hero/CTA cards). */
  tinted?: boolean;
}

/** Base surface: rounded-xl, border, subtle shadow. */
export function Card({ children, className = "", padded = true, tinted = false }: CardProps) {
  return (
    <div
      className={`card ${padded ? "p-4" : ""} ${className}`}
      style={tinted ? { backgroundColor: "rgb(var(--accent) / 0.06)" } : undefined}
    >
      {children}
    </div>
  );
}

interface SectionTitleProps {
  children: ReactNode;
  className?: string;
  action?: ReactNode;
}

/** Small uppercase label above a block of content. */
export function SectionTitle({ children, className = "", action }: SectionTitleProps) {
  return (
    <div className={`mb-3 flex items-center justify-between gap-3 ${className}`}>
      <h2 className="caps">{children}</h2>
      {action}
    </div>
  );
}
