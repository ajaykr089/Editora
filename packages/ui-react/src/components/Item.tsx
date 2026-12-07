import React, { useImperativeHandle, useRef } from 'react';
import '@editora/ui-core/item';

// The client Item adds link routing to the server one (which has no hooks, so it stays usable from
// server components): a linked item goes through <NavigationProvider> like Sidebar and Breadcrumb links.
import { Item as ServerItem, type ItemProps as ServerItemProps } from './server/Item';
import { useNavigateBridge, type ComponentNavigateDetail } from './_internals';
import { useNavigationContext } from './NavigationProvider';

export type ItemProps = ServerItemProps & {
  /**
   * Called before a linked item's link is followed. `detail.preventDefault()` keeps the page so your
   * router can handle `detail.href`; one `<NavigationProvider>` does this for every link in the app.
   */
  onNavigate?: (detail: ComponentNavigateDetail<{ href: string }>) => void;
};

export const Item = React.forwardRef<HTMLElement, ItemProps>(function Item({ onNavigate, ...props }, forwardedRef) {
  const ref = useRef<HTMLElement | null>(null);
  useImperativeHandle(forwardedRef, () => ref.current as HTMLElement);
  useNavigateBridge(ref, onNavigate, useNavigationContext());
  return <ServerItem ref={ref} {...props} />;
});
Item.displayName = 'Item';

export default Item;
