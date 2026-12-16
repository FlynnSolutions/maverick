// The shell every modal of Maverick's own shares: a backdrop over the page, the page behind it
// inert, Escape and the backdrop to leave, and the focus back where it was.
import { leave } from "./toast.js";

/** Show `box` as a modal and focus `focus`. `dismiss` is what Escape and the backdrop do; the returned function closes it. */
export const openModal = (box, { focus, dismiss }) => {
  const before = document.activeElement;
  // A drawer under the modal has already made the page inert; closing gives back only what this took.
  const page = [...document.body.children].filter((n) => !n.inert);
  const onKey = (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    dismiss();
  };
  const backdrop = document.createElement("div");
  backdrop.className = "ask-backdrop";
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) dismiss(); });
  backdrop.append(box);
  for (const n of page) n.inert = true;
  document.body.append(backdrop);
  document.body.classList.add("ask-open");
  window.addEventListener("keydown", onKey, true);
  focus.focus();
  return () => {
    window.removeEventListener("keydown", onKey, true);
    for (const n of page) n.inert = false;
    document.body.classList.remove("ask-open");
    leave(backdrop);
    before?.focus?.();
  };
};
