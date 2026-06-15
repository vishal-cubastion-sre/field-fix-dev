import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Trash2, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '../ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { SignatureCanvas, type SignatureCanvasHandle } from './SignatureCanvas';
import { api, type UserSignatureProfile } from '../../../lib/api';

interface ProfileSignatureSectionProps {
  /** Reload when the profile modal opens. */
  active: boolean;
}

/**
 * Signature draw/upload block embedded in Profile Settings (no separate route).
 */
export function ProfileSignatureSection({ active }: ProfileSignatureSectionProps) {
  const { t } = useTranslation();
  const drawRef = useRef<SignatureCanvasHandle>(null);
  const [profile, setProfile] = useState<UserSignatureProfile | null>(null);
  const [profileDataUrl, setProfileDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<'draw' | 'upload'>('draw');
  const [uploadDataUrl, setUploadDataUrl] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const [p, img] = await Promise.all([
        api.signatures.getMyProfile(),
        api.signatures.getMyProfileImage(),
      ]);
      setProfile(p);
      setProfileDataUrl(img?.data_url || null);
    } catch (e) {
      toast.error((e as Error).message || t('profileSettings.signature.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (active) {
      void loadProfile();
    }
  }, [active, loadProfile]);

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      let payload: string | null = null;
      let source: 'drawn' | 'uploaded' = 'drawn';
      if (tab === 'draw') {
        payload = drawRef.current?.toPngDataUrl() || null;
        if (!payload) {
          toast.error(t('signatures.errors.drawFirst', 'Please draw your signature first'));
          return;
        }
      } else {
        payload = uploadDataUrl;
        if (!payload) {
          toast.error(t('signatures.errors.uploadFirst', 'Please upload an image first'));
          return;
        }
        source = 'uploaded';
      }
      const next = await api.signatures.saveMyProfile({ source, payload });
      setProfile(next);
      setProfileDataUrl(payload);
      toast.success(t('profileSettings.signature.saved'));
      drawRef.current?.clear();
      setUploadDataUrl(null);
    } catch (e) {
      toast.error((e as Error).message || t('profileSettings.signature.saveFailed'));
    } finally {
      setSaving(false);
    }
  }, [tab, uploadDataUrl, t]);

  const handleDeactivate = useCallback(async () => {
    if (!profile) return;
    setSaving(true);
    try {
      await api.signatures.deactivateMyProfile();
      setProfile(null);
      setProfileDataUrl(null);
      toast.success(t('profileSettings.signature.removed'));
    } catch (e) {
      toast.error((e as Error).message || t('profileSettings.signature.removeFailed'));
    } finally {
      setSaving(false);
    }
  }, [profile, t]);

  const handleUploadChange = useCallback(
    (file: File | null) => {
      if (!file) {
        setUploadDataUrl(null);
        return;
      }
      if (file.size > 2 * 1024 * 1024) {
        toast.error(t('signatures.errors.fileTooLarge', 'Image must be 2 MB or smaller'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : null;
        setUploadDataUrl(dataUrl);
      };
      reader.readAsDataURL(file);
    },
    [t],
  );

  return (
    <div className="space-y-3 rounded-[8px] border border-[#E7E7E7] bg-white p-4 shadow-[0px_1px_3px_rgba(0,0,0,0.1),0px_1px_2px_-1px_rgba(0,0,0,0.1)]">
      <div>
        <p className="text-sm font-semibold text-[#364153]">{t('profileSettings.signature.title')}</p>
        <p className="mt-0.5 text-xs text-[#6A7282]">{t('profileSettings.signature.description')}</p>
      </div>

      {loading ? (
        <div className="flex items-center py-4 text-sm text-[#6A7282]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          {t('common.loading', 'Loading…')}
        </div>
      ) : profileDataUrl ? (
        <div className="rounded-md border border-[#E7E7E7] bg-[#FAFAFA] p-3">
          <img
            src={profileDataUrl}
            alt={t('profileSettings.signature.alt')}
            className="mx-auto max-h-24 max-w-full object-contain"
          />
          {profile ? (
            <p className="mt-2 text-center text-[11px] text-[#6A7282]">
              {t('profileSettings.signature.source', { source: profile.source })} ·{' '}
              {new Date(profile.updated_at).toLocaleString()}
            </p>
          ) : null}
          <div className="mt-2 flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 rounded-[8px] border-[#6A7282] text-[#6A7282]"
              onClick={() => void handleDeactivate()}
              disabled={saving}
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" />
              {t('profileSettings.signature.remove')}
            </Button>
          </div>
        </div>
      ) : (
        <p className="rounded-md border border-dashed border-[#D0D5DD] bg-[#F9FAFB] px-3 py-4 text-center text-xs text-[#6A7282]">
          {t('profileSettings.signature.empty')}
        </p>
      )}

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="w-full">
        <TabsList className="grid h-9 w-full grid-cols-2">
          <TabsTrigger value="draw" className="text-xs">
            {t('signatures.draw', 'Draw')}
          </TabsTrigger>
          <TabsTrigger value="upload" className="text-xs">
            {t('signatures.upload', 'Upload image')}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="draw" className="mt-3">
          <SignatureCanvas ref={drawRef} className="w-full" />
        </TabsContent>
        <TabsContent value="upload" className="mt-3 space-y-2">
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => handleUploadChange(e.target.files?.[0] || null)}
            className="block w-full text-xs text-[#6A7282] file:mr-2 file:rounded-md file:border-0 file:bg-[#364153] file:px-2.5 file:py-1 file:text-white hover:file:bg-[#1f2937]"
          />
          {uploadDataUrl ? (
            <div className="rounded-md border border-[#E7E7E7] bg-white p-2">
              <img
                src={uploadDataUrl}
                alt={t('profileSettings.signature.uploadPreview')}
                className="mx-auto max-h-24 max-w-full object-contain"
              />
            </div>
          ) : null}
        </TabsContent>
      </Tabs>

      <div className="flex justify-end">
        <Button
          type="button"
          variant="outline"
          className="h-9 gap-1.5 rounded-[8px] border-[#6A7282] text-[13px] font-medium text-[#6A7282]"
          onClick={() => void handleSave()}
          disabled={saving}
        >
          {saving ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {t('profileSettings.signature.saving')}
            </>
          ) : (
            <>
              <Upload className="h-3.5 w-3.5" />
              {t('profileSettings.signature.save')}
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
