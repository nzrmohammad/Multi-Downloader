interface TgWebApp {
  initData?: string;
  initDataUnsafe?: {
    start_param?: string;
    user?: { photo_url?: string };
  };
  colorScheme?: "dark" | "light";
  ready?: () => void;
  expand?: () => void;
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

export function bindTelegramBackButton(onBack: (() => void) | null): () => void {
  const bb = getWebApp()?.BackButton;
  if (!bb || !onBack) {
    bb?.hide();
    return () => {};
  }
  bb.show();
  bb.onClick(onBack);
  return () => {
    try {
      bb.offClick(onBack);
      bb.hide();
    } catch {
      // ignore cleanup on unload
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
