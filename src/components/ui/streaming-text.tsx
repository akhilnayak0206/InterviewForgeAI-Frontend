// "core" is streamdown without its raw-HTML parser: HTML in the text is shown as plain text, never as elements.
import { Streamdown } from "streamdown/core";

const controls = { code: { copy: true, download: false }, table: false };
const linkSafety = { enabled: false }; // plain links in a new tab, no "are you sure" dialog
// The text comes from an LLM: an image URL would be requested the moment it renders, and could carry data out.
const disallowedElements = ["img"];

/** Markdown that may still be arriving. `text` is everything received so far. Presentational: it never fetches. */
export function StreamingText({ text, isStreaming }: { text: string; isStreaming: boolean }) {
  return (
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
  );
}
