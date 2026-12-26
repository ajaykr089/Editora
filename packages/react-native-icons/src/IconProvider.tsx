import { createContext, useContext, useMemo } from 'react';
import type { ReactElement, ReactNode } from 'react';
import type { IconStyleProps } from './types';

const IconContext = /*#__PURE__*/ createContext<IconStyleProps>({});

export type IconProviderProps = IconStyleProps & { children?: ReactNode };

/** Defaults for every icon below it. A provider inside another one changes only what it sets. */
export function IconProvider({
  children,
  variant,
  size,
  color,
  secondaryColor,
  strokeWidth,
  iconWeight,
  strokeLinecap,
  strokeLinejoin,
  rtl,
}: IconProviderProps): ReactElement {
  const parent = useContext(IconContext);
  const value = useMemo<IconStyleProps>(
    () => ({
      variant: variant ?? parent.variant,
      size: size ?? parent.size,
      color: color ?? parent.color,
      secondaryColor: secondaryColor ?? parent.secondaryColor,
      // A width or a weight set here replaces both of the parent's: a parent's width would hide this weight.
      strokeWidth: strokeWidth ?? (iconWeight ? undefined : parent.strokeWidth),
      iconWeight: iconWeight ?? parent.iconWeight,
      strokeLinecap: strokeLinecap ?? parent.strokeLinecap,
      strokeLinejoin: strokeLinejoin ?? parent.strokeLinejoin,
      rtl: rtl ?? parent.rtl,
    }),
    [parent, variant, size, color, secondaryColor, strokeWidth, iconWeight, strokeLinecap, strokeLinejoin, rtl]
  );
  return <IconContext.Provider value={value}>{children}</IconContext.Provider>;
}

/** The defaults set by the providers above. */
export function useIconDefaults(): IconStyleProps {
  return useContext(IconContext);
}
