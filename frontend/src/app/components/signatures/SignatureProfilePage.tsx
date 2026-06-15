import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, Trash2, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { SignatureCanvas, type SignatureCanvasHandle } from './SignatureCanvas';
import { api, type UserSignatureProfile } from '../../../lib/api';
import { useTranslation } from 'react-i18next';

/**
 * SignatureProfilePage — manage the signed-in user's reusable signature.
 * Route mounted in App.tsx.
 */
export function SignatureProfilePage() {
  const { t } = useTranslation();
  const drawRef = useRef<SignatureCanvasHandle>(null);
  const [profile, setProfile] = useState<UserSignatureProfile | null>(null);
  const [profileDataUrl, setProfileDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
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
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleSave = useCallback(async () => {
    setError(null);
    setSuccess(null);
    setSaving(true);
    try {
      let payload: string | null = null;
      let source: 'drawn' | 'uploaded' = 'drawn';
      if (tab === 'draw') {
        payload = drawRef.current?.toPngDataUrl() || null;
        if (!payload) {
          setError(t('signatures.errors.drawFirst', 'Please draw your signature first'));
          return;
        }
      } else {
        payload = uploadDataUrl;
        if (!payload) {
          setError(t('signatures.errors.uploadFirst', 'Please upload an image first'));
          return;
        }
        source = 'uploaded';
      }
      const next = await api.signatures.saveMyProfile({ source, payload });
      setProfile(next);
      setProfileDataUrl(payload);
      setSuccess(t('signatures.profile.saved', 'Signature saved'));
      drawRef.current?.clear();
      setUploadDataUrl(null);
    } catch (e) {
      setError((e as Error).message);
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
      setSuccess(t('signatures.profile.removed', 'Signature removed'));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }, [profile, t]);

  const handleUploadChange = useCallback(
    (file: File | null) => {
      setError(null);
      if (!file) {
        setUploadDataUrl(null);
        return;
      }
      if (file.size > 2 * 1024 * 1024) {
        setError(t('signatures.errors.fileTooLarge', 'Image must be 2 MB or smaller'));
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
    <div className="mx-auto max-w-3xl space-y-6 p-4 pb-16 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/">
            <ArrowLeft className="mr-1 h-4 w-4" />
            {t('common.back', 'Back')}
          </Link>
        </Button>
      </div>

      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {t('signatures.profile.title', 'My signature')}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {t(
            'signatures.profile.description',
            'Set up a reusable signature for QM approvals. You can override it on any individual approval.',
          )}
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            {t('signatures.profile.currentTitle', 'Current signature')}
          </CardTitle>
          <CardDescription>
            {profile ? (
              <span>
                {t('signatures.profile.source', 'Source')}: <strong>{profile.source}</strong> ·{' '}
                {t('signatures.profile.lastUpdated', 'Last updated')}{' '}
                {new Date(profile.updated_at).toLocaleString()}
              </span>
            ) : (
              t('signatures.profile.none', 'No signature on file yet.')
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center text-sm text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              {t('signatures.profile.loading', 'Loading…')}
            </div>
          ) : profileDataUrl ? (
            <div className="rounded-md border border-slate-200 bg-white p-3">
              <img
                src={profileDataUrl}
                alt={t('signatures.profile.alt', 'Profile signature')}
                className="mx-auto max-h-32 max-w-full object-contain"
              />
              <div className="mt-3 flex justify-end">
                <Button variant="outline" size="sm" onClick={handleDeactivate} disabled={saving}>
                  <Trash2 className="mr-1.5 h-4 w-4" />
                  {t('signatures.profile.remove', 'Remove signature')}
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
              {t('signatures.profile.empty', 'No signature on file. Add one below.')}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            {t('signatures.profile.replaceTitle', 'Add or replace signature')}
          </CardTitle>
          <CardDescription>
            {t(
              'signatures.profile.replaceDescription',
              'Choose how you would like to set your reusable signature.',
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="w-full">
            <TabsList className="grid grid-cols-2">
              <TabsTrigger value="draw">{t('signatures.tabs.draw', 'Draw')}</TabsTrigger>
              <TabsTrigger value="upload">{t('signatures.tabs.upload', 'Upload')}</TabsTrigger>
            </TabsList>
            <TabsContent value="draw" className="mt-4">
              <SignatureCanvas ref={drawRef} />
            </TabsContent>
            <TabsContent value="upload" className="mt-4">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => handleUploadChange(e.target.files?.[0] || null)}
                className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:text-white hover:file:bg-slate-700"
              />
              {uploadDataUrl ? (
                <div className="mt-3 rounded-md border border-slate-200 bg-white p-3">
                  <img
                    src={uploadDataUrl}
                    alt={t('signatures.upload.preview', 'Uploaded signature preview')}
                    className="mx-auto max-h-32 max-w-full object-contain"
                  />
                </div>
              ) : null}
            </TabsContent>
          </Tabs>

          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          {success ? (
            <p className="flex items-center text-sm text-emerald-600">
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              {success}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button onClick={handleSave} disabled={saving}>
              {saving ? (
                <>
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  {t('common.saving', 'Saving…')}
                </>
              ) : (
                <>
                  <Upload className="mr-1.5 h-4 w-4" />
                  {t('signatures.profile.save', 'Save signature')}
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default SignatureProfilePage;
