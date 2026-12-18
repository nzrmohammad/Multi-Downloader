import { useState } from "preact/hooks";
import { Send, Trash2, Users } from "lucide-preact";
import { AccordionGroup } from "../../AccordionGroup";
import { api } from "../../../lib/api";
import { createT, type Lang } from "../../../lib/i18n";
import type { ChannelBridgeItem, GroupConfigItem } from "../../../types";
import { IosToggleRow } from "../SettingControls";

interface Props {
  lang: Lang;
  openGroup: string;
  onToggleGroup: (id: string) => void;
  bridges: ChannelBridgeItem[];
  groups: GroupConfigItem[];
  onReloadWatchers: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function BridgeGroupsPanel({
  lang,
  openGroup,
  onToggleGroup,
  bridges,
  groups,
  onReloadWatchers,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [saving, setSaving] = useState(false);

  const [brSrc, setBrSrc] = useState("");
  const [brDst, setBrDst] = useState("");
  const [brTpl, setBrTpl] = useState("");

  const [grpChatId, setGrpChatId] = useState("");
  const [grpAllowed, setGrpAllowed] = useState("");
  const [grpMaxMb, setGrpMaxMb] = useState("100");
  const [grpVipOnly, setGrpVipOnly] = useState(false);

  return (
    <>
      <AccordionGroup
        title={t("bridge_title")}
        badge={`${bridges.length}`}
        color="blue"
        icon={Send}
        open={openGroup === "bridge"}
        onToggle={() => onToggleGroup("bridge")}
      >
        <div class="inset-box p-3 rounded-2xl space-y-2">
          <div class="text-[11px] font-bold text-[var(--accent)]">{t("automation_add_form")}</div>
          <div class="grid grid-cols-2 gap-2">
            <input
              type="text"
              dir="ltr"
              value={brSrc}
              onInput={(e) => setBrSrc((e.target as HTMLInputElement).value)}
              placeholder="@source_channel"
              class="input-base rounded-2xl"
            />
            <input
              type="text"
              dir="ltr"
              value={brDst}
              onInput={(e) => setBrDst((e.target as HTMLInputElement).value)}
              placeholder="@target_channel"
              class="input-base rounded-2xl"
            />
          </div>
          <input
            type="text"
            value={brTpl}
            onInput={(e) => setBrTpl((e.target as HTMLInputElement).value)}
            placeholder="{title}\n📢 @target_channel"
            class="input-base rounded-2xl"
          />
          <button
            type="button"
            disabled={saving || !brSrc.trim() || !brDst.trim()}
            onClick={async () => {
              setSaving(true);
              try {
                await api.post("/api/user/bridges", {
                  source_chat_id: brSrc.trim(),
                  target_chat_id: brDst.trim(),
                  caption_template: brTpl.trim(),
                  strip_links: true,
                });
                setBrSrc("");
                setBrDst("");
                setBrTpl("");
                onNotify(lang === "en" ? "✅ Channel bridge created!" : "✅ پل اتصال کانال ساخته شد!");
                onReloadWatchers();
              } catch (err) {
                onNotify((err as Error).message, true);
              } finally {
                setSaving(false);
              }
            }}
            class="btn-primary rounded-full"
          >
            {lang === "en" ? "+ Connect Source to Target" : "+ اتصال کانال مبدا به مقصد"}
          </button>
        </div>

        {bridges.map((b) => (
          <div key={b.id} class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between gap-2 text-xs">
            <div class="min-w-0 flex-1">
              <div class="font-bold truncate" dir="ltr">
                {b.source_chat_id} → {b.target_chat_id}
              </div>
              <div class="text-[10px] text-[var(--text-secondary)]">
                {b.forwarded_count} {lang === "en" ? "forwarded" : "فوروارد"} · {b.is_active ? (lang === "en" ? "Active" : "فعال") : (lang === "en" ? "Paused" : "متوقف")}
              </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  if (saving) return;
                  setSaving(true);
                  try {
                    await api.post(`/api/user/bridges/${b.id}/toggle`);
                    onReloadWatchers();
                  } catch (err) {
                    onNotify((err as Error).message, true);
                  } finally {
                    setSaving(false);
                  }
                }}
                class={`px-2.5 py-1 rounded-full text-[10px] font-bold ${b.is_active ? "badge-success" : "badge-muted"}`}
              >
                {b.is_active ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                disabled={saving}
                aria-label={lang === "en" ? "Delete bridge" : "حذف پل"}
                onClick={async () => {
                  if (saving) return;
                  setSaving(true);
                  try {
                    await api.del(`/api/user/bridges/${b.id}`);
                    onReloadWatchers();
                  } catch (err) {
                    onNotify((err as Error).message, true);
                  } finally {
                    setSaving(false);
                  }
                }}
                class="w-8 h-8 rounded-full badge-danger flex items-center justify-center"
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>
        ))}
      </AccordionGroup>

      <AccordionGroup
        title={t("group_policy_title")}
        badge={`${groups.length}`}
        color="violet"
        icon={Users}
        open={openGroup === "groups"}
        onToggle={() => onToggleGroup("groups")}
      >
        <div class="inset-box p-3 rounded-2xl space-y-2">
          <div class="text-[11px] font-bold text-[var(--accent)]">{t("automation_add_form")}</div>
          <div class="grid grid-cols-2 gap-2">
            <input
              type="text"
              dir="ltr"
              value={grpChatId}
              onInput={(e) => setGrpChatId((e.target as HTMLInputElement).value)}
              placeholder="-100123456789"
              class="input-base rounded-2xl"
            />
            <input
              type="number"
              value={grpMaxMb}
              onInput={(e) => setGrpMaxMb((e.target as HTMLInputElement).value)}
              placeholder="Max MB"
              class="input-base rounded-2xl"
            />
          </div>
          <input
            type="text"
            dir="ltr"
            value={grpAllowed}
            onInput={(e) => setGrpAllowed((e.target as HTMLInputElement).value)}
            placeholder={lang === "en" ? "instagram,youtube (empty = all)" : "instagram,youtube (خالی = همه)"}
            class="input-base rounded-2xl"
          />
          <IosToggleRow
            title={lang === "en" ? "VIP members only in this group" : "فقط اعضای VIP اجازه دانلود در گروه داشته باشند"}
            checked={grpVipOnly}
            onToggle={() => setGrpVipOnly((v) => !v)}
          />
          <button
            type="button"
            disabled={saving || !grpChatId.trim()}
            onClick={async () => {
              const cleanChat = grpChatId.trim();
              if (!/^-?\d{5,20}$/.test(cleanChat)) {
                onNotify(lang === "en" ? "Enter a valid numeric Telegram group/channel ID." : "شناسه عددی گروه تلگرام معتبر نیست.", true);
                return;
              }
              setSaving(true);
              try {
                await api.post("/api/user/groups", {
                  chat_id: cleanChat,
                  allowed_platforms: grpAllowed
                    .split(",")
                    .map((x) => x.trim())
                    .filter(Boolean),
                  max_file_mb: Number(grpMaxMb || 100),
                  vip_only: grpVipOnly,
                });
                setGrpChatId("");
                setGrpAllowed("");
                onNotify(lang === "en" ? "✅ Group rules saved!" : "✅ قوانین گروه ذخیره شد!");
                onReloadWatchers();
              } catch (err) {
                onNotify((err as Error).message, true);
              } finally {
                setSaving(false);
              }
            }}
            class="btn-teal-action w-full py-2.5 rounded-full font-bold text-xs"
          >
            {t("save_btn")}
          </button>
        </div>

        {groups.map((g) => (
          <div key={g.chat_id} class="inset-box px-3 py-2 rounded-2xl text-xs flex items-center justify-between">
            <span class="font-bold" dir="ltr">
              {g.chat_id}
            </span>
            <span class="text-[10px] text-[var(--text-secondary)]">
              {g.vip_only ? "VIP Only · " : ""}
              {g.max_file_mb}MB · {g.allowed_platforms.length ? g.allowed_platforms.join(",") : "All"}
            </span>
          </div>
        ))}
      </AccordionGroup>
    </>
  );
}
