import { api } from "./api";
import { getInitData, hapticNotify } from "./telegram";

/**
 * Deliver an admin CSV export reliably across both Telegram Mobile WebView (via Bot DM)
 * and standard desktop/web browsers (via blob download).
 */
export async function deliverAdminCsv(
  path: string,
  filename: string,
  onNotify: (msg: string, isError?: boolean) => void,
): Promise<void> {
  try {
    if (getInitData()) {
      const sep = path.includes("?") ? "&" : "?";
      await api.get<{ ok: boolean }>(`${path}${sep}deliver=tg`);
      hapticNotify("success");
      onNotify(`📊 فایل ${filename} به چت تلگرام شما ارسال شد.`);
      return;
    }
    const blob = await api.downloadBlob(path);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    hapticNotify("success");
    onNotify(`📊 فایل ${filename} دانلود شد.`);
  } catch (err) {
    hapticNotify("error");
    onNotify((err as Error).message, true);
  }
}
