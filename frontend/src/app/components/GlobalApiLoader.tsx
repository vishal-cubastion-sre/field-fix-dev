import { useSyncExternalStore } from "react";
import { Loader2 } from "lucide-react";
import { isApiLoading, subscribeApiLoading } from "../../lib/apiLoading";

export function GlobalApiLoader() {
  const loading = useSyncExternalStore(subscribeApiLoading, isApiLoading, isApiLoading);

  if (!loading) return null;

  return (
    <div className="fixed inset-0 z-[9999] bg-black/20 backdrop-blur-[1px] flex items-center justify-center">
      <div className="rounded-xl bg-white/95 shadow-xl px-5 py-4 border border-slate-200 flex items-center gap-3">
        <Loader2 className="h-5 w-5 animate-spin text-[#D80C0C]" />
        <span className="text-sm font-medium text-slate-700">Please wait...</span>
      </div>
    </div>
  );
}


