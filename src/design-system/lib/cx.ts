import { createCn } from "cn/config";

/**
 * Class-name join + Tailwind conflict resolution. Listing the scales tokens.css
 * adds lets `cx("rounded-control", "rounded-full")` keep only the last, as with
 * built-in scales. Add a key here whenever tokens.css gains a new one.
 */
export const cx = createCn({
  extend: {
    theme: {
      text: [
        "title",
        "heading",
        "body-lg",
        "body",
        "label",
        "caption",
        "micro",
        "code",
      ],
      radius: ["control", "inner", "box", "popup"],
      shadow: ["relief", "low", "medium", "high"],
      ease: ["snap", "soft"],
      animate: ["ds-spin", "ds-shimmer"],
    },
  },
});
