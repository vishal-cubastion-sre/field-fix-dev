import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { io } from "socket.io-client";
import { Bell, AlertTriangle, X } from "lucide-react";
import { Button } from "./ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "./ui/popover";
import { ScrollArea } from "./ui/scroll-area";
import { Badge } from "./ui/badge";
import { api, API_URL, Notification, UserCampaignNotification } from "../../lib/api";
import { campaignNotificationDetailPath } from "../../modules/notifications/utils/campaignNotificationRoutes";
import { cn } from "./ui/utils";

function getSocketBaseUrl(): string {
  if (API_URL) {
    try {
      return new URL(API_URL).origin;
    } catch {
      return window.location.origin;
    }
  }
  return window.location.origin;
}

/** Merge up to this many items so tab filters stay meaningful (see plan). */
const BELL_MERGE_CAP = 100;
/** Max rows shown per tab after filtering. */
const BELL_DISPLAY_LIMIT = 30;

type NotificationCenterProps = { gdCountry?: string | null; roRegionId?: string | null };

type BellItem =
  | { kind: "campaign"; data: UserCampaignNotification }
  | { kind: "legacy"; data: Notification };

/**
 * Maps bell list items to UI tabs / chip colors. Tune strings here if product enums change.
 *
 * | Tab              | Campaign rule                                              | Legacy        |
 * |------------------|------------------------------------------------------------|---------------|
 * | Reminder         | notification_type === "Reminder" (case-insensitive)        | → Others      |
 * | Important        | "Recall Campaign" OR priority === "high" (and not Reminder)| → Others      |
 * | Pre-Announcement | "Broadcast" OR "Service Advisory"                         | → Others      |
 * | Others           | Everything else                                              | All legacy    |
 */
type BellCategory = "reminder" | "important" | "preannouncement" | "other";

type BellTabId = "all" | BellCategory;

function notificationQueryFilters(
  roRegionId: string | null | undefined,
  gdCountry: string | null | undefined
): { roRegionId?: string; gdCountry?: string } | undefined {
  const hasRo = roRegionId != null && roRegionId !== '';
  const hasGd = gdCountry != null && gdCountry !== '';
  if (!hasRo && !hasGd) return undefined;
  return {
    ...(hasRo ? { roRegionId: roRegionId! } : {}),
    ...(hasGd ? { gdCountry: gdCountry! } : {}),
  };
}

function campaignSortTime(n: UserCampaignNotification): number {
  return new Date(n.received_date).getTime();
}

function legacySortTime(n: Notification): number {
  return new Date(n.created_at).getTime();
}

function mergeBellItems(
  campaign: UserCampaignNotification[],
  legacy: Notification[]
): BellItem[] {
  const items: BellItem[] = [
    ...campaign.map((data) => ({ kind: "campaign" as const, data })),
    ...legacy.map((data) => ({ kind: "legacy" as const, data })),
  ];
  items.sort((a, b) => {
    const ta = a.kind === "campaign" ? campaignSortTime(a.data) : legacySortTime(a.data);
    const tb = b.kind === "campaign" ? campaignSortTime(b.data) : legacySortTime(b.data);
    return tb - ta;
  });
  return items.slice(0, BELL_MERGE_CAP);
}

function openLegacyLink(link: string, navigate: ReturnType<typeof useNavigate>) {
  if (/^https?:\/\//i.test(link)) {
    window.location.assign(link);
  } else {
    navigate(link);
  }
}

function htmlToPlainText(html: string): string {
  if (!html) return "";
  const d = document.createElement("div");
  d.innerHTML = html;
  return (d.textContent || d.innerText || "").replace(/\s+/g, " ").trim();
}

function getBellCategory(item: BellItem): BellCategory {
  if (item.kind === "legacy") {
    const n = item.data;
    const typeNorm = String((n as { notification_type?: string }).notification_type || n.type || "")
      .trim()
      .toLowerCase();
    if (typeNorm === "reminder" || typeNorm === "field_fix_reminder") {
      return "reminder";
    }
    if (typeNorm.startsWith("field_fix_")) {
      return "important";
    }
    return "other";
  }
  const n = item.data;
  const typeNorm = (n.notification_type || "").trim().toLowerCase();
  if (typeNorm === "reminder") {
    return "reminder";
  }
  if (typeNorm === "recall campaign" || n.priority === "high") {
    return "important";
  }
  if (typeNorm === "broadcast" || typeNorm === "service advisory") {
    return "preannouncement";
  }
  return "other";
}

function itemMatchesTab(item: BellItem, tab: BellTabId): boolean {
  if (tab === "all") return true;
  return getBellCategory(item) === tab;
}

function campaignDescription(n: UserCampaignNotification): string {
  const fail = (n.failure_description || "").trim();
  if (fail) return fail;
  const parts = [n.notification_type, n.cft_number].filter(Boolean);
  return parts.join(parts.length > 1 ? " · " : "") || "—";
}

function legacyDescription(n: Notification): string {
  const plain = htmlToPlainText(n.message);
  return plain || "—";
}

function isItemUnread(item: BellItem): boolean {
  if (item.kind === "campaign") return !item.data.read_status;
  return !item.data.is_read;
}

/** Unread total from list payloads (same sources as the bell); no separate count API. */
function countUnreadFromLists(campaign: UserCampaignNotification[], legacy: Notification[]): number {
  const campaignUnread = campaign.filter((n) => !n.read_status).length;
  const legacyUnread = legacy.filter((n) => !n.is_read).length;
  return campaignUnread + legacyUnread;
}

function itemTimeString(item: BellItem): string {
  if (item.kind === "campaign") return item.data.received_date;
  return item.data.created_at;
}

export function NotificationCenter({ gdCountry = null, roRegionId = null }: NotificationCenterProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [items, setItems] = useState<BellItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<BellTabId>("all");
  const [loading, setLoading] = useState(false);
  const isOpenRef = useRef(isOpen);
  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) setActiveTab("all");
  }, [isOpen]);

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const filters = notificationQueryFilters(roRegionId, gdCountry);
      const [campaign, legacy] = await Promise.all([
        api.campaignNotifications.getUserNotifications(filters),
        api.notifications.getAll(),
      ]);
      setItems(mergeBellItems(campaign, legacy));
      setUnreadCount(countUnreadFromLists(campaign, legacy));
    } catch (error) {
      console.error("Error fetching notifications:", error);
    }
    setLoading(false);
  }, [roRegionId, gdCountry]);

  useEffect(() => {
    if (isOpen) void fetchNotifications();
  }, [isOpen, fetchNotifications]);

  useEffect(() => {
    void fetchNotifications();
  }, [fetchNotifications]);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) return;

    const socket = io(getSocketBaseUrl(), {
      path: "/socket.io",
      auth: { token },
      transports: ["websocket", "polling"],
    });

    const onNew = () => {
      if (!isOpenRef.current) {
        setUnreadCount((c) => c + 1);
      }
      if (isOpenRef.current) void fetchNotifications();
    };
    socket.on("campaign_notification:new", onNew);
    socket.on("in_app_notification:new", onNew);

    return () => {
      socket.off("campaign_notification:new", onNew);
      socket.off("in_app_notification:new", onNew);
      socket.disconnect();
    };
  }, [fetchNotifications]);

  const handleMarkAsRead = async (item: BellItem) => {
    try {
      if (item.kind === "campaign") {
        if (item.data.read_status) return;
        await api.campaignNotifications.markAsRead(item.data.notification_id);
        setItems((prev) =>
          prev.map((i) =>
            i.kind === "campaign" && i.data.notification_id === item.data.notification_id
              ? {
                  ...i,
                  data: {
                    ...i.data,
                    read_status: true,
                    read_date: new Date().toISOString(),
                  },
                }
              : i
          )
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      } else {
        if (item.data.is_read) return;
        await api.notifications.markAsRead(item.data.id);
        setItems((prev) =>
          prev.map((i) =>
            i.kind === "legacy" && i.data.id === item.data.id
              ? {
                  ...i,
                  data: {
                    ...i.data,
                    is_read: true,
                    read_at: new Date().toISOString(),
                  },
                }
              : i
          )
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      }
    } catch (error) {
      console.error("Error marking notification as read:", error);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      await Promise.all([
        api.campaignNotifications.markAllAsRead(),
        api.notifications.markAllAsRead(),
      ]);
      setItems((prev) =>
        prev.map((i) =>
          i.kind === "campaign"
            ? {
                ...i,
                data: {
                  ...i.data,
                  read_status: true,
                  read_date: new Date().toISOString(),
                },
              }
            : {
                ...i,
                data: {
                  ...i.data,
                  is_read: true,
                  read_at: new Date().toISOString(),
                },
              }
        )
      );
      setUnreadCount(0);
    } catch (error) {
      console.error("Error marking all as read:", error);
    }
  };

  const filteredItems = useMemo(
    () => items.filter((i) => itemMatchesTab(i, activeTab)).slice(0, BELL_DISPLAY_LIMIT),
    [items, activeTab]
  );

  const tabIds: BellTabId[] = useMemo(
    () => ["all", "reminder", "important", "preannouncement", "other"],
    []
  );

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffInMinutes = Math.floor((now.getTime() - date.getTime()) / 60000);

    if (diffInMinutes < 1) return t("notifications.bell.justNow");
    if (diffInMinutes < 60) return t("notifications.bell.minutesAgo", { count: diffInMinutes });
    if (diffInMinutes < 1440) return t("notifications.bell.hoursAgo", { count: Math.floor(diffInMinutes / 60) });
    return t("notifications.bell.daysAgo", { count: Math.floor(diffInMinutes / 1440) });
  };

  const categoryChipClasses: Record<BellCategory, string> = {
    reminder: "bg-rose-100 text-rose-800 border border-rose-200/80",
    important: "bg-amber-100 text-amber-900 border border-amber-200/80",
    preannouncement: "bg-emerald-100 text-emerald-800 border border-emerald-200/80",
    other: "bg-gray-100 text-gray-700 border border-gray-200/80",
  };

  const categoryLabelKey: Record<BellCategory, string> = {
    reminder: "notifications.bell.categoryReminder",
    important: "notifications.bell.categoryImportant",
    preannouncement: "notifications.bell.categoryPreAnnouncement",
    other: "notifications.bell.categoryOther",
  };

  const tabLabelKey: Record<BellTabId, string> = {
    all: "notifications.bell.tabAll",
    reminder: "notifications.bell.tabReminder",
    important: "notifications.bell.tabImportant",
    preannouncement: "notifications.bell.tabPreAnnouncement",
    other: "notifications.bell.tabOthers",
  };

  const renderRow = (item: BellItem) => {
    const unread = isItemUnread(item);
    const cat = getBellCategory(item);
    const title = item.kind === "campaign" ? item.data.title : item.data.title;
    const description =
      item.kind === "campaign" ? campaignDescription(item.data) : legacyDescription(item.data);
    const timeStr = formatTime(itemTimeString(item));

    const legacyFieldFixWorkflow =
      item.kind === "legacy" && String(item.data.type || "").toLowerCase().startsWith("field_fix_");

    const legacyNavTarget =
      item.kind === "legacy"
        ? item.data.link ||
          (legacyFieldFixWorkflow && item.data.field_fix_id
            ? `/field-fixes/${item.data.field_fix_id}`
            : null)
        : null;

    const onRowClick = () => {
      if (unread) void handleMarkAsRead(item);
      setIsOpen(false);
      if (item.kind === "campaign") {
        navigate(campaignNotificationDetailPath(item.data));
      } else if (legacyNavTarget) {
        openLegacyLink(legacyNavTarget, navigate);
      }
    };

    return (
      <div
        key={item.kind === "campaign" ? `campaign-${item.data.id}` : `legacy-${item.data.id}`}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onRowClick();
          }
        }}
        className={cn(
          "px-4 py-3.5 border-b border-gray-100 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#d80c0c]/30",
          item.kind === "campaign" || legacyNavTarget ? "cursor-pointer" : "cursor-default",
          unread ? "bg-rose-50/70 hover:bg-rose-50/90" : "bg-white hover:bg-gray-50/80"
        )}
        onClick={onRowClick}
      >
        <div className="flex items-start justify-between gap-2">
          <h4
            className={cn(
              "text-sm text-gray-900 flex-1 min-w-0 pr-2",
              unread ? "font-semibold" : "font-medium"
            )}
          >
            {title}
          </h4>
          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
              categoryChipClasses[cat]
            )}
          >
            <AlertTriangle className="h-3 w-3 opacity-80" aria-hidden />
            {t(categoryLabelKey[cat])}
          </span>
        </div>
        <p className="text-xs text-gray-500 mt-1.5 line-clamp-2 leading-relaxed">{description}</p>
        <p className="text-[11px] text-gray-400 mt-2">{timeStr}</p>
      </div>
    );
  };

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-9 w-9 rounded-lg hover:bg-gray-100"
        >
          <Bell className="h-5 w-5 text-gray-700" />
          {unreadCount > 0 && (
            <Badge
              variant="destructive"
              className="absolute -top-1 -right-1 h-5 w-5 flex items-center justify-center p-0 text-[10px] font-bold rounded-full"
            >
              {unreadCount > 9 ? "9+" : unreadCount}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[min(460px,calc(100vw-1.5rem))] p-0 overflow-hidden rounded-xl border border-gray-200 shadow-lg"
        align="end"
        sideOffset={8}
      >
        <div className="px-4 pt-4 pb-3 border-b border-gray-100">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-gray-900 tracking-tight">
                  {t("notifications.bell.newTitle")}
                </h3>
                {unreadCount > 0 && (
                  <span className="inline-flex items-center rounded-full bg-[#d80c0c] px-2 py-0.5 text-[11px] font-semibold text-white">
                    {t("notifications.bell.newBadge", { count: unreadCount })}
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {t("notifications.bell.totalCount", { count: items.length })}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100"
              onClick={() => setIsOpen(false)}
              aria-label={t("notifications.bell.closeAria")}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div
          className="border-b border-gray-100 px-2 pt-1"
          role="tablist"
          aria-label={t("notifications.bell.tabsAria")}
        >
          <div className="flex gap-1 overflow-x-auto pb-0">
            {tabIds.map((tabId) => {
              const active = activeTab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={cn(
                    "shrink-0 px-3 py-2.5 text-xs font-medium transition-colors border-b-2 -mb-px whitespace-nowrap",
                    active
                      ? "text-[#d80c0c] border-[#d80c0c]"
                      : "text-gray-500 border-transparent hover:text-gray-700"
                  )}
                  onClick={() => setActiveTab(tabId)}
                >
                  {t(tabLabelKey[tabId])}
                </button>
              );
            })}
          </div>
        </div>

        <ScrollArea className="h-[min(420px,55vh)]">
          {loading ? null : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-40 text-center px-4">
              <Bell className="h-9 w-9 text-gray-300 mb-2" />
              <p className="text-sm text-gray-500">{t("notifications.bell.empty")}</p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-36 text-center px-4">
              <p className="text-sm text-gray-500">{t("notifications.bell.emptyTab")}</p>
            </div>
          ) : (
            <div>{filteredItems.map((item) => renderRow(item))}</div>
          )}
        </ScrollArea>

        <div className="border-t border-gray-100 px-3 py-2.5 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
          <button
            type="button"
            className="text-xs font-medium text-[#d80c0c] hover:underline py-1.5 text-left sm:text-center sm:flex-1"
            onClick={() => {
              setIsOpen(false);
              navigate("/notifications");
            }}
          >
            {t("notifications.bell.viewAll")}
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              className="text-xs font-medium text-gray-600 hover:text-gray-900 hover:underline py-1.5 text-left sm:text-right sm:flex-1"
              onClick={() => void handleMarkAllAsRead()}
            >
              {t("notifications.bell.markAllRead")}
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
