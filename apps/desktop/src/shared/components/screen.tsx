import type { ReactNode } from "react";

/** Main screen: its title, its actions on the right and its content. */
export function Screen({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-10 py-8">
      <div className="flex items-center gap-2">
        <h1 className="flex-1 font-heading text-2xl font-medium">{title}</h1>
        {actions}
      </div>
      {children}
    </main>
  );
}
