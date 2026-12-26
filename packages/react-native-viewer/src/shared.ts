import { createContext, useContext, type ComponentType, type ReactElement, type ReactNode } from 'react';
import type { ImageURISource } from 'react-native';
import type { CodeBlock, GalleryBlock, ImageBlock, MediaBlock, Mention, TableBlock } from './model';
import type { ResolvedTheme } from './theme';

export interface PressedImage {
  src: string;
  alt: string;
  /** The address the picture links to, if it does. */
  link?: string;
}
export interface PressedComment {
  id: string;
  resolved: boolean;
}

/** Words the viewer says itself, for screen readers and for media it has no player for. */
export interface ContentLabels {
  checked: string;
  unchecked: string;
  video: string;
  audio: string;
  embed: string;
  image: string;
  imageUnavailable: string;
}
export const LABELS: ContentLabels = {
  checked: 'Done',
  unchecked: 'Not done',
  video: 'Video',
  audio: 'Audio',
  embed: 'Embedded content',
  image: 'Picture',
  imageUnavailable: 'Picture not available',
};

export interface RenderInfo {
  theme: ResolvedTheme;
  /** What the viewer would draw. */
  children: ReactElement;
}
/** Your own component for a kind of content. Return `info.children` to keep the viewer's. */
export interface ContentRenderers {
  /** Videos, audio and embedded players. */
  media?: (block: MediaBlock, info: RenderInfo) => ReactNode;
  code?: (block: CodeBlock, info: RenderInfo) => ReactNode;
  /** Formulas of their own (`inline: false`) and in a line of text (`inline: true`). */
  formula?: (formula: { formula: string; format: 'latex' | 'mathml'; inline: boolean }, info: RenderInfo) => ReactNode;
  image?: (block: ImageBlock, info: RenderInfo) => ReactNode;
  gallery?: (block: GalleryBlock, info: RenderInfo) => ReactNode;
  table?: (block: TableBlock, info: RenderInfo) => ReactNode;
}

export interface Shared {
  theme: ResolvedTheme;
  labels: ContentLabels;
  renderers: ContentRenderers;
  selectable: boolean;
  maxFontSizeMultiplier?: number;
  ImageComponent: ComponentType<any>;
  imageSource: (src: string) => ImageURISource;
  openLink: (url: string) => void;
  pressMention?: (mention: Mention) => void;
  pressComment?: (comment: PressedComment) => void;
  pressImage?: (image: PressedImage) => void;
}

const SharedContext = createContext<Shared | null>(null);
export const SharedProvider = SharedContext.Provider;
export function useShared(): Shared {
  const shared = useContext(SharedContext);
  if (!shared) throw new Error('Content is drawn inside <EditoraContent> or <EditoraContentList>.');
  return shared;
}
