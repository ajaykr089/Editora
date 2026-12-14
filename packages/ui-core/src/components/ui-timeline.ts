import { ElementBase } from '../ElementBase';

type TimelineItem = {
  title: string;
  description?: string;
  time?: string;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'info';
  active?: boolean;
};

const style = `
  :host {
    --ui-timeline-bg: color-mix(in srgb, var(--ui-color-surface, #ffffff) 95%, transparent);
    --ui-timeline-border: var(--ui-color-line, color-mix(in srgb, var(--ui-color-border, #cbd5e1) 76%, transparent));
    --ui-timeline-text: var(--ui-color-text, #0f172a);
    --ui-timeline-muted: var(--ui-color-muted, #526175);
    --ui-timeline-accent: var(--ui-color-primary, #2563eb);
    --ui-timeline-indicator-duration: 1.8s;

    display: block;
    min-inline-size: 0;
    color-scheme: light dark;
    font-family: var(--ui-font-family, "Inter", "IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  }

  .frame {
    border: 0;
    border-radius: 0;
    background: transparent;
    padding: 0;
    box-shadow: none;
  }

  .list {
    margin: 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 12px;
  }

  .item {
    display: grid;
    grid-template-columns: 20px minmax(0, 1fr);
    gap: 10px;
    min-inline-size: 0;
  }

  .rail {
    position: relative;
    display: flex;
    justify-content: center;
  }

  .rail::before {
    content: "";
    position: absolute;
    top: 12px;
    bottom: -14px;
    inline-size: 2px;
    background: color-mix(in srgb, var(--ui-timeline-border) 84%, transparent);
  }

  .item:last-child .rail::before {
    display: none;
  }

  .dot {
    position: relative;
    inline-size: 10px;
    block-size: 10px;
    margin-top: 3px;
    border-radius: 999px;
    background: var(--dot, var(--ui-timeline-accent));
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--dot, var(--ui-timeline-accent)) 18%, var(--ui-color-background, #ffffff));
  }

  .item[data-active="true"] .dot::after {
    content: "";
    position: absolute;
    inset: -6px;
    border-radius: inherit;
    border: 1px solid color-mix(in srgb, var(--dot, var(--ui-timeline-accent)) 62%, transparent);
    opacity: 0.5;
    animation: ui-timeline-dot-pulse var(--ui-timeline-indicator-duration) ease-out infinite;
    pointer-events: none;
  }

  .item[data-active="true"] .rail::before {
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--dot, var(--ui-timeline-accent)) 44%, transparent),
      color-mix(in srgb, var(--ui-timeline-border) 82%, transparent)
    );
  }

  .content {
    min-inline-size: 0;
    display: grid;
    gap: 4px;
  }

  .title {
    font-size: 13px;
    font-weight: 600;
    color: var(--ui-timeline-text);
  }

  .time,
  .description {
    font-size: 12px;
    color: var(--ui-timeline-muted);
  }

  :host([headless]) .frame {
    display: none;
  }

  :host([variant="contrast"]) {
    --ui-timeline-bg: #0f172a;
    --ui-timeline-border: #334155;
    --ui-timeline-text: #e2e8f0;
    --ui-timeline-muted: #93a4bd;
    --ui-timeline-accent: var(--ui-color-accent-on-dark, #93c5fd);
  }

  @media (prefers-reduced-motion: reduce) {
    .dot,
    .dot::after {
      transition: none !important;
      animation: none !important;
    }
  }

  @keyframes ui-timeline-dot-pulse {
    0% {
      transform: scale(0.9);
      opacity: 0.5;
    }
    70% {
      transform: scale(1.25);
      opacity: 0;
    }
    100% {
      transform: scale(1.25);
      opacity: 0;
    }
  }

  @media (prefers-contrast: more) {
    .frame {
      box-shadow: none;
    }

    .rail::before {
      inline-size: 3px;
    }
  }

  @media (forced-colors: active) {
    :host {
      --ui-timeline-bg: Canvas;
      --ui-timeline-border: CanvasText;
      --ui-timeline-text: CanvasText;
      --ui-timeline-muted: CanvasText;
      --ui-timeline-accent: Highlight;
    }

    .frame,
    .rail::before,
    .dot {
      forced-color-adjust: none;
      box-shadow: none;
    }

    .dot::after {
      animation: none !important;
    }

    .frame {
      background: Canvas;
      color: CanvasText;
      border-color: CanvasText;
    }

    .rail::before {
      background: CanvasText;
    }

    .dot {
      background: Highlight;
    }
  }
`;

const toneMap: Record<string, string> = {
  default: 'var(--ui-color-primary, #2563eb)',
  info: 'var(--ui-color-info, #0e7490)',
  success: 'var(--ui-color-success, #15803d)',
  warning: 'var(--ui-color-warning, #b45309)',
  danger: 'var(--ui-color-danger, #dc2626)'
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseItems(raw: string | null): TimelineItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => {
        if (!entry || typeof entry !== 'object') return null;
        const title = String((entry as any).title || '').trim();
        if (!title) return null;
        return {
          title,
          description: (entry as any).description ? String((entry as any).description) : undefined,
          time: (entry as any).time ? String((entry as any).time) : undefined,
          tone: (entry as any).tone,
          active: !!(entry as any).active
        } as TimelineItem;
      })
      .filter(Boolean) as TimelineItem[];
  } catch {
    return [];
  }
}

export class UITimeline extends ElementBase {
  static get observedAttributes() {
    return ['items', 'variant', 'headless'];
  }

  protected override render(): void {
    const items = parseItems(this.getAttribute('items'));
    const hasExplicitActive = items.some((item) => item.active);

    const content = items.length
      ? items
          .map((item, index) => {
            const tone = toneMap[item.tone || 'default'] || toneMap.default;
            const isActive = hasExplicitActive ? !!item.active : index === 0;
            return `
              <li class="item" part="item" data-active="${isActive ? 'true' : 'false'}">
                <div class="rail"><span class="dot" style="--dot:${tone}"></span></div>
                <article class="content">
                  <span class="title">${escapeHtml(item.title)}</span>
                  ${item.time ? `<span class="time">${escapeHtml(item.time)}</span>` : ''}
                  ${item.description ? `<span class="description">${escapeHtml(item.description)}</span>` : ''}
                </article>
              </li>
            `;
          })
          .join('')
      : '<div class="description">No timeline entries</div>';

    this.setContent(`
      <style>${style}</style>
      <section class="frame" part="frame">
        <ol class="list" part="list">${content}</ol>
      </section>
    `);
  }

  protected override shouldRenderOnAttributeChange(
    _name: string,
    _oldValue: string | null,
    _newValue: string | null
  ): boolean {
    return true;
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ui-timeline')) {
  customElements.define('ui-timeline', UITimeline);
}
