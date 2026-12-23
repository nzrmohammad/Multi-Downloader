export interface UserModalCommonProps {
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}
