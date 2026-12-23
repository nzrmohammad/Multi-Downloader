import { useState } from "preact/hooks";
import { loginWithWebCode } from "../components/AppChrome";

interface UseWebCodeLoginOptions {
  onSuccess: () => Promise<void> | void;
  onError: (message: string) => void;
}

export function useWebCodeLogin({ onSuccess, onError }: UseWebCodeLoginOptions) {
  const [webCodeInput, setWebCodeInput] = useState("");
  const [webSigningIn, setWebSigningIn] = useState(false);

  async function submitWebCode() {
    if (!webCodeInput.trim()) return;
    setWebSigningIn(true);
    try {
      await loginWithWebCode(webCodeInput);
      await onSuccess();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setWebSigningIn(false);
    }
  }

  return { webCodeInput, setWebCodeInput, webSigningIn, submitWebCode };
}
