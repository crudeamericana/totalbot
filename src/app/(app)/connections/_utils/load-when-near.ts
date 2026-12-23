/** How far ahead of the end the next batch starts loading, so scrolling rarely meets the bottom. */
const aheadMargin = "600px 0px";

/**
 * A ref callback for the element after a list: it calls `load` once that element comes near the
 * viewport. Re-made each render, so after a batch arrives it checks again and keeps filling a tall
 * screen; `enabled` false (loading, or the last load failed) leaves it to the button.
 */
export const loadWhenNear =
  (load: () => void, enabled: boolean) => (node: HTMLElement | null) => {
    if (node === null || !enabled) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting === true) {
          observer.disconnect();
          load();
        }
      },
      { rootMargin: aheadMargin },
    );
    observer.observe(node);
    return () => observer.disconnect();
  };
