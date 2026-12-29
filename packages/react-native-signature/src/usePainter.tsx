import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Image, PixelRatio, Platform, View } from 'react-native';
import Svg, { ForeignObject, G, Image as SvgImage, Rect } from 'react-native-svg';
import { frameOf, pixelsOf, toPng, type PngOptions } from './drawing';
import { fontOf, Ink } from './Ink';
import { isEmpty, type Box, type Drawing } from './model';
import type { SignaturePhoto } from './SignaturePad';
import type { SignatureTheme } from './theme';

const PHOTO_FAILED = 'The photo could not be loaded.';
const LARGE = 1000000;
const isIOS = Platform.OS === 'ios';

interface Canvas { toDataURL(done: (data: string) => void, options?: object): void }
interface Picture { drawing: Drawing; frame: Box; photo?: SignaturePhoto; options: PngOptions; width: number; height: number; done: (data: string | null) => void; failed: (error: Error) => void }

export interface Painter {
  /** A `data:` address, or `null` when nothing was drawn. */
  paint: (drawing: Drawing | null | undefined, options?: PngOptions, photo?: SignaturePhoto) => Promise<string | null>;
  /** Has to be drawn somewhere by the component. It is not seen. */
  element: ReactNode;
}

/** Paints what JavaScript cannot: a typed name, with the fonts of the phone, from a copy that is not seen. And a photo below the ink. */
export function usePainter(look: SignatureTheme): Painter {
  const [picture, setPicture] = useState<Picture | null>(null);
  const svg = useRef<Canvas | null>(null);
  const waiting = useRef<Picture | null>(null);
  // The photo has to be there before the picture is taken.
  const [loaded, setLoaded] = useState<Picture | null>(null);
  useEffect(() => {
    if (!picture) return undefined;
    waiting.current = picture;
    if (!picture.photo || loaded === picture) return undefined;
    const late = setTimeout(() => {
      if (waiting.current !== picture) return;
      waiting.current = null;
      picture.failed(new Error(PHOTO_FAILED));
      setPicture(null);
    }, 15000);
    return () => clearTimeout(late);
  }, [picture, loaded]);
  useEffect(() => {
    if (!picture || (picture.photo && loaded !== picture)) return undefined;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        if (!svg.current) return;
        // iOS takes the size of the view, times the pixels for each point. On Android that is not exact, but it can be told.
        svg.current.toDataURL((data) => {
          if (waiting.current !== picture) return;
          waiting.current = null;
          picture.done(data ? `data:image/png;base64,${data.replace(/\s/g, '')}` : null);
          setPicture(null);
        }, isIOS ? undefined : { width: picture.width, height: picture.height });
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [picture, loaded]);
  useEffect(() => () => waiting.current?.done(null), []);

  const paint = useCallback<Painter['paint']>(async (drawing, options = {}, photo) => {
    if (!drawing || isEmpty(drawing)) return null;
    // A photo is kept whole.
    const frame = frameOf(drawing, photo ? {} : options);
    const { width, height } = pixelsOf(frame, options);
    // The phone paints a large picture much faster than JavaScript does.
    if (!photo && !drawing.typed?.text.trim() && width * height <= LARGE) return toPng(drawing, options);
    waiting.current?.done(null);
    return new Promise((done, failed) => setPicture({ drawing, frame, photo, options, width, height, done, failed }));
  }, []);

  // A photo is only loaded on Android when it is drawn, and what cannot be seen at all is not.
  const element = picture ? (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, overflow: 'hidden', opacity: 0.01 }}>
      <Svg ref={svg} style={{ position: 'absolute', left: 0, top: 0 }} width={picture.width / PixelRatio.get()} height={picture.height / PixelRatio.get()} viewBox={`${picture.frame.x} ${picture.frame.y} ${picture.frame.width} ${picture.frame.height}`}>
        {picture.options.background ? <Rect x={picture.frame.x} y={picture.frame.y} width={picture.frame.width} height={picture.frame.height} fill={picture.options.background} /> : null}
        {/* The pad has its shape. What the photo itself says can be from before it was turned upright. */}
        {picture.photo && isIOS ? <SvgImage href={picture.photo} width={picture.drawing.width} height={picture.drawing.height} preserveAspectRatio="none" onLoad={() => setLoaded(picture)} /> : null}
        {/* The SVG would load all of it on Android, too much for its memory. An image is only read as large as it is shown. */}
        {picture.photo && !isIOS ? (
          <G transform={`scale(${(picture.drawing.width * PixelRatio.get()) / picture.width})`}>
            <ForeignObject x={0} y={0} width={picture.width / PixelRatio.get()} height={picture.height / PixelRatio.get()}>
              <Image
                source={picture.photo}
                resizeMethod="resize"
                resizeMode="stretch"
                fadeDuration={0}
                onLoad={() => setLoaded(picture)}
                onError={() => {
                  if (waiting.current !== picture) return;
                  waiting.current = null;
                  picture.failed(new Error(PHOTO_FAILED));
                  setPicture(null);
                }}
                style={{ width: picture.width / PixelRatio.get(), height: picture.height / PixelRatio.get() }}
              />
            </ForeignObject>
          </G>
        ) : null}
        <Ink drawing={picture.drawing} ink={picture.options.ink ?? '#000000'} font={fontOf(look)} />
      </Svg>
    </View>
  ) : null;
  return { paint, element };
}
