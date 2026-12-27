import type { Block, Picture } from '@editora/react-native-viewer';

/** Takes out the addresses of pictures the app does not want loaded. Their description stays. */
export function onlyAllowed(blocks: Block[], allow: (src: string) => boolean): Block[] {
  const one = <T extends Picture>(picture: T): T => (picture.src && !allow(picture.src) ? { ...picture, src: undefined } : picture);
  const list = (inside: Block[]) => onlyAllowed(inside, allow);
  return blocks.map((block): Block => {
    switch (block.type) {
      case 'image': return one(block);
      case 'gallery': return { ...block, images: block.images.map(one) };
      case 'media': return block.poster && !allow(block.poster) ? { ...block, poster: undefined } : block;
      case 'quote': return { ...block, blocks: list(block.blocks) };
      case 'list': return { ...block, items: block.items.map((item) => ({ ...item, blocks: list(item.blocks) })) };
      case 'table': return { ...block, cells: block.cells.map((cell) => ({ ...cell, blocks: list(cell.blocks) })) };
      default: return block;
    }
  });
}
