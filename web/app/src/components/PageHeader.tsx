
import type { ReactNode } from 'react';

/** The page title row (report §1, `.header-nav`). */
export function PageHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className={`mx-(--body-gutter) ${action ? 'flex flex-wrap items-center justify-between gap-x-4 gap-y-3 pt-10' : 'pt-8'}`}>
      <h1 className="type-header-emphasized">{title}</h1>
      {action}
    </div>
  );
}
