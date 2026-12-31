import { useEffect, useRef, type RefObject } from "react";

/**
 * Starts at the end of the page and stays there while `content` grows, until the reader scrolls up. Scrolling back
 * to the end, or calling the returned function, follows again. `footer` sticks to the bottom of the window.
 */
export function useFollowEnd(content: RefObject<HTMLElement | null>, footer: RefObject<HTMLElement | null>) {
  const following = useRef(true);

  useEffect(() => {
    const page = document.documentElement;
    const distance = () => page.scrollHeight - page.clientHeight - window.scrollY;
    let last = window.scrollY;
    following.current = true; // also when coming back to this tab

    function onScroll() {
      // New text can arrive before this runs, so only moving up counts as leaving the end.
      if (window.scrollY < last && distance() > 1) {
        following.current = false;
        page.style.overflowAnchor = "";
      } else if (distance() < 50) following.current = true;
      last = window.scrollY;
    }
    // Runs once at the start, and before each repaint that changes the height.
    const observer = new ResizeObserver(() => {
      // Tabbing to a link must not leave it behind the footer.
      page.style.scrollPaddingBottom = `${footer.current?.offsetHeight ?? 0}px`;
      if (!following.current) return;
      // Otherwise the browser holds on to a message higher up when the oldest one leaves the list.
      page.style.overflowAnchor = "none";
      window.scrollTo({ top: page.scrollHeight, behavior: "instant" });
      last = window.scrollY; // a shorter page moves up by itself: that is not the reader
    });
    window.addEventListener("scroll", onScroll, { passive: true });
    observer.observe(content.current!);
    return () => {
      window.removeEventListener("scroll", onScroll);
      observer.disconnect();
      page.style.overflowAnchor = "";
      page.style.scrollPaddingBottom = "";
    };
  }, [content, footer]);

  return () => {
    following.current = true;
  };
}
