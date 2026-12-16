"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { purchaseModule } from "@/app/(client)/settings/store/actions";
import { ModuleStoreView } from "@/components/client/ModuleStoreView";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { LOADING_TOAST_DELAY_MS } from "@/components/shared/useOptimisticSave";
import { useToast } from "@/components/shared/useToast";
import { MODULE_STORE_PAGE, type ModuleStoreItem } from "@/lib/module-store";
import { PAYMENT_COPY } from "@/lib/payments/words";

export function ModuleStore({ items }: { items: ModuleStoreItem[] }) {
  const router = useRouter();
  const toast = useToast();
  const [confirm, setConfirm] = useState<ModuleStoreItem | null>(null);
  const [pendingCode, setPendingCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const locked = useRef(false);
  const timers = useRef(new Set<number>());
  const loadingIds = useRef(new Set<string>());

  useEffect(() => {
    const activeTimers = timers.current;
    const activeIds = loadingIds.current;
    return () => {
      for (const timer of activeTimers) window.clearTimeout(timer);
      for (const id of activeIds) toast.dismiss(id);
      activeTimers.clear();
      activeIds.clear();
    };
  }, [toast]);

  useEffect(() => {
    function refreshOnReturn() {
      if (document.visibilityState === "visible") router.refresh();
    }
    window.addEventListener("focus", refreshOnReturn);
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => {
      window.removeEventListener("focus", refreshOnReturn);
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, [router]);

  async function buy(item: ModuleStoreItem) {
    if (locked.current) return;
    locked.current = true;
    setError(null);
    setPendingCode(item.code);

    // Open the tab while the press is still a user gesture, so the store keeps
    // its place while the customer finishes payment in the provider tab.
    const payTab = window.open("", "_blank");
    if (!payTab) {
      setPendingCode(null);
      locked.current = false;
      setError(PAYMENT_COPY.popupBlocked);
      toast.error(MODULE_STORE_PAGE.notSaved, PAYMENT_COPY.popupBlocked);
      return;
    }

    let loadingId: string | undefined;
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      loadingId = toast.show({
        type: "loading",
        title: MODULE_STORE_PAGE.loading,
        duration: null,
      });
      if (loadingId) loadingIds.current.add(loadingId);
    }, LOADING_TOAST_DELAY_MS);
    timers.current.add(timer);

    try {
      const result = await purchaseModule(item.code, "once");
      if (result.error || !result.checkoutUrl) {
        payTab.close();
        const message = result.error ?? MODULE_STORE_PAGE.unknownError;
        setError(message);
        toast.error(MODULE_STORE_PAGE.notSaved, message);
        return;
      }
      payTab.location.href = result.checkoutUrl;
      toast.success(MODULE_STORE_PAGE.started, MODULE_STORE_PAGE.startedDetail);
      router.refresh();
    } catch {
      payTab.close();
      setError(MODULE_STORE_PAGE.unknownError);
      toast.error(MODULE_STORE_PAGE.notSaved, MODULE_STORE_PAGE.unknownError);
    } finally {
      window.clearTimeout(timer);
      timers.current.delete(timer);
      if (loadingId) {
        loadingIds.current.delete(loadingId);
        toast.dismiss(loadingId);
      }
      locked.current = false;
      setPendingCode(null);
    }
  }

  return (
    <>
      <ModuleStoreView
        items={items}
        error={error}
        pendingCode={pendingCode}
        onBuy={(item) => {
          setError(null);
          setConfirm(item);
        }}
      />
      <ConfirmDialog
        open={confirm !== null}
        title={confirm ? MODULE_STORE_PAGE.confirmTitle(confirm.name) : ""}
        description={
          confirm ? MODULE_STORE_PAGE.confirmBody(confirm.name, confirm.priceUsd ?? "") : ""
        }
        confirmLabel={MODULE_STORE_PAGE.confirmAction}
        destructive={false}
        onConfirm={async () => {
          if (confirm) await buy(confirm);
        }}
        onClose={() => {
          if (pendingCode === null) setConfirm(null);
        }}
      />
    </>
  );
}
