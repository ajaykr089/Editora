import React from 'react';
import { PageHeader, type PageHeaderProps } from './PageHeader';

export type PageToolbarProps = Omit<PageHeaderProps, 'children'> & {
  toolbar?: React.ReactNode;
  footer?: React.ReactNode;
  children?: React.ReactNode;
  surface?: 'none' | 'card';
};

export const PageToolbar = React.forwardRef<HTMLElement, PageToolbarProps>(function PageToolbar(
  {
    toolbar,
    footer,
    children,
    surface = 'card',
    className,
    style,
    ...pageHeaderProps
  },
  forwardedRef
) {
  return (
    <section
      className={className}
      style={{
        // Theme tokens, so the card follows a dark theme; radius matches ui-card.
        background: surface === 'card' ? 'var(--ui-color-surface, #ffffff)' : 'transparent',
        border: surface === 'card' ? '1px solid var(--ui-color-border, rgba(148, 163, 184, 0.28))' : 'none',
        borderRadius: surface === 'card' ? 'var(--base-card-radius, calc(var(--ui-radius, 6px) + 2px))' : 0,
        display: 'grid',
        gap: 12,
        minWidth: 0,
        padding: surface === 'card' ? 16 : 0,
        ...style,
      }}
    >
      <PageHeader {...pageHeaderProps} ref={forwardedRef} />
      {toolbar ? <div>{toolbar}</div> : null}
      {children ? <div>{children}</div> : null}
      {footer ? <div>{footer}</div> : null}
    </section>
  );
});

PageToolbar.displayName = 'PageToolbar';

export default PageToolbar;
