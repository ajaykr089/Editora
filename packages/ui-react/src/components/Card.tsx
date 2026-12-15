import React from 'react';
import '@editora/ui-core/card';
import { createUIElement, warnIfElementNotRegistered } from './_internals';

const CARD_RUNTIME_STYLE_ID = 'editora-ui-react-card-runtime-styles';

function ensureCardRuntimeStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(CARD_RUNTIME_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = CARD_RUNTIME_STYLE_ID;
  style.textContent = `
    ui-card [data-ui-card-header] {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: var(--ui-card-header-gap, 4px) 0;
      align-items: start;
    }

    ui-card [data-ui-card-header] > :not([data-ui-card-actions]) {
      grid-column: 1;
    }

    /* Card.Actions: on the title's row, at the end, whatever else the header holds. */
    ui-card [data-ui-card-actions] {
      grid-column: 2;
      grid-row: 1;
      align-self: center;
      display: flex;
      align-items: center;
      gap: var(--ui-card-actions-gap, 8px);
      margin-inline-start: var(--ui-card-actions-offset, 12px);
    }

    ui-card [data-ui-card-footer] {
      font-size: var(--ui-card-footer-size, 13px);
      line-height: var(--ui-card-footer-line-height, 18px);
      color: var(--ui-color-muted, #526175);
    }

    ui-card [data-ui-card-media] {
      display: block;
      min-block-size: var(--ui-card-media-min-height, 148px);
    }

    ui-card [data-ui-card-title] {
      display: block;
      margin: 0;
      font-size: var(--ui-card-title-size, 18px);
      line-height: var(--ui-card-title-line-height, 24px);
      font-weight: 700;
      color: var(--ui-color-text, #202020);
    }

    ui-card [data-ui-card-description] {
      display: block;
      margin: 0;
      font-size: var(--ui-card-description-size, 14px);
      line-height: var(--ui-card-description-line-height, 20px);
      color: var(--ui-color-muted, #526175);
    }
  `;
  document.head.appendChild(style);
}

export type CardProps = React.HTMLAttributes<HTMLElement> & {
  variant?: 'surface' | 'outline' | 'soft' | 'solid' | 'ghost' | 'glass' | 'contrast';
  size?: 'sm' | 'md' | 'lg' | '1' | '2' | '3';
  radius?: number | string;
  tone?: 'brand' | 'neutral' | 'info' | 'success' | 'warning' | 'danger';
  elevation?: 'none' | 'low' | 'high';
  interactive?: boolean;
  disabled?: boolean;
  children?: React.ReactNode;
};

// A title above a description, or a header above the body, are separate words. Without a space between
// them their text runs together ("summaryPress Enter"), in the card's name and to any tool that reads it.
function spaced(children: React.ReactNode): React.ReactNode {
  const items = React.Children.toArray(children);
  if (items.length < 2) return children;
  return items.flatMap((item, index) => (index === 0 ? [item] : [' ', item]));
}

const Card = React.forwardRef<HTMLElement, CardProps>(function Card(
  { variant, size, radius, tone, elevation, interactive, disabled, children, ...rest },
  ref
) {
  React.useEffect(() => {
    warnIfElementNotRegistered('ui-card', 'Card');
    ensureCardRuntimeStyles();
  }, []);

  const props: Record<string, unknown> = { ref, ...rest };
  if (variant) props.variant = variant;
  if (size) props.size = size;
  if (radius !== undefined) props.radius = String(radius);
  if (tone) props.tone = tone;
  if (elevation) props.elevation = elevation;
  if (interactive) props.interactive = true;
  if (disabled) props.disabled = true;
  return createUIElement('ui-card', props, spaced(children));
});

export interface CardSectionProps extends React.HTMLAttributes<HTMLElement> {
  as?: keyof React.JSX.IntrinsicElements;
  children?: React.ReactNode;
}

function createCardSection(
  defaultTag: keyof React.JSX.IntrinsicElements,
  displayName: string,
  slot?: string,
  dataAttr?: string
) {
  const Component = React.forwardRef<HTMLElement, CardSectionProps>(function CardSection(
    { as, children, style, ...rest },
    forwardedRef
  ) {
    const Tag = (as || defaultTag) as keyof React.JSX.IntrinsicElements;
    const props: Record<string, unknown> = { ref: forwardedRef, ...rest };
    if (slot) props.slot = slot;
    if (dataAttr) props[dataAttr] = '';
    if (style) props.style = style;
    return React.createElement(Tag, props, spaced(children));
  });
  Component.displayName = displayName;
  return Component;
}

const CardHeader = createCardSection('div', 'Card.Header', 'header', 'data-ui-card-header');
const CardFooter = createCardSection('div', 'Card.Footer', 'footer', 'data-ui-card-footer');
const CardInset = createCardSection('div', 'Card.Inset', 'inset');
const CardMedia = createCardSection('div', 'Card.Media', 'media', 'data-ui-card-media');
const CardTitle = createCardSection('h3', 'Card.Title', undefined, 'data-ui-card-title');
const CardDescription = createCardSection('p', 'Card.Description', undefined, 'data-ui-card-description');
/** Buttons or menus for the card, placed on the title's row inside Card.Header. */
const CardActions = createCardSection('div', 'Card.Actions', undefined, 'data-ui-card-actions');

// Create composed component with sub-components as properties
const ComposedCard = Object.assign(Card, {
  Header: CardHeader,
  Footer: CardFooter,
  Inset: CardInset,
  Media: CardMedia,
  Title: CardTitle,
  Description: CardDescription,
  Actions: CardActions,
});

export { ComposedCard as Card };
export default ComposedCard;
