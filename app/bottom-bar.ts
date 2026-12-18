// 고정 영역의 실제 높이(안전 영역 포함)를 본문과 스크롤 여백에 쓴다.
export function measureBottomBar(element: HTMLElement | null) {
  if (!element) return;
  const root = document.documentElement;
  const viewport = window.visualViewport;
  let frame = 0;

  function update() {
    if (!element) return;
    const docked = getComputedStyle(element).getPropertyValue("--docked").trim() === "1";
    const target = document.activeElement;
    const editing = target instanceof HTMLElement && target.closest("main") && target.matches(
      "textarea:not([readonly]), input:not([readonly]):is(:not([type]), [type=text], [type=tel], [type=number], [type=email], [type=password], [type=url], [type=search])",
    );
    // 확대에 따른 축소분을 제외한 뒤 키보드가 차지한 높이만 비교한다.
    const keyboard = docked && !!editing && !!viewport && viewport.scale > 0
      && root.clientHeight - viewport.height * viewport.scale > 120;
    element.toggleAttribute("data-keyboard-open", keyboard);
    if (docked && !keyboard) root.style.setProperty("--bottom-space", `${element.offsetHeight}px`);
    else root.style.removeProperty("--bottom-space");

    if (keyboard && viewport && target) {
      const bottom = viewport.offsetTop + viewport.height;
      const bounds = target.getBoundingClientRect();
      root.style.setProperty("--keyboard-space", `${Math.max(0, root.clientHeight - bottom)}px`);
      if (bounds.bottom > bottom - 12) window.scrollBy(0, bounds.bottom - bottom + 12);
    } else {
      root.style.removeProperty("--keyboard-space");
    }
  }

  function scheduleUpdate() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(update);
  }

  function reveal({ target }: FocusEvent) {
    if (!(target instanceof HTMLElement) || !target.closest("main") || element?.contains(target)) return;
    if (target.matches(":is(input, textarea, select, button, a, summary):focus-visible")) {
      target.scrollIntoView({ block: "nearest" });
    }
  }

  const observer = new ResizeObserver(scheduleUpdate);
  observer.observe(element, { box: "border-box" });
  update();
  document.addEventListener("focusin", reveal);
  document.addEventListener("focusin", scheduleUpdate);
  document.addEventListener("focusout", scheduleUpdate);
  viewport?.addEventListener("resize", scheduleUpdate);
  viewport?.addEventListener("scroll", scheduleUpdate);
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    document.removeEventListener("focusin", reveal);
    document.removeEventListener("focusin", scheduleUpdate);
    document.removeEventListener("focusout", scheduleUpdate);
    viewport?.removeEventListener("resize", scheduleUpdate);
    viewport?.removeEventListener("scroll", scheduleUpdate);
    element.removeAttribute("data-keyboard-open");
    root.style.removeProperty("--bottom-space");
    root.style.removeProperty("--keyboard-space");
  };
}
