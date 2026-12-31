import type { ReactNode } from "react";

interface CardProps {
  children: ReactNode;
  className?: string;
  padded?: boolean;
  /** Subtle accent-tinted surface (used for hero/CTA cards). */
  tinted?: boolean;
  /** Adds pointer cursor + focus-visible styling for clickable cards. */
  interactive?: boolean;
  /** Adds a small lift effect on hover. */
  hoverLift?: boolean;
}

/** Base surface: rounded-2xl, hairline border, frosted glass, soft shadow. */
export function Card({
  children,
  className = "",
  padded = true,
  tinted = false,
  interactive = false,
  hoverLift = false,
}: CardProps) {
  return (
    <div
      className={`card ${padded ? "p-4" : ""} ${
        hoverLift ? "transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift" : ""
      } ${interactive ? "cursor-pointer" : ""} ${className}`}
      style={tinted ? { backgroundColor: "rgb(var(--accent) / 0.07)" } : undefined}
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
