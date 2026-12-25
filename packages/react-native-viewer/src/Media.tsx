import { useState, type ReactElement } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { GalleryBlock, ImageBlock, MediaBlock, Picture } from './model';
import { useShared } from './shared';
import { watchUrl } from './urls';

// The shape of pictures seen before, so that a list scrolled back does not jump while they load again.
const shapes = new Map<string, { width: number; height: number }>();
const SHAPES_KEPT = 300;
const shapeKey = (src: string) => (src.length > 300 ? `${src.length}:${src.slice(0, 40)}${src.slice(-200)}` : src);

function Missing({ text }: { text: string }) {
  const { theme } = useShared();
  return (
    <View style={{ borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius, padding: 12 }}>
      <Text style={{ color: theme.colors.mutedText, fontSize: theme.fontSize * 0.875 }}>{text}</Text>
    </View>
  );
}

/** A picture in its own shape. In a gallery every picture is 4 to 3, so that the rows line up. */
function PictureView({ picture, cropped }: { picture: Picture; cropped?: boolean }): ReactElement {
  const shared = useShared();
  const { theme, labels, ImageComponent, pressImage } = shared;
  const { src, alt, link } = picture;
  const [failed, setFailed] = useState<string>();
  const [, redraw] = useState(0);
  if (!src || failed === src) return <Missing text={alt || labels.imageUnavailable} />;

  const key = shapeKey(src);
  const known = shapes.get(key);
  const { width, height, widthPercent } = picture;
  const ratio = cropped ? 4 / 3 : width && height && !known ? width / height : known ? known.width / known.height : 16 / 9;
  // Its own width when the document gives none, and never wider than the space there is.
  const shown = widthPercent !== undefined ? `${Math.min(100, widthPercent)}%` : width ?? known?.width ?? '100%';

  const onLoad = (event: any) => {
    const size = event?.nativeEvent?.source ?? event?.source ?? event?.nativeEvent;
    if (!(size?.width > 0 && size?.height > 0)) return;
    if (known && Math.abs(known.width / known.height - size.width / size.height) < 0.01) return;
    if (shapes.size >= SHAPES_KEPT) shapes.delete(shapes.keys().next().value!);
    shapes.set(key, { width: size.width, height: size.height });
    redraw((count) => count + 1);
  };
  const press = link ? () => shared.openLink(link) : pressImage && (() => pressImage({ src, alt }));
  // The outer box is made narrow enough first; the shape is then that of the width there really is.
  const box = { width: cropped ? '100%' : shown, maxWidth: '100%' };
  const image = (
    <ImageComponent
      source={shared.imageSource(src)}
      style={{ width: '100%', aspectRatio: ratio, borderRadius: theme.radius }}
      resizeMode={cropped ? 'cover' : 'contain'}
      onLoad={onLoad}
      onError={() => setFailed(src)}
      accessible={!press && !!alt}
      accessibilityRole={press ? undefined : 'image'}
      accessibilityLabel={press ? undefined : alt || undefined}
      alt={alt}
    />
  );
  if (!press) return <View style={box}>{image}</View>;
  return (
    <Pressable onPress={press} accessibilityRole={link ? 'link' : 'imagebutton'} accessibilityLabel={alt || labels.image} style={box}>
      {image}
    </Pressable>
  );
}

export function ImageView({ block }: { block: ImageBlock }) {
  const align = block.align === 'left' ? 'flex-start' : block.align === 'right' ? 'flex-end' : 'center';
  // Left is left, whichever way the text runs.
  return (
    <View style={{ direction: 'ltr', alignItems: align }}>
      <PictureView picture={block} />
    </View>
  );
}

export function GalleryView({ block }: { block: GalleryBlock }) {
  const rows: Picture[][] = [];
  block.images.forEach((image, index) => {
    if (index % block.columns === 0) rows.push([]);
    rows[rows.length - 1].push(image);
  });
  return (
    <View style={{ gap: 8 }}>
      {rows.map((row, index) => (
        <View key={index} style={{ flexDirection: 'row', gap: 8 }}>
          {Array.from({ length: block.columns }, (_, column) => (
            <View key={column} style={{ flex: 1 }}>
              {row[column] ? <PictureView picture={row[column]} cropped /> : null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** A video, a recording or an embedded player: a card that opens it. Playing it in place takes a renderer of the app. */
export function MediaCard({ block }: { block: MediaBlock }) {
  const shared = useShared();
  const { theme, labels, ImageComponent } = shared;
  const { colors } = theme;
  const kind = labels[block.kind];
  const url = watchUrl(block.src!);
  const site = /^https?:\/\/(?:www\.)?([^/:?#]+)/i.exec(url)?.[1] ?? '';
  return (
    <Pressable
      onPress={() => shared.openLink(url)}
      accessibilityRole="link"
      accessibilityLabel={[kind, block.title, site].filter(Boolean).join(', ')}
      style={{ borderWidth: 1, borderColor: colors.border, borderRadius: theme.radius, overflow: 'hidden', backgroundColor: colors.codeBackground }}
    >
      {block.poster ? <ImageComponent source={shared.imageSource(block.poster)} style={{ width: '100%', aspectRatio: 16 / 9 }} resizeMode="cover" /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', padding: 12, gap: 12 }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.link, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: 0,
              height: 0,
              marginLeft: 3,
              borderTopWidth: 7,
              borderBottomWidth: 7,
              borderLeftWidth: 11,
              borderTopColor: 'transparent',
              borderBottomColor: 'transparent',
              borderLeftColor: colors.background,
            }}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={2} style={{ color: colors.codeText, fontSize: theme.fontSize, fontWeight: '600' }}>
            {block.title || kind}
          </Text>
          <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: theme.fontSize * 0.8125 }}>
            {site}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}
