import { applyInlineStyle } from '../../shared/inlineStyle';
import type { Plugin } from "@editora/core";
import { activeSelection } from '../../shared/shadowSelection';

/**
 * FontSizePlugin - Native implementation for font size formatting
 *
 * Features:
 * - Decrease/Increase font size buttons (−/+)
 * - Manual font size input field with CSS unit support (px, em, rem)
 * - Range: 8-72px or 0.5-5em/rem
 * - Updates input to show current size with unit
 *
 * Commands:
 * - decreaseFontSize: Decrease font size by 2px (or 0.125em/rem)
 * - increaseFontSize: Increase font size by 2px (or 0.125em/rem)
 * - setFontSize: Set specific font size from input (supports px, em, rem)
 *
 * UI/UX Features:
 * - Three toolbar items: decrease button, input, increase button
 * - Input shows current font size from selection with unit
 * - Simple +/− text icons matching React version
 * - Unit preservation (if user sets em, stays in em)
 */
export const FontSizePlugin = (): Plugin => {
  return {
    name: "fontSize",

    marks: {
      fontSize: {
        attrs: {
          size: { default: null },
        },
        parseDOM: [
          {
            tag: 'span[style*="font-size"]',
            getAttrs: (dom) => {
              const element = dom as HTMLElement;
              const size = element.style.fontSize;
              return size ? { size } : false;
            },
          },
          {
            tag: "font[size]",
            getAttrs: (dom) => {
              const element = dom as HTMLElement;
              const size = element.getAttribute("size");
              return size ? { size } : false;
            },
          },
        ],
        toDOM: (mark) => {
          return ["span", { style: `font-size: ${mark.attrs?.size}` }, 0];
        },
      },
    },

    toolbar: [
      {
        label: "Font Size",
        command: "fontSize",
        type: "group",
        items: [
          {
            label: "Decrease Font Size",
            command: "decreaseFontSize",
            icon: "−",
            type: "button",
          },
          {
            label: "Font Size",
            command: "setFontSize",
            type: "input",
            placeholder: "14",
          },
          {
            label: "Increase Font Size",
            command: "increaseFontSize",
            icon: "+",
            type: "button",
          },
        ],
      },
    ],

    commands: {
      decreaseFontSize: () => {
        try {
          const applied = applyFontSizeChange(-2);
          updateFontSizeInput();
          return applied;
        } catch (error) {
          console.error("Failed to decrease font size:", error);
          return false;
        }
      },

      increaseFontSize: () => {
        try {
          const applied = applyFontSizeChange(2);
          updateFontSizeInput();
          return applied;
        } catch (error) {
          console.error("Failed to increase font size:", error);
          return false;
        }
      },

      setFontSize: (size?: string) => {
        if (!size) return false;

        try {
          // Parse size with unit support (px, em, rem)
          const trimmedSize = size.trim();
          const match = trimmedSize.match(/^(\d+(?:\.\d+)?)(px|em|rem)?$/i);

          if (!match) return false;

          const value = parseFloat(match[1]);
          const unit = match[2]?.toLowerCase() || "px"; // Default to px if no unit

          // Unit-specific validation
          if (unit === "px" && (value < 8 || value > 72)) return false;
          if ((unit === "em" || unit === "rem") && (value < 0.5 || value > 5))
            return false;

          return applyInlineStyle("font-size", `${value}${unit}`);
        } catch (error) {
          console.error("Failed to set font size:", error);
          return false;
        }
      },
    },

    keymap: {},
  };
};

const FONT_SIZE_KEYWORD_TO_PX: Record<string, number> = {
  "xx-small": 9,
  "x-small": 10,
  small: 13,
  medium: 16,
  large: 18,
  "x-large": 24,
  "xx-large": 32,
  "xxx-large": 48,
  smaller: 13,
  larger: 18,
};

function parseFontSizeValue(raw: string): { value: number; unit: string } | null {
  const size = raw.trim().toLowerCase();
  const numericMatch = size.match(/^(\d+(?:\.\d+)?)(px|em|rem)$/i);
  if (numericMatch) {
    return {
      value: parseFloat(numericMatch[1]),
      unit: numericMatch[2].toLowerCase(),
    };
  }

  const keywordValue = FONT_SIZE_KEYWORD_TO_PX[size];
  if (keywordValue) {
    return { value: keywordValue, unit: "px" };
  }

  return null;
}

/**
 * Helper function to apply relative font size change
 */
function applyFontSizeChange(delta: number): boolean {
  const selection = activeSelection();
  if (!selection || selection.rangeCount === 0) return false;

  // Get current font size from selection with unit
  const { value, unit } = getCurrentFontSizeFromSelection();

  // Calculate delta based on unit
  let adjustedDelta = delta;
  if (unit === "em" || unit === "rem") {
    // For em/rem, use smaller increments (0.125 = 2px at 16px base)
    adjustedDelta = delta * 0.125;
  }

  // Calculate new size with bounds based on unit
  let newSize: number;
  if (unit === "px") {
    newSize =
      delta < 0 ? Math.max(8, value + delta) : Math.min(72, value + delta);
  } else {
    newSize =
      delta < 0
        ? Math.max(0.5, value + adjustedDelta)
        : Math.min(5, value + adjustedDelta);
  }

  return applyInlineStyle("font-size", `${newSize}${unit}`);
}

/**
 * Helper function to get current font size from selection with unit
 */
function getCurrentFontSizeFromSelection(): { value: number; unit: string } {
  const selection = activeSelection();
  if (!selection || selection.rangeCount === 0) {
    return { value: 14, unit: "px" };
  }

  const range = selection.getRangeAt(0);
  const startContainer = range.startContainer;
  const element =
    startContainer.nodeType === Node.TEXT_NODE
      ? startContainer.parentElement
      : (startContainer as Element);

  if (element) {
    // First check if there's an inline style with font-size (preserves user's unit choice)
    const inlineStyle = (element as HTMLElement).style?.fontSize;
    if (inlineStyle) {
      const parsed = parseFontSizeValue(inlineStyle);
      if (parsed) {
        return parsed;
      }
    }

    // Fall back to computed style (usually returns px)
    const computedStyle = window.getComputedStyle(element);
    const fontSize = computedStyle.fontSize;
    const parsed = parseFontSizeValue(fontSize);
    if (parsed) {
      return parsed;
    }
  }

  return { value: 14, unit: "px" };
}

/**
 * Update font size input field to reflect current selection
 */
function updateFontSizeInput() {
  setTimeout(() => {
    const { value, unit } = getCurrentFontSizeFromSelection();
    const selection = activeSelection();
    if (!selection || selection.rangeCount === 0) return;

    let editorContainer: HTMLElement | null = null;
    const range = selection.getRangeAt(0);
    let node: Node | null = range.startContainer;

    // Traverse up to find the editor container.
    while (node) {
      if (
        node instanceof HTMLElement &&
        (node.classList.contains("rte-editor") ||
          node.classList.contains("editora-editor") ||
          node.hasAttribute("data-editora-editor"))
      ) {
        editorContainer = node;
        break;
      }
      node = node.parentNode;
    }

    if (!editorContainer) return;

    const toolbarScope =
      (editorContainer.querySelector(
        ".rte-toolbar-wrapper, .editora-toolbar-container",
      ) as HTMLElement | null) || editorContainer;

    const inputs = Array.from(
      toolbarScope.querySelectorAll(
        'input[data-command="setFontSize"], input.editora-toolbar-input.font-size, input.rte-toolbar-input.font-size, input[title="Font Size"]',
      ),
    ) as HTMLInputElement[];

    if (inputs.length === 0) return;

    // Format value: remove trailing zeros and show unit
    const formattedValue =
      value % 1 === 0
        ? value.toString()
        : value.toFixed(2).replace(/\.?0+$/, "");
    const text = `${formattedValue}${unit}`;

    inputs.forEach((input) => {
      input.value = text;
    });
  }, 10);
}
