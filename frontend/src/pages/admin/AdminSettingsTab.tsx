import { useEffect, useRef, useState } from "preact/hooks";
import { BookOpen, Check, Coins, Gift, Save, Settings } from "lucide-preact";
import { SearchPillInput } from "../../components/SearchPillInput";
import { api } from "../../lib/api";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type {
  AccessInviteItem,
  AdminAuditLogItem,
  AdminStoreSettings,
  HappyHourConfig,
  ProviderItem,
  SponsorItem,
  SystemAccessPolicy,
  WaitlistEntry,
} from "../../types";
import { SettingsAppsSection, type AppsBoxId } from "./settings/SettingsAppsSection";
import { SettingsFinanceSection, type FinanceBoxId } from "./settings/SettingsFinanceSection";
import { SettingsGeneralSection, type GeneralBoxId } from "./settings/SettingsGeneralSection";
import { SettingsSalesSection, type SalesBoxId } from "./settings/SettingsSalesSection";

type SettingsSubtab = "general" | "finance" | "sales" | "apps";

const SUBTABS: { id: SettingsSubtab; label: string; icon: typeof Settings }[] = [
  { id: "general", label: "عمومی", icon: Settings },
  { id: "finance", label: "مالی", icon: Coins },
  { id: "sales", label: "فروش", icon: Gift },
  { id: "apps", label: "اپ و آموزش", icon: BookOpen },
];

interface Props {
  providers: ProviderItem[];
  sponsors: SponsorItem[];
  auditLogs: AdminAuditLogItem[];
  accessPolicy: SystemAccessPolicy;
  setAccessPolicy: (p: SystemAccessPolicy) => void;
  waitlist: WaitlistEntry[];
  adminInvites: AccessInviteItem[];
  happyHour: HappyHourConfig;
  setHappyHour: (h: HappyHourConfig) => void;
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AdminSettingsTab({
  providers,
  sponsors,
  auditLogs,
  accessPolicy,
  setAccessPolicy,
  waitlist,
  adminInvites,
  happyHour,
  setHappyHour,
  onReload,
  onNotify,
}: Props) {
  const [subtab, setSubtab] = useState<SettingsSubtab>("general");
  const [query, setQuery] = useState("");
  const [storeSettings, setStoreSettings] = useState<AdminStoreSettings | null>(null);
  const [draftPolicy, setDraftPolicy] = useState<SystemAccessPolicy>(accessPolicy);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

  const [openGeneralBox, setOpenGeneralBox] = useState<GeneralBoxId | null>(null);
  const [openFinanceBox, setOpenFinanceBox] = useState<FinanceBoxId | null>(null);
  const [openSalesBox, setOpenSalesBox] = useState<SalesBoxId | null>(null);
  const [openAppsBox, setOpenAppsBox] = useState<AppsBoxId | null>(null);

  useEffect(() => {
    if (!dirtyRef.current) {
      setDraftPolicy(accessPolicy);
    }
  }, [accessPolicy]);

  async function loadSettings() {
    setLoading(true);
    try {
      const res = await api.get<{ ok: boolean; settings: AdminStoreSettings }>("/api/admin/settings");
      setStoreSettings(res.settings);
      setDirty(false);
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSettings();
  }, []);

  function patchSettings(patch: Partial<AdminStoreSettings>) {
    setStoreSettings((prev) => (prev ? { ...prev, ...patch } : prev));
    setDirty(true);
  }

  function syncSettingsField(patch: Partial<AdminStoreSettings>) {
    setStoreSettings((prev) => (prev ? { ...prev, ...patch } : prev));
  }

  function patchHappyHour(next: HappyHourConfig) {
    setHappyHour(next);
    setDirty(true);
  }

  function patchPolicy(patch: Partial<SystemAccessPolicy>) {
    setDraftPolicy((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  }

  async function saveAll() {
    if (!storeSettings) return;
    setSaving(true);
    hapticImpact("medium");
    try {
      const [settingsRes, policyRes] = await Promise.all([
        api.post<{ ok: boolean; settings: AdminStoreSettings; warnings?: string[] }>(
          "/api/admin/settings",
          storeSettings,
        ),
        api.post<{ ok: boolean; policy: SystemAccessPolicy }>("/api/admin/access-policy", draftPolicy),
        api.post("/api/admin/happy-hour", happyHour),
      ]);
      setStoreSettings(settingsRes.settings);
      setAccessPolicy(policyRes.policy);
      setDirty(false);
      dirtyRef.current = false;
      hapticNotify("success");
      if (settingsRes.warnings && settingsRes.warnings.length > 0) {
        onNotify(`⚠️ ذخیره شد (${settingsRes.warnings[0]})`);
      } else {
        onNotify("✅ تنظیمات سامانه با موفقیت ذخیره شد.");
      }
      await onReload();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setSaving(false);
    }
  }

  const q = query.trim().toLowerCase();
  const matchesSearch = (keywords: string) => {
    if (!q) return true;
    return keywords.toLowerCase().includes(q);
  };

  if (loading && !storeSettings) {
    return (
      <div class="glass-card rounded-3xl p-8 text-center text-xs text-[var(--text-secondary)]">
        در حال بارگذاری تنظیمات سامانه...
      </div>
    );
  }

  if (!storeSettings) return null;

  return (
    <div class={`space-y-3 ${dirty ? "pb-20" : "pb-4"}`}>
      {/* Header + Dirty Indicator */}
      <div class="flex items-center justify-between gap-2 px-1">
        <div class="flex items-center gap-2">
          <Settings size={14} class="text-[var(--accent)]" />
          <h2 class="font-extrabold text-[13px]">تنظیمات سامانه</h2>
        </div>
        {dirty && (
          <span class="px-2.5 py-1 rounded-full badge-warning text-[10.5px] font-bold inline-flex items-center gap-1.5">
            <span class="w-1.5 h-1.5 rounded-full bg-status-warning animate-pulse" />
            <span>تغییرات ذخیره‌نشده</span>
          </span>
        )}
      </div>

      {/* Category Subtabs */}
      <div class="ios-segment-track flex items-center gap-1 overflow-x-auto no-scrollbar">
        {SUBTABS.map((tab) => {
          const Icon = tab.icon;
          const active = subtab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                hapticImpact("light");
                setSubtab(tab.id);
              }}
              class={`ios-segment-btn flex items-center justify-center gap-1 whitespace-nowrap px-2 ${
                active ? "ios-segment-active" : ""
              }`}
            >
              <Icon size={13} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <SearchPillInput
        value={query}
        onInput={setQuery}
        placeholder="جستجو در تنظیمات (مثلاً: بلوبانک، رفرال، حراج، پروکسی...)"
        surface="glass"
      />

      {/* When searching, show matching boxes from both tabs; otherwise show active subtab */}
      {(subtab === "general" || q !== "") && (
        <SettingsGeneralSection
          settings={storeSettings}
          onPatch={patchSettings}
          onSyncField={syncSettingsField}
          accessPolicy={draftPolicy}
          onPatchAccessPolicy={patchPolicy}
          waitlist={waitlist}
          adminInvites={adminInvites}
          providers={providers}
          sponsors={sponsors}
          auditLogs={auditLogs}
          openBox={openGeneralBox}
          onToggleBox={(id) => setOpenGeneralBox((prev) => (prev === id ? null : id))}
          matchesSearch={matchesSearch}
          onReload={onReload}
          onNotify={onNotify}
        />
      )}

      {(subtab === "finance" || q !== "") && (
        <SettingsFinanceSection
          settings={storeSettings}
          onPatch={patchSettings}
          openBox={openFinanceBox}
          onToggleBox={(id) => setOpenFinanceBox((prev) => (prev === id ? null : id))}
          matchesSearch={matchesSearch}
          onNotify={onNotify}
        />
      )}

      {(subtab === "sales" || q !== "") && (
        <SettingsSalesSection
          settings={storeSettings}
          onPatch={patchSettings}
          happyHour={happyHour}
          setHappyHour={patchHappyHour}
          onReload={onReload}
          onNotify={onNotify}
          openBox={openSalesBox}
          onToggleBox={(id) => setOpenSalesBox((prev) => (prev === id ? null : id))}
          matchesSearch={matchesSearch}
        />
      )}

      {(subtab === "apps" || q !== "") && (
        <SettingsAppsSection
          settings={storeSettings}
          onPatch={patchSettings}
          openBox={openAppsBox}
          onToggleBox={(id) => setOpenAppsBox((prev) => (prev === id ? null : id))}
          matchesSearch={matchesSearch}
          onNotify={onNotify}
        />
      )}

      {/* Primary Save Button */}
      <button
        type="button"
        disabled={saving}
        onClick={saveAll}
        class="btn-primary rounded-2xl py-3 flex items-center justify-center gap-2 text-xs shadow-sm"
      >
        <Check size={15} />
        <span>{saving ? "در حال ذخیره..." : "ذخیره تنظیمات"}</span>
      </button>

      {/* Floating Sticky Save Bar when dirty */}
      {dirty && (
        <div class="fixed bottom-20 inset-x-3 z-30 max-w-lg mx-auto">
          <div class="glass-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 border border-status-warning/40">
            <span class="text-[11px] font-bold text-status-warning truncate">
              تغییرات ذخیره‌نشده دارید
            </span>
            <button
              type="button"
              disabled={saving}
              onClick={saveAll}
              class="px-3.5 py-1.5 rounded-xl bg-[var(--accent-solid)] text-[var(--text-on-accent)] text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
            >
              <Save size={13} />
              <span>ذخیره فوری</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
