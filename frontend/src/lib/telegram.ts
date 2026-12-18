interface TgWebApp {
  initData?: string;
  initDataUnsafe?: {
    start_param?: string;
    user?: { photo_url?: string };
  };
  colorScheme?: "dark" | "light";
  viewportStableHeight?: number;
  ready?: () => void;
  expand?: () => void;
  onEvent?: (eventType: string, eventHandler: () => void) => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  enableClosingConfirmation?: () => void;
  disableClosingConfirmation?: () => void;
  BackButton?: {
    show: () => void;
    hide: () => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
  openTelegramLink?: (url: string) => void;
  openInvoice?: (url: string, cb?: (status: string) => void) => void;
  readTextFromClipboard?: (callback: (text: string) => void) => void;
  HapticFeedback?: {
    impactOccurred: (style: "light" | "medium" | "heavy") => void;
    notificationOccurred: (type: "error" | "success" | "warning") => void;
  };
}

function getWebApp(): TgWebApp | undefined {
  return (window as unknown as { Telegram?: { WebApp?: TgWebApp } }).Telegram?.WebApp;
}

export function initTelegramApp(): void {
  const wa = getWebApp();
  wa?.ready?.();
  wa?.expand?.();

  const applyViewport = () => {
    const h = wa?.viewportStableHeight;
    if (typeof h === "number" && h > 0) {
      document.documentElement.style.setProperty("--tg-viewport-stable-height", `${Math.round(h)}px`);
    }
  };
  applyViewport();
  wa?.onEvent?.("viewportChanged", applyViewport);
}

import { SKIN_SURFACE_HEX, type SkinId } from "./themePresets";

export function syncTelegramChrome(theme: "dark" | "light", skin: SkinId = "default", overrideHex?: string): void {
  const wa = getWebApp();
  if (!wa) return;
  const bg = overrideHex || SKIN_SURFACE_HEX[theme][skin] || SKIN_SURFACE_HEX[theme].default;
  try {
    wa.setHeaderColor?.(bg);
    wa.setBackgroundColor?.(bg);
  } catch {
    // older Telegram client versions may reject custom hex
  }
}

const backHandlers: (() => void)[] = [];
let backListenerBound = false;

function handleBackButtonClick() {
  const top = backHandlers[backHandlers.length - 1];
  top?.();
}

export function bindTelegramBackButton(onBack: (() => void) | null): () => void {
  const bb = getWebApp()?.BackButton;
  if (!onBack) {
    if (backHandlers.length === 0) bb?.hide();
    return () => {};
  }
  backHandlers.push(onBack);
  if (bb) {
    if (!backListenerBound) {
      bb.onClick(handleBackButtonClick);
      backListenerBound = true;
    }
    bb.show();
  }
  return () => {
    const idx = backHandlers.lastIndexOf(onBack);
    if (idx !== -1) backHandlers.splice(idx, 1);
    if (bb && backHandlers.length === 0) {
      try {
        bb.hide();
      } catch {
        // ignore cleanup on unload
      }
    }
  };
}

let scrollLockCount = 0;
let prevBodyOverflow = "";

export function acquireBodyScrollLock(): () => void {
  if (typeof document === "undefined") return () => {};
  if (scrollLockCount === 0) {
    prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  scrollLockCount += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    scrollLockCount = Math.max(0, scrollLockCount - 1);
    if (scrollLockCount === 0) {
      document.body.style.overflow = prevBodyOverflow;
    }
  };
}

export function setTelegramClosingConfirm(enabled: boolean): void {
  const wa = getWebApp();
  try {
    if (enabled) wa?.enableClosingConfirmation?.();
    else wa?.disableClosingConfirmation?.();
  } catch {
    // ignore unsupported clients
  }
}

const WEB_TOKEN_KEY = "mp_web_session_token";

export function getWebSessionToken(): string {
  try {
    return localStorage.getItem(WEB_TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setWebSessionToken(token: string): void {
  try {
    if (token) localStorage.setItem(WEB_TOKEN_KEY, token);
    else localStorage.removeItem(WEB_TOKEN_KEY);
  } catch {
    // ignore storage limits
  }
}

export function getInitData(): string {
  return getWebApp()?.initData || "";
}

export function getStartParam(): string {
  return getWebApp()?.initDataUnsafe?.start_param || new URLSearchParams(window.location.search).get("url") || "";
}

export function getTelegramTheme(): "dark" | "light" {
  return getWebApp()?.colorScheme === "light" ? "light" : "dark";
}

export function getTelegramUserPhoto(): string {
  return getWebApp()?.initDataUnsafe?.user?.photo_url || "";
}

export function hapticImpact(style: "light" | "medium" | "heavy" = "light"): void {
  try {
    getWebApp()?.HapticFeedback?.impactOccurred(style);
  } catch {
    // ignore outside Telegram
  }
}

export function hapticNotify(type: "success" | "error" | "warning" = "success"): void {
  try {
    getWebApp()?.HapticFeedback?.notificationOccurred(type);
  } catch {
    // ignore outside Telegram
  }
}

export function openTelegramUrl(targetUrl: string): void {
  const wa = getWebApp();
  if (wa?.openTelegramLink) {
    wa.openTelegramLink(targetUrl);
  } else {
    window.open(targetUrl, "_blank");
  }
}

export function openVerifyPhoneInBot(botUsername?: string): void {
  const target = botUsername
    ? `https://t.me/${botUsername}?start=verify_phone`
    : "https://t.me/";
  openTelegramUrl(target);
}

export function openTelegramInvoice(url: string, onStatus?: (status: string) => void): void {
  const wa = getWebApp();
  if (wa?.openInvoice) {
    wa.openInvoice(url, onStatus);
  } else {
    window.open(url, "_blank");
  }
}

export async function readTelegramClipboardText(): Promise<string> {
  const wa = getWebApp();
  const tasks: Promise<string>[] = [];

  if (typeof wa?.readTextFromClipboard === "function") {
    tasks.push(
      new Promise<string>((resolve) => {
        let settled = false;
        const done = (val: string) => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            resolve(val.trim());
          }
        };
        const timer = window.setTimeout(() => done(""), 1200);
        try {
          wa.readTextFromClipboard?.((txt: string) => done(typeof txt === "string" ? txt : ""));
        } catch {
          done("");
        }
      }),
    );
  }

  try {
    if (navigator.clipboard?.readText) {
      tasks.push(
        Promise.race([
          navigator.clipboard
            .readText()
            .then((t) => (t || "").trim())
            .catch(() => ""),
          new Promise<string>((resolve) => window.setTimeout(() => resolve(""), 1200)),
        ]),
      );
    }
  } catch {
    // ignore synchronous denial inside restricted WebViews
  }

  if (tasks.length === 0) return "";
  // Return the first non-empty clipboard value immediately without letting a hanging API block the other
  return new Promise<string>((resolve) => {
    let remaining = tasks.length;
    let resolved = false;
    for (const p of tasks) {
      p.then((val) => {
        remaining -= 1;
        if (resolved) return;
        if (val) {
          resolved = true;
          resolve(val);
        } else if (remaining === 0) {
          resolved = true;
          resolve("");
        }
      });
    }
  });
}
