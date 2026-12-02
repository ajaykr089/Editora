// Temporary: @editora/ui-core 0.9.4's <ui-tabs> keeps its selected tab visible with scrollIntoView(),
// which also scrolls the page, so /components and /themes jumped down to their first tabs on load
// (1,690px at phone width). The fix is on branch fix/ui-tabs-page-scroll. Until a ui-core release with
// it is installed here, this installs the same method as <ui-tabs> is defined (pre-rendered tabs upgrade
// at that moment, so patching later would be too late). Delete this file and its import after upgrading.
type TabsElement = HTMLElement & { root: ShadowRoot };

function scrollSelectedTabIntoView(this: TabsElement, index: number): void {
  const nav = this.root?.querySelector(".nav") as HTMLElement | null;
  const button = this.root?.querySelector(`.tab[data-index="${index}"]`) as HTMLElement | null;
  if (!nav || !button) return;
  const centre = this.getAttribute("orientation") !== "vertical";
  const navRect = nav.getBoundingClientRect();
  const tabRect = button.getBoundingClientRect();
  let left = nav.scrollLeft;
  let top = nav.scrollTop;
  if (nav.scrollWidth > nav.clientWidth) {
    if (centre) left += tabRect.left - navRect.left - (nav.clientWidth - tabRect.width) / 2;
    else if (tabRect.left < navRect.left) left += tabRect.left - navRect.left;
    else if (tabRect.right > navRect.right) left += tabRect.right - navRect.right;
  }
  if (nav.scrollHeight > nav.clientHeight) {
    if (tabRect.top < navRect.top) top += tabRect.top - navRect.top;
    else if (tabRect.bottom > navRect.bottom) top += tabRect.bottom - navRect.bottom;
  }
  if (left === nav.scrollLeft && top === nav.scrollTop) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  nav.scrollTo({ left, top, behavior: reduce ? "auto" : "smooth" });
}

if (typeof window !== "undefined" && window.customElements) {
  const define = window.customElements.define.bind(window.customElements);
  window.customElements.define = (name, constructor, options) => {
    if (name === "ui-tabs" && "_scrollSelectedTabIntoView" in constructor.prototype) {
      constructor.prototype._scrollSelectedTabIntoView = scrollSelectedTabIntoView;
    }
    define(name, constructor, options);
  };
}

export {};
