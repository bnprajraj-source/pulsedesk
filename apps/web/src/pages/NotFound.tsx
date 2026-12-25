import { Link } from "react-router-dom";
import { Compass } from "lucide-react";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg px-4 py-14">
      <div className="card p-8 text-center">
        <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-accent/10">
          <Compass size={22} className="text-accent" />
        </span>
        <p className="mt-4 text-4xl font-semibold tracking-tight">404</p>
        <h1 className="mt-2 text-lg font-semibold">Page not found</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-muted">
          The page you're looking for doesn't exist, was moved, or you don't have permission to view it.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Link to="/dashboard" className="btn inline-block">
            Back to dashboard
          </Link>
          <Link to="/tickets" className="btn-ghost inline-block">
            Go to tickets
          </Link>
        </div>
      </div>
    </div>
  );
}
