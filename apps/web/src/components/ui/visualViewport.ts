export function fitVisualViewport(element: HTMLElement) {
  const viewport = window.visualViewport;
  if (!viewport) return;

  const update = () => {
    element.style.setProperty("--visual-height", `${viewport.height}px`);
    element.style.setProperty("--visual-width", `${viewport.width}px`);
    element.style.setProperty("--visual-top", `${viewport.offsetTop}px`);
    element.style.setProperty("--visual-left", `${viewport.offsetLeft}px`);
  };

  update();
  viewport.addEventListener("resize", update);
  viewport.addEventListener("scroll", update);
  return () => {
    viewport.removeEventListener("resize", update);
    viewport.removeEventListener("scroll", update);
  };
}
