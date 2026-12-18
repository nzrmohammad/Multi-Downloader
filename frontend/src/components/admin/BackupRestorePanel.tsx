import { useState } from "preact/hooks";
import { Download, Upload } from "lucide-preact";
import { ConfirmActionModal } from "../ConfirmActionModal";
import { api } from "../../lib/api";
import { triggerBlobDownload } from "../../lib/download";
import type { BackupPreviewInfo } from "../../types";

interface Props {
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function BackupRestorePanel({ onReload, onNotify }: Props) {
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [backupPassword, setBackupPassword] = useState("");
  const [backupPreview, setBackupPreview] = useState<BackupPreviewInfo | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);

  async function runRestore(mode: "merge" | "replace") {
    if (!backupFile) return;
    setBackupBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", backupFile);
      fd.append("mode", mode);
      if (backupPassword.trim()) fd.append("password", backupPassword.trim());
      const res = await api.upload<{ total_restored: number }>("/api/admin/backup/restore", fd);
      onNotify(
        mode === "merge"
          ? `✅ بازیابی Merge انجام شد (${res.total_restored} رکورد)`
          : `⚠️ جایگزینی کامل انجام شد (${res.total_restored} رکورد)`,
      );
      setBackupPreview(null);
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBackupBusy(false);
    }
  }

  return (
    <div class="space-y-2.5">
      <button
        type="button"
        disabled={backupBusy}
        onClick={async () => {
          setBackupBusy(true);
          try {
            const q = backupPassword.trim() ? `?password=${encodeURIComponent(backupPassword.trim())}` : "";
            const blob = await api.downloadBlob(`/api/admin/backup/download${q}`);
            triggerBlobDownload(blob, "mediapulse_backup.zip");
            onNotify("✅ فایل بکاپ رمزنگاری‌شده دانلود شد.");
          } catch (err) {
            onNotify((err as Error).message, true);
          } finally {
            setBackupBusy(false);
          }
        }}
        class="btn-primary py-2.5 rounded-2xl text-xs flex items-center justify-center gap-1.5"
      >
        <Download size={14} />
        <span>دانلود بکاپ کامل (.zip)</span>
      </button>

      <div class="grid grid-cols-2 gap-2">
        <input
          type="password"
          value={backupPassword}
          onInput={(e) => setBackupPassword((e.target as HTMLInputElement).value)}
          placeholder="رمز دلخواه (اختیاری)"
          class="input-base py-2 text-xs"
        />
        <label class="input-base py-2 text-center cursor-pointer truncate text-xs flex items-center justify-center gap-1.5">
          <Upload size={13} class="text-[var(--accent)] shrink-0" />
          <span class="truncate">{backupFile ? backupFile.name : "انتخاب فایل (.zip)"}</span>
          <input
            type="file"
            accept=".zip,application/zip"
            class="hidden"
            onChange={(e) => {
              const input = e.target as HTMLInputElement;
              const f = input.files?.[0] || null;
              input.value = "";
              setBackupFile(f);
              setBackupPreview(null);
            }}
          />
        </label>
      </div>

      {backupFile && (
        <div class="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={backupBusy}
            onClick={async () => {
              setBackupBusy(true);
              try {
                const fd = new FormData();
                fd.append("file", backupFile);
                if (backupPassword.trim()) fd.append("password", backupPassword.trim());
                const info = await api.upload<{ ok: boolean } & BackupPreviewInfo>("/api/admin/backup/preview", fd);
                setBackupPreview(info);
                onNotify(`🔍 پیش‌نمایش سالم: ${info.total_records} رکورد`);
              } catch (err) {
                onNotify((err as Error).message, true);
              } finally {
                setBackupBusy(false);
              }
            }}
            class="btn-secondary py-2 rounded-2xl text-[11px]"
          >
            پیش‌نمایش
          </button>
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => runRestore("merge")}
            class="badge-success py-2 rounded-2xl text-[11px] font-bold"
          >
            بازیابی Merge
          </button>
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => setConfirmReplaceOpen(true)}
            class="badge-danger py-2 rounded-2xl text-[11px] font-bold"
          >
            جایگزینی کامل
          </button>
        </div>
      )}

      {backupPreview && (
        <div class="inset-box p-3 rounded-2xl text-[11px] space-y-1">
          <div>
            تاریخ: <b>{backupPreview.exported_at}</b> · مجموع: <b class="tabular-nums">{backupPreview.total_records}</b> · SHA-256:{" "}
            {backupPreview.checksum_verified ? "✅" : "⚠️"}
          </div>
          <div class="text-[var(--text-secondary)] truncate">
            کاربران: {backupPreview.counts.users || 0} · پلن‌ها: {backupPreview.counts.plans || 0} · سفارش‌ها:{" "}
            {backupPreview.counts.orders || 0}
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={confirmReplaceOpen}
        title="هشدار جایگزینی کامل بکاپ"
        message="جایگزینی کامل (Replace) داده‌های فعلی را با محتوای فایل بکاپ جایگزین می‌کند. آیا از انجام این عملیات مطمئن هستید؟"
        confirmLabel="تایید جایگزینی کامل"
        busy={backupBusy}
        onCancel={() => setConfirmReplaceOpen(false)}
        onConfirm={async () => {
          setConfirmReplaceOpen(false);
          await runRestore("replace");
        }}
      />
    </div>
  );
}
