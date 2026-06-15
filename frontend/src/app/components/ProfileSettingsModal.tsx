import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { api, UserProfile } from "../../lib/api";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import DropdownSelect from "../../components/common/DropdownSelect";
import { FormField } from "./field-fix";
import { cn } from "./ui/utils";
import { Camera, Loader2, Mail, Save, Trash2, X } from "lucide-react";
import { ProfileSignatureSection } from "./signatures/ProfileSignatureSection";

const FIELD_INPUT_CLASS =
  "h-11 rounded-[10px] border border-[#D0D5DD] bg-white px-4 text-[15px] font-medium text-[#344054] shadow-none focus-visible:border-[#D0D5DD] focus-visible:ring-2 focus-visible:ring-[#D0D5DD]/25";

/** Matches dashboard header "New Field Fix" button */
const DASHBOARD_PRIMARY_ACTION_BUTTON_CLASS =
  "h-10 min-w-[72px] gap-2 rounded-[8px] !border !border-[#D80C0C] !bg-white px-5 text-[14px] font-semibold !text-[#D80C0C] shadow-none hover:!bg-[#FEF2F2]";

type ProfileDraft = {
  display_name: string;
  email: string;
  role_name: string;
  sso_id: string;
  language: string;
  region: string;
  address: string;
  profile_picture_url: string | null;
};

interface ProfileSettingsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function profileToDraft(data: UserProfile): ProfileDraft {
  const regions = Array.isArray(data.regions) ? data.regions : [];
  return {
    display_name: data.display_name || "",
    email: data.email || "",
    role_name: data.role_name || "",
    sso_id: (data.sso_id || "").trim(),
    language: data.language || "en",
    region: regions[0] ? String(regions[0]) : "",
    address: (data.address || "").trim(),
    profile_picture_url: data.profile_picture_url || null,
  };
}

export function ProfileSettingsModal({ open, onOpenChange }: ProfileSettingsModalProps) {
  const { t, i18n } = useTranslation();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const [initialDraft, setInitialDraft] = useState<ProfileDraft | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  async function fetchProfile() {
    setLoading(true);
    try {
      const data = await api.users.getActiveProfile();
      setProfile(data);
      const nextDraft = profileToDraft(data);
      setDraft(nextDraft);
      setInitialDraft(nextDraft);
    } catch (error) {
      console.error("Error fetching profile:", error);
      toast.error(t("profileSettings.toasts.loadFailed"));
      setProfile(null);
      setDraft(null);
      setInitialDraft(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open) {
      void fetchProfile();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const initials = useMemo(() => {
    const first = profile?.first_name?.[0] || profile?.display_name?.[0] || "";
    const last = profile?.last_name?.[0] || "";
    return `${first}${last}`.trim().toUpperCase() || "U";
  }, [profile?.display_name, profile?.first_name, profile?.last_name]);

  const languageOptions = useMemo(
    () => [
      { value: "en", label: t("lang.en") },
      { value: "ja", label: t("profileSettings.languages.ja") },
      { value: "de", label: t("lang.de") },
      { value: "es", label: t("lang.es") },
      { value: "it", label: t("lang.it") },
      { value: "fr", label: t("lang.fr") },
    ],
    [t]
  );

  const roleOptions = useMemo(() => {
    const role = draft?.role_name || profile?.role_name;
    return role ? [{ value: role, label: role }] : [];
  }, [draft?.role_name, profile?.role_name]);

  const regionOptions = useMemo(() => {
    const region = draft?.region;
    return region ? [{ value: region, label: region }] : [];
  }, [draft?.region]);

  const handleCancel = () => {
    if (initialDraft) setDraft(initialDraft);
    onOpenChange(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    try {
      await api.users.updateActiveProfile({
        display_name: draft.display_name,
        sso_id: draft.sso_id,
        address: draft.address,
        language: draft.language,
      });
      toast.success(t("profileSettings.toasts.saveSuccess"));
      if (draft.language && draft.language !== i18n.language) {
        await i18n.changeLanguage(draft.language);
      }
      await fetchProfile();
    } catch (error) {
      console.error("Error saving profile:", error);
      toast.error(t("profileSettings.toasts.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100vh-2rem)] max-w-[590px] flex-col gap-0 overflow-hidden rounded-[14px] border border-[#E7E7E7] p-0 shadow-[0px_8px_30px_rgba(16,24,40,0.12)] sm:max-w-[590px]">
        <DialogHeader className="flex shrink-0 flex-row items-center justify-between border-b border-[#E7E7E7] px-5 py-3 text-left">
          <DialogTitle className="text-[18px] font-semibold text-[#101828]">
            {t("profileSettings.title")}
          </DialogTitle>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleCancel}
            className="h-9 w-9 rounded-full p-0 hover:bg-slate-100"
            aria-label={t("profileSettings.actions.close")}
          >
            <X className="h-4 w-4" />
          </Button>
        </DialogHeader>

        {loading ? (
          <div className="flex min-h-[320px] items-center justify-center p-8">
            <Loader2 className="h-8 w-8 animate-spin text-[#D80C0C]" />
          </div>
        ) : !profile || !draft ? (
          <div className="p-8 text-center">
            <p className="text-[#6A7282]">{t("profileSettings.toasts.loadFailed")}</p>
            <Button onClick={() => void fetchProfile()} className="mt-4">
              {t("profileSettings.actions.retry")}
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
              <div className="relative flex items-start gap-3 rounded-[8px] bg-[#F5F6F8] p-4">
                <div className="relative shrink-0">
                  <Avatar className="h-[60px] w-[60px] rounded-[8px]">
                    <AvatarImage
                      src={draft.profile_picture_url || ""}
                      className="rounded-[8px] object-cover"
                    />
                    <AvatarFallback className="rounded-[8px] bg-[#D80C0C] font-semibold text-white">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <button
                    type="button"
                    onClick={() => toast.info(t("profileSettings.toasts.photoNotAvailable"))}
                    className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-[#D80C0C] shadow-md"
                    aria-label={t("profileSettings.actions.changePhoto")}
                  >
                    <Camera className="h-3.5 w-3.5 text-white" />
                  </button>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-semibold text-[#364153]">
                      {draft.display_name || profile.display_name}
                    </p>
                    <span className="shrink-0 rounded-[6px] bg-[#F0D6A1] px-2 py-0.5 text-[10px] font-medium text-[#364153]">
                      {draft.role_name || profile.role_name || t("profileSettings.unknownRole")}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs text-[#6A7282]">{draft.email}</p>
                </div>

                <button
                  type="button"
                  onClick={() => toast.info(t("profileSettings.toasts.deleteNotAvailable"))}
                  className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/70"
                  aria-label={t("profileSettings.actions.delete")}
                >
                  <Trash2 className="h-4 w-4 text-[#D80C0C]" />
                </button>
              </div>

              <div className="space-y-4 rounded-[8px] border border-[#E7E7E7] bg-white p-4 shadow-[0px_1px_3px_rgba(0,0,0,0.1),0px_1px_2px_-1px_rgba(0,0,0,0.1)]">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField label={t("profileSettings.fields.userName")}>
                    <Input
                      value={draft.display_name}
                      onChange={(e) =>
                        setDraft((d) => (d ? { ...d, display_name: e.target.value } : d))
                      }
                      className={FIELD_INPUT_CLASS}
                    />
                  </FormField>

                  <FormField label={t("profileSettings.fields.email")}>
                    <div className="relative flex items-center">
                      <span
                        className="pointer-events-none absolute left-3 top-1/2 z-[1] inline-flex -translate-y-1/2 items-center justify-center text-[#667085]"
                        aria-hidden
                      >
                        <Mail className="h-4 w-4" />
                      </span>
                      <Input
                        value={draft.email}
                        disabled
                        className={cn(
                          FIELD_INPUT_CLASS,
                          "!pl-11 pr-4 disabled:cursor-not-allowed disabled:opacity-100"
                        )}
                      />
                    </div>
                  </FormField>

                  <FormField label={t("profileSettings.fields.role")} required>
                    <DropdownSelect
                      value={draft.role_name || ""}
                      options={roleOptions}
                      placeholder={t("profileSettings.placeholders.selectRole")}
                      disabled
                    />
                  </FormField>

                  <FormField label={t("profileSettings.fields.shortId")}>
                    <Input
                      value={draft.sso_id}
                      onChange={(e) =>
                        setDraft((d) => (d ? { ...d, sso_id: e.target.value } : d))
                      }
                      className={FIELD_INPUT_CLASS}
                    />
                  </FormField>

                  <FormField label={t("profileSettings.fields.language")}>
                    <DropdownSelect
                      value={draft.language}
                      onValueChange={(v) => setDraft((d) => (d ? { ...d, language: v } : d))}
                      options={languageOptions}
                      placeholder={t("profileSettings.placeholders.selectLanguage")}
                    />
                  </FormField>

                  <FormField label={t("profileSettings.fields.region")}>
                    <DropdownSelect
                      value={draft.region || ""}
                      options={regionOptions}
                      placeholder={t("notifications.common.emDash")}
                      disabled
                    />
                  </FormField>
                </div>

                <FormField label={t("profileSettings.fields.address")} required fullWidth>
                  <Textarea
                    value={draft.address}
                    onChange={(e) =>
                      setDraft((d) => (d ? { ...d, address: e.target.value } : d))
                    }
                    className={cn(
                      FIELD_INPUT_CLASS,
                      "min-h-[66px] resize-none py-3"
                    )}
                  />
                </FormField>
              </div>

              <ProfileSignatureSection active={open} />
            </div>

            <div className="flex shrink-0 items-center justify-end gap-3 border-t border-[#E7E7E7] px-5 py-3">
              <Button
                type="button"
                variant="outline"
                className="h-10 rounded-[8px] border-[#6A7282] text-[#6A7282]"
                onClick={handleCancel}
                disabled={saving}
              >
                {t("profileSettings.actions.cancel")}
              </Button>
              <Button
                type="submit"
                variant="outline"
                className={DASHBOARD_PRIMARY_ACTION_BUTTON_CLASS}
                disabled={saving}
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#D80C0C]" />
                    {t("profileSettings.actions.saving")}
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4 shrink-0 text-[#D80C0C]" />
                    {t("profileSettings.actions.save")}
                  </>
                )}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
