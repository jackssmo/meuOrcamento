import { useSyncExternalStore } from "react";

const desktop = window.matchMedia("(min-width: 64rem)");

function subscribe(notify: () => void) {
  desktop.addEventListener("change", notify);
  return () => desktop.removeEventListener("change", notify);
}

export function useDesktop() {
  return useSyncExternalStore(subscribe, () => desktop.matches);
}
