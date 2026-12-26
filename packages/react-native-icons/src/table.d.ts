// Written by scripts/build.mjs, once per module format.
import type { IconComponent } from './types';

/** Every built-in icon by name. In the CommonJS build each is loaded when it is first asked for. */
export declare const load: Record<string, () => IconComponent>;
/** Other names an icon can be asked for by, such as `close` for `x`. */
export declare const aliases: Record<string, string>;
