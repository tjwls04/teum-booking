// 고정 영역의 실제 높이(안전 영역 포함)를 본문과 키보드 스크롤 여백에 함께 쓴다.
export function measureBottomBar(element: HTMLElement | null) {
  if (!element) return;
  const root = document.documentElement;
  const observer = new ResizeObserver(() => {
    const docked = getComputedStyle(element).getPropertyValue("--docked").trim() === "1";
    if (docked) root.style.setProperty("--bottom-space", `${element.offsetHeight}px`);
    else root.style.removeProperty("--bottom-space");
  });
  observer.observe(element, { box: "border-box" });

  // 사이드바가 있는 화면에서도 브라우저는 일부만 보이는 입력창을 그대로 둘 수 있다.
  function reveal({ target }: FocusEvent) {
    if (!(target instanceof HTMLElement) || !target.closest("main") || element?.contains(target)) return;
    if (target.matches(":is(input, textarea, select, button, a, summary):focus-visible")) {
      target.scrollIntoView({ block: "nearest" });
    }
  }
  document.addEventListener("focusin", reveal);
  return () => {
    observer.disconnect();
    document.removeEventListener("focusin", reveal);
    root.style.removeProperty("--bottom-space");
  };
}
