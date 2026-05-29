import { useState, useEffect, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { UserRole } from "../App";
import { api } from "../../lib/api";
import {
  Settings,
  LogOut,
  User,
  HelpCircle,
  ChevronDown,
  Globe,
  MapPin,
  Check,
  Menu,
  Repeat,
} from "lucide-react";
import { useSidebar } from "../../context/SidebarContext";
import { useAuth } from "../../context/AuthContext";
import { Button } from "./ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { UniversalSearchBox } from "./universalSearch/UniversalSearchBox";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
} from "./ui/command";
import { cn } from "./ui/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { NotificationCenter } from "./NotificationCenter";
import { ProfileSettingsModal } from "./ProfileSettingsModal";

interface HeaderProps {
  userRole: UserRole;
  userProfile: any;
  onLogout: () => void;
  roRegionId: string | null;
  setRORegionId: (id: string | null) => void;
  gdCountry: string | null;
  setGdCountry: (country: string | null) => void;
  children?: React.ReactNode;
}

const LANG_CODES = ["en", "de", "es", "it", "fr"] as const;

export function Header({ userRole, userProfile, onLogout, roRegionId, setRORegionId, gdCountry, setGdCountry }: HeaderProps) {
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { openMobileSidebar } = useSidebar();
  const {
    language,
    setLanguage,
    user,
    setUser,
    hasPermission,
    selectedRole,
    switchSelectedRole,
    isMultiPortalUser,
  } = useAuth();
  const canUniversalSearch = hasPermission("UNIVERSAL_SEARCH", "read_only");
  const [regionOptions, setRegionOptions] = useState<{ value: string; label: string }[]>([]);
  const [countryOptions, setCountryOptions] = useState<{ value: string; label: string }[]>([]);
  const [country, setCountry] = useState<{ value: string; label: string } | null>(null);

  const portalSwitcherActive = useMemo<"ro" | "gd" | null>(() => {
    if (!isMultiPortalUser) return null;
    if (selectedRole === "RC_USER" || selectedRole === "RC") return "ro";
    if (selectedRole === "GD_USER" || selectedRole === "GD") return "gd";
    return userRole === "ro" || userRole === "gd" ? userRole : null;
  }, [isMultiPortalUser, selectedRole, userRole]);

  const handlePortalSwitch = async (target: "ro" | "gd") => {
    if (!user || !Array.isArray(user.roles)) return;
    const preferredCode = target === "ro" ? "RC_USER" : "GD_USER";
    const legacyCode = target === "ro" ? "RC" : "GD";
    const owned = user.roles.find((r) => r.code === preferredCode)
      || user.roles.find((r) => r.code === legacyCode);
    if (!owned) return;
    await switchSelectedRole(owned.code);
    // Clear the opposite-role's header scope so APAC region context cannot
    // bleed into the GD view (and vice versa). The other useEffect will
    // re-seed the relevant scope when the new userRole takes effect.
    if (target === "ro") {
      setGdCountry(null);
      setCountry(null);
    } else {
      setRORegionId(null);
    }
    navigate(target === "ro" ? "/dashboard/ro" : "/dashboard/gd");
  };

  const languageLabel = useMemo(() => {
    const code = LANG_CODES.includes(language as (typeof LANG_CODES)[number]) ? language : "en";
    return t(`lang.${code}`);
  }, [language, t]);

  useEffect(() => {
    if (userRole !== "ro") {
      setRegionOptions([]);
      // Keep parent `roRegionId` when user switches to another role (e.g. GD) so RO scope returns intact.
      return;
    }

    // Combine modern `user.regions` with legacy single-value `user.region` so
    // older RO/RC accounts (which only carry `users.region` and may not have
    // any `user_regions` rows) can still pick a region in the header.
    const assigned = Array.isArray(user?.regions) ? user.regions : [];
    const legacyRegion =
      typeof user?.region === "string" && user.region.trim() !== ""
        ? user.region.trim()
        : null;
    const merged = [...assigned, ...(legacyRegion ? [legacyRegion] : [])]
      .map((r) => (r == null ? "" : String(r).trim()))
      .filter((r) => r !== "");
    const seen = new Set<string>();
    const opts: { value: string; label: string }[] = [];
    for (const r of merged) {
      const key = r.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      opts.push({ value: r, label: r });
    }
    setRegionOptions(opts);

    if (opts.length === 0) {
      setRORegionId(null);
      return;
    }

    if (!roRegionId || !opts.some((o) => o.value === roRegionId)) {
      setRORegionId(opts[0].value);
    }

    let cancelled = false;
    void api.campaignNotifications
      .getAvailableRegions()
      .then((centers) => {
        if (cancelled || !Array.isArray(centers)) return;
        setRegionOptions((prev) =>
          prev.map((opt) => {
            const match = centers.find(
              (c: { regioncenter_name: string; regioncenter_code?: string }) =>
                String(c.regioncenter_name).trim().toLowerCase() === String(opt.value).trim().toLowerCase() ||
                String(c.regioncenter_code ?? "")
                  .trim()
                  .toLowerCase() === String(opt.value).trim().toLowerCase()
            );
            return match ? { value: opt.value, label: match.regioncenter_name } : opt;
          })
        );
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [userRole, user?.regions, user?.region, roRegionId, setRORegionId]);

  useEffect(() => {
    if (userRole === "gd") {
      const assigned = Array.isArray(user?.country) ? user.country : [];
      const opts = assigned.map((c: string) => ({ value: c, label: c }));
      setCountryOptions(opts);
      if (opts.length === 0) {
        setCountry(null);
        setGdCountry(null);
        return;
      }
      if (!gdCountry || !opts.some((o) => o.value === gdCountry)) {
        setCountry(opts[0]);
        setGdCountry(opts[0].value);
      } else {
        setCountry(opts.find((o) => o.value === gdCountry) || null);
      }
    } else {
      setCountryOptions([]);
      setCountry(null);
      // Preserve parent `gdCountry` when switching away from GD (e.g. mixed RO+GD account).
    }
  }, [userRole, user?.country, gdCountry, setGdCountry]);

  const handleLanguageSelect = async (code: string) => {
    try {
      await api.users.updateActiveProfile({ language: code });
      setLanguage(code);
      if (user) {
        setUser({ ...user, language: code });
      }
    } catch (err) {
      console.error("Failed to persist language", err);
    }
  };

  const displayName = userProfile?.display_name || userProfile?.name || "User";
  const roleLabel = userProfile?.role_name || userRole;
  const email = userProfile?.email || "user@fieldfix.com";
  const initials =
    userProfile?.first_name?.[0] && userProfile?.last_name?.[0]
      ? `${userProfile.first_name[0]}${userProfile.last_name[0]}`.toUpperCase()
      : displayName.slice(0, 2).toUpperCase() || "U";

  return (
    <header
      className="sticky top-0 z-50 h-16 w-full shrink-0 border-b border-slate-200 bg-white"
      data-figma="1822-42203"
    >
      <div className="flex h-full min-w-0 items-center justify-between gap-3 px-4 sm:gap-4 sm:px-6" data-figma="1822-44390">
        <div className="flex shrink-0 xl:!hidden">
          <button
            type="button"
            onClick={openMobileSidebar}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            aria-label={t("header.openMenu")}
          >
            <Menu className="h-6 w-6" />
          </button>
        </div>
        <div className="relative min-w-0 max-w-lg flex-1 sm:max-w-xl xl:max-w-2xl 2xl:max-w-3xl" data-figma="1822-49704">
          {canUniversalSearch ? (
            <UniversalSearchBox
              roRegionId={userRole === "ro" ? roRegionId : null}
              gdCountry={userRole === "gd" ? gdCountry : null}
            />
          ) : null}
        </div>

        <div className="flex min-w-0 shrink-0 items-center gap-2 sm:gap-3" data-figma="1822-49738">
          {portalSwitcherActive && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  className="h-10 min-w-0 max-w-[min(100%,11rem)] justify-between gap-2 px-3 text-slate-700 font-medium border border-slate-200 rounded-xl bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors xl:min-w-[120px] xl:max-w-none 2xl:min-w-[140px]"
                  data-figma="header-portal-switcher"
                >
                  <Repeat className="h-4 w-4 shrink-0 text-slate-500" />
                  <span className="truncate text-sm">
                    {t("header.portalSwitcher.label")}: {t(`header.portalSwitcher.${portalSwitcherActive}`)}
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="min-w-[180px] rounded-xl border border-slate-200 bg-white shadow-lg py-1.5"
                data-figma="header-portal-switcher-menu"
              >
                <DropdownMenuItem
                  onClick={() => void handlePortalSwitch("ro")}
                  className="flex items-center justify-between gap-2 cursor-pointer py-2.5 px-4 text-sm rounded-lg mx-1 data-[highlighted]:bg-slate-100"
                >
                  <span>{t("header.portalSwitcher.ro")}</span>
                  {portalSwitcherActive === "ro" && (
                    <Check className="h-4 w-4 text-[#D80C0C] shrink-0" />
                  )}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => void handlePortalSwitch("gd")}
                  className="flex items-center justify-between gap-2 cursor-pointer py-2.5 px-4 text-sm rounded-lg mx-1 data-[highlighted]:bg-slate-100"
                >
                  <span>{t("header.portalSwitcher.gd")}</span>
                  {portalSwitcherActive === "gd" && (
                    <Check className="h-4 w-4 text-[#D80C0C] shrink-0" />
                  )}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {userRole === "ro" && regionOptions.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  className="h-10 min-w-0 max-w-[min(100%,9.5rem)] justify-between gap-2 px-3 text-slate-700 font-medium border border-slate-200 rounded-xl bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors xl:min-w-[108px] xl:max-w-none 2xl:min-w-[120px]"
                  data-figma="header-ro-region"
                >
                  <MapPin className="h-4 w-4 shrink-0 text-slate-500" />
                  <span className="truncate text-sm">
                    {regionOptions.find((o) => o.value === roRegionId)?.label || t("header.selectRegion")}
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="min-w-[180px] max-h-[320px] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg py-1.5"
                data-figma="header-ro-region-menu"
              >
                {regionOptions.map((opt) => (
                  <DropdownMenuItem
                    key={opt.value}
                    onClick={() => setRORegionId(opt.value)}
                    className="flex items-center justify-between gap-2 cursor-pointer py-2.5 px-4 text-sm rounded-lg mx-1 data-[highlighted]:bg-slate-100"
                  >
                    <span>{opt.label}</span>
                    {roRegionId === opt.value && <Check className="h-4 w-4 text-[#D80C0C] shrink-0" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {userRole === "ro" && regionOptions.length === 0 && (
            <span className="text-xs text-slate-500 max-w-[140px] truncate" title={t("header.noRegionsAssigned")}>
              {t("header.noRegionsAssigned")}
            </span>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                className="h-10 min-w-0 max-w-[min(100%,9.5rem)] justify-between gap-2 px-3 text-slate-700 font-medium border border-slate-200 rounded-xl bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors xl:min-w-[108px] xl:max-w-none 2xl:min-w-[120px]"
                data-figma="1822-45515"
              >
                <Globe className="h-4 w-4 shrink-0 text-slate-500" />
                <span className="truncate text-sm">{languageLabel}</span>
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="min-w-[160px] rounded-xl border border-slate-200 bg-white shadow-lg py-1.5"
              data-figma="1822-46353"
            >
              {LANG_CODES.map((code) => (
                <DropdownMenuItem
                  key={code}
                  onClick={() => void handleLanguageSelect(code)}
                  className="flex items-center justify-between gap-2 cursor-pointer py-2.5 px-4 text-sm rounded-lg mx-1 data-[highlighted]:bg-slate-100"
                >
                  <span>{t(`lang.${code}`)}</span>
                  {language === code && <Check className="h-4 w-4 text-[#D80C0C] shrink-0" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {userRole === "gd" && countryOptions.length > 0 && (
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 min-w-0 max-w-[min(100%,9.5rem)] justify-between gap-2 px-3 text-slate-700 font-medium border border-slate-200 rounded-xl bg-white hover:bg-slate-50 hover:border-slate-300 transition-colors xl:min-w-[108px] xl:max-w-none 2xl:min-w-[120px]"
                  data-figma="1822-47615"
                >
                  <MapPin className="h-4 w-4 shrink-0 text-slate-500" />
                  <span className="truncate text-sm">{country?.label || t("header.selectCountry")}</span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                className="w-[min(100vw-2rem,320px)] p-0 rounded-xl border border-slate-200 bg-white shadow-lg"
                data-figma="1822-51842"
              >
                <Command shouldFilter={false}>
                  <CommandList className="max-h-[280px]">
                    <CommandEmpty className="py-3 text-sm text-slate-500">No country matches.</CommandEmpty>
                    <CommandGroup>
                      {countryOptions.map((opt) => (
                        <CommandItem
                          key={opt.value}
                          value={`${opt.label} ${opt.value}`}
                          onSelect={() => {
                            setCountry(opt);
                            setGdCountry(opt.value);
                          }}
                          className="cursor-pointer"
                        >
                          <Check
                            className={cn(
                              "h-4 w-4 shrink-0 text-[#D80C0C]",
                              country?.value === opt.value ? "opacity-100" : "opacity-0",
                            )}
                          />
                          <span>{opt.label}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          )}
          {userRole === "gd" && countryOptions.length === 0 && (
            <span className="text-xs text-slate-500 max-w-[140px] truncate" title={t("header.noCountriesAssigned")}>
              {t("header.noCountriesAssigned")}
            </span>
          )}

          <div className="h-6 w-px bg-slate-200 hidden sm:block" data-figma="1822-48564" />

          <NotificationCenter gdCountry={gdCountry} roRegionId={userRole === "ro" ? roRegionId : null} />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className="pl-2 pr-3 gap-2.5 rounded-xl hover:bg-slate-50 border border-transparent hover:border-slate-200 transition-colors h-11"
                data-figma="1804-41631"
              >
                <div className="text-right hidden sm:block">
                  <span className="text-sm font-semibold text-slate-800 block leading-tight">{displayName}</span>
                  <span className="text-[10px] font-medium text-slate-500 uppercase tracking-wider block">
                    {String(roleLabel).toUpperCase()}
                  </span>
                </div>
                <Avatar
                  className="h-9 w-9 rounded-lg border-2 border-slate-100 shadow-sm shrink-0 ring-1 ring-slate-200/50"
                >
                  <AvatarImage src={userProfile?.profile_picture_url || ""} />
                  <AvatarFallback className="bg-[#D80C0C] text-white font-bold text-xs rounded-lg">{initials}</AvatarFallback>
                </Avatar>
                <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              sideOffset={8}
              className="w-80 p-0 rounded-2xl shadow-xl border border-slate-200 bg-white overflow-hidden"
              data-figma="1811-40804"
            >
              <div className="p-5 bg-white border-b border-slate-100" data-figma="1824-53551">
                <div className="flex items-start gap-4">
                  <Avatar className="h-14 w-14 rounded-xl border-2 border-slate-100 shadow-md shrink-0 ring-1 ring-slate-200/50">
                    <AvatarImage src={userProfile?.profile_picture_url || ""} />
                    <AvatarFallback className="bg-[#D80C0C] text-white font-bold text-base rounded-xl">{initials}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <p className="text-base font-semibold text-slate-900 truncate">{displayName}</p>
                    <p className="text-sm text-slate-500 truncate mt-0.5">{email}</p>
                    <span className="inline-block mt-2 px-2.5 py-1 rounded-lg bg-slate-100 text-[11px] font-semibold text-slate-700 uppercase tracking-wider border border-slate-200/80">
                      {String(roleLabel).toUpperCase()}
                    </span>
                  </div>
                </div>
              </div>
              <div className="py-2 px-2" data-figma="1824-53581">
                <DropdownMenuItem
                  onClick={() => setProfileModalOpen(true)}
                  className="flex items-center gap-3 py-2.5 px-3 cursor-pointer rounded-xl text-sm font-medium"
                >
                  <User className="h-4 w-4 text-slate-500 shrink-0" />
                  <span>{t("header.profile")}</span>
                </DropdownMenuItem>
                <DropdownMenuItem className="flex items-center gap-3 py-2.5 px-3 cursor-pointer rounded-xl text-sm font-medium">
                  <Settings className="h-4 w-4 text-slate-500 shrink-0" />
                  <span>{t("header.settings")}</span>
                </DropdownMenuItem>
                <DropdownMenuItem className="flex items-center gap-3 py-2.5 px-3 cursor-pointer rounded-xl text-sm font-medium">
                  <HelpCircle className="h-4 w-4 text-slate-500 shrink-0" />
                  <span>{t("header.helpSupport")}</span>
                </DropdownMenuItem>
              </div>
              <DropdownMenuSeparator className="bg-slate-100 mx-2" />
              <div className="py-2 px-2 pb-2">
                <DropdownMenuItem
                  className="text-red-600 focus:text-red-600 focus:bg-red-50 py-2.5 px-3 cursor-pointer rounded-xl text-sm font-medium flex items-center gap-3"
                  onClick={onLogout}
                >
                  <LogOut className="h-4 w-4 shrink-0" />
                  <span>{t("header.logOut")}</span>
                </DropdownMenuItem>
              </div>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <ProfileSettingsModal open={profileModalOpen} onOpenChange={setProfileModalOpen} />
    </header>
  );
}
