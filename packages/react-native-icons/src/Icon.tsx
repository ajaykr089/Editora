import { forwardRef } from 'react';
import type Svg from 'react-native-svg';
import { aliases, load } from './table';
import type { IconName } from './names';
import type { IconComponent, NamedIconProps } from './types';

const has = (table: object, key: string) => Object.prototype.hasOwnProperty.call(table, key);

/** The names of all built-in icons. */
export const iconNames = /*#__PURE__*/ Object.keys(load) as IconName[];

/** The component for a name or an alias, or undefined when there is no such icon. */
export function getIconComponent(name: IconName): IconComponent;
export function getIconComponent(name: string): IconComponent | undefined;
export function getIconComponent(name: string): IconComponent | undefined {
  const key = has(load, name) ? name : has(aliases, name) ? aliases[name] : undefined;
  return key ? load[key]() : undefined;
}

export type IconProps = NamedIconProps & {
  /** A built-in name autocompletes; an alias such as `close` works too. An unknown name draws nothing. */
  name: IconName | (string & {});
};

/**
 * An icon by name, for names that come from data. It puts every icon in the bundle: for an icon you know when
 * you write the code, import its component.
 */
export const Icon = /*#__PURE__*/ forwardRef<Svg, IconProps>(function Icon({ name, ...props }, ref) {
  const Component = getIconComponent(name);
  return Component ? <Component ref={ref} {...props} /> : null;
});
