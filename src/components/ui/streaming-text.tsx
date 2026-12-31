"use client";

import { useEffect, useRef } from "react";
// "core" is streamdown without its raw-HTML parser: HTML in the text is shown as plain text, never as elements.
import { Streamdown } from "streamdown/core";

const controls = { code: { copy: true, download: false }, table: false };
const linkSafety = { enabled: false }; // plain links in a new tab, no "are you sure" dialog
// The text comes from an LLM: an image URL would be requested the moment it renders, and could carry data out.
const disallowedElements = ["img"];

/** Markdown that may still be arriving. `text` is everything received so far. Presentational: it never fetches. */
export function StreamingText({ text, isStreaming }: { text: string; isStreaming: boolean }) {
  const ref = useRef<HTMLDivElement>(null);

  // Long code lines and wide tables scroll sideways inside their box. Only then the keyboard needs to reach the box.
  useEffect(() => {
    const root = ref.current!;
    const update = () => {
      const boxes = root.querySelectorAll<HTMLElement>("[data-streamdown=code-block-body], [data-streamdown=table-wrapper] > div");
      for (const box of boxes) {
        if (box.scrollWidth > box.clientWidth) box.tabIndex = 0;
        else box.removeAttribute("tabindex");
      }
    };
    const observer = new ResizeObserver(update);
    observer.observe(root);
    if (!isStreaming) update();
    return () => observer.disconnect();
  }, [isStreaming]);

  return (
    <div ref={ref}>
      <Streamdown
        className="streaming-text"
        caret="block"
        isAnimating={isStreaming}
        controls={controls}
        lineNumbers={false}
        tableMaxHeight={0} // no limit: a table cut off at 300px hid its last rows
        linkSafety={linkSafety}
        disallowedElements={disallowedElements}
      >
        {text}
      </Streamdown>
    </div>
  );
}
