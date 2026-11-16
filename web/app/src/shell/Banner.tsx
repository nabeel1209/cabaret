import { X } from 'lucide-react';
import type { ReactNode } from 'react';

interface BannerProps {
  title: string;
  detail: string;
  action: ReactNode;
  onDismiss?: () => void;
}

/**
 * The full-width key-colour band Apple pins under the player for signed-out
 * visitors (report §1). An invitation, not an error.
 */
export function Banner({ title, detail, action, onDismiss }: BannerProps) {
  return (
    <div
      className="relative z-(--z-web-chrome) grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 bg-key-bg px-(--body-gutter) py-2 text-on-accent sm:has-[button]:grid-cols-[minmax(0,1fr)_auto_auto] max-sm:items-start"
      role="region"
      aria-label={title}
    >
      <div className="min-w-0 max-sm:col-start-1 max-sm:row-start-1">
        <p className="type-body-emphasized">{title}</p>
        <p className="mt-0.5 type-callout opacity-90">{detail}</p>
      </div>
      <div className="max-sm:col-span-full max-sm:row-start-2">{action}</div>
      {onDismiss && (
        <button
          className="grid size-(--compact-control-height) place-items-center rounded-full text-on-accent opacity-85 hover:bg-[#ffffff26] hover:opacity-100 max-sm:col-start-2 max-sm:row-start-1"
          onClick={onDismiss}
          aria-label="Dismiss"
        >
          <X size={16} strokeWidth={2.4} />
        </button>
      )}
    </div>
  );
}

export const bannerButtonClass =
  'inline-flex min-h-(--compact-control-height) items-center whitespace-nowrap rounded-pill bg-white px-3 type-body-emphasized text-black hover:bg-[#ffffffe0] max-sm:min-h-11';
