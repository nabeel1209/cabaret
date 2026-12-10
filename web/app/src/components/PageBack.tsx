import { ChevronLeft } from 'lucide-react';
import { Link, useNavigate } from 'react-router';

export type PageBackTarget = { to: string; label: string } | { fallback: string };

const home: PageBackTarget = { fallback: '/home' };

export function PageBack({ target = home, overArtwork = false }: { target?: PageBackTarget; overArtwork?: boolean }) {
  const navigate = useNavigate();
  const icon = <ChevronLeft size={16} aria-hidden="true" />;
  const className = overArtwork
    ? 'secondary-action page-back-overlay absolute top-3 start-(--body-gutter) z-1'
    : 'secondary-action mx-(--body-gutter) mt-3';

  if ('to' in target) {
    return <Link to={target.to} className={className}>{icon}{target.label}</Link>;
  }

  return (
    <button type="button" className={className} onClick={() => {
      // BrowserRouter starts its history index at zero for a direct entry.
      if (window.history.state?.idx > 0) {
        void navigate(-1);
      } else {
        void navigate(target.fallback, { replace: true });
      }
    }}>
      {icon} Back
    </button>
  );
}
