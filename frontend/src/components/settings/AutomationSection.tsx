import type { Lang } from "../../lib/i18n";
import type {
  AccessInviteItem,
  ChannelBridgeItem,
  ChannelBundleItem,
  GroupConfigItem,
  MePayload,
  PendingModerationItem,
  WatchSubscriptionItem,
} from "../../types";
import { AutoRulesPanel } from "./automation/AutoRulesPanel";
import { BrandCaptionPanel } from "./automation/BrandCaptionPanel";
import { BridgeGroupsPanel } from "./automation/BridgeGroupsPanel";
import { WatchersPanel } from "./automation/WatchersPanel";
import { PlatformDefaultsPanel } from "./PlatformDefaultsPanel";

interface Props {
  me: MePayload;
  lang: Lang;
  openGroup: string;
  onToggleGroup: (id: string) => void;
  watchers: WatchSubscriptionItem[];
  bridges: ChannelBridgeItem[];
  groups: GroupConfigItem[];
  bundles: ChannelBundleItem[];
  modItems: PendingModerationItem[];
  myInvites: AccessInviteItem[];
  onReloadWatchers: () => void;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AutomationSection(props: Props) {
  return (
    <div class="space-y-2.5">
      <BrandCaptionPanel
        me={props.me}
        lang={props.lang}
        openGroup={props.openGroup}
        onToggleGroup={props.onToggleGroup}
        onReloadMe={props.onReloadMe}
        onNotify={props.onNotify}
      />
      <PlatformDefaultsPanel
        me={props.me}
        lang={props.lang}
        open={props.openGroup === "platform_defaults"}
        onToggle={() => props.onToggleGroup("platform_defaults")}
        onReloadMe={props.onReloadMe}
        onNotify={props.onNotify}
      />
      <AutoRulesPanel
        lang={props.lang}
        open={props.openGroup === "auto_rules"}
        onToggle={() => props.onToggleGroup("auto_rules")}
        onReloadWatchers={props.onReloadWatchers}
        onNotify={props.onNotify}
      />
      <WatchersPanel
        lang={props.lang}
        open={props.openGroup === "watchers"}
        onToggle={() => props.onToggleGroup("watchers")}
        watchers={props.watchers}
        modItems={props.modItems}
        myInvites={props.myInvites}
        onReloadWatchers={props.onReloadWatchers}
        onReloadMe={props.onReloadMe}
        onNotify={props.onNotify}
      />
      <BridgeGroupsPanel
        lang={props.lang}
        openGroup={props.openGroup}
        onToggleGroup={props.onToggleGroup}
        bridges={props.bridges}
        groups={props.groups}
        onReloadWatchers={props.onReloadWatchers}
        onNotify={props.onNotify}
      />
    </div>
  );
}
