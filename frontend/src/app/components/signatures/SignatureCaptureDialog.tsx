import { useCallback, useEffect, useRef, useState } from 'react';
import { Upload, PenLine, UserCheck, Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { Button } from '../ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { SignatureCanvas, type SignatureCanvasHandle } from './SignatureCanvas';
import { api } from '../../../lib/api';
import { useTranslation } from 'react-i18next';

export type SignatureSubmission = {
  source: 'profile' | 'drawn' | 'uploaded';
  payload?: string;
};

interface SignatureCaptureDialogProps {
  open: boolean;
  title?: string;
  description?: string;
  approverLabel?: string;
  onOpenChange: (open: boolean) => void;
  onSubmit: (submission: SignatureSubmission) => Promise<void> | void;
  /** Disable submit while parent awaits the approval call. */
  submitting?: boolean;
}

/**
 * Reusable modal that lets a QM approver pick a signature source before approving:
 *   - Use profile signature (one-click; default when available)
 *   - Draw new
 *   - Upload PNG/JPG
 *
 * Returns `{ source, payload? }` to the parent which is responsible for calling
 * the relevant `/approve` endpoint with the signature payload.
 */
export function SignatureCaptureDialog({
  open,
  title,
  description,
  approverLabel,
  onOpenChange,
  onSubmit,
  submitting,
}: SignatureCaptureDialogProps) {
  const { t } = useTranslation();
  const [profileDataUrl, setProfileDataUrl] = useState<string | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [tab, setTab] = useState<'profile' | 'draw' | 'upload'>('profile');
  const [uploadDataUrl, setUploadDataUrl] = useState<string | null>(null);
  const [drawHasInk, setDrawHasInk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const drawRef = useRef<SignatureCanvasHandle>(null);

  // Load the user's profile signature on first open
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setProfileLoading(true);
    setError(null);
    api.signatures
      .getMyProfileImage()
      .then((res) => {
        if (cancelled) return;
        setProfileDataUrl(res?.data_url || null);
        if (!res?.data_url) setTab('draw');
      })
      .catch(() => {
        if (cancelled) return;
        setProfileDataUrl(null);
        setTab('draw');
      })
      .finally(() => {
        if (!cancelled) setProfileLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const handleUploadChange = useCallback((file: File | null) => {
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
      setError(null);
    };
    reader.onerror = () => setError(t('signatures.errors.readFailed', 'Could not read image'));
    reader.readAsDataURL(file);
  }, [t]);

  const handleSubmit = useCallback(async () => {
    setError(null);
    try {
      if (tab === 'profile') {
        if (!profileDataUrl) {
          setError(t('signatures.errors.noProfile', 'Set up your profile signature first'));
          return;
        }
        await onSubmit({ source: 'profile' });
      } else if (tab === 'draw') {
        const dataUrl = drawRef.current?.toPngDataUrl();
        if (!dataUrl) {
          setError(t('signatures.errors.drawFirst', 'Please draw your signature first'));
          return;
        }
        await onSubmit({ source: 'drawn', payload: dataUrl });
      } else {
        if (!uploadDataUrl) {
          setError(t('signatures.errors.uploadFirst', 'Please upload an image first'));
          return;
        }
        await onSubmit({ source: 'uploaded', payload: uploadDataUrl });
      }
    } catch (e) {
      setError((e as Error).message || t('signatures.errors.submit', 'Could not submit signature'));
    }
  }, [tab, profileDataUrl, uploadDataUrl, onSubmit, t]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title || t('signatures.dialog.title', 'Sign to approve')}</DialogTitle>
          <DialogDescription>
            {description ||
              t(
                'signatures.dialog.description',
                'Apply your signature before the field fix moves to the next step.',
              )}
            {approverLabel ? <span className="ml-1 font-medium">{approverLabel}</span> : null}
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="w-full">
          <TabsList className="grid grid-cols-3">
            <TabsTrigger value="profile" disabled={!profileDataUrl}>
              <UserCheck className="mr-1.5 h-4 w-4" />
              {t('signatures.tabs.profile', 'Use profile')}
            </TabsTrigger>
            <TabsTrigger value="draw">
              <PenLine className="mr-1.5 h-4 w-4" />
              {t('signatures.tabs.draw', 'Draw')}
            </TabsTrigger>
            <TabsTrigger value="upload">
              <Upload className="mr-1.5 h-4 w-4" />
              {t('signatures.tabs.upload', 'Upload')}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="profile" className="mt-4">
            {profileLoading ? (
              <div className="flex items-center justify-center rounded-md border border-slate-200 bg-slate-50 p-6 text-sm text-slate-500">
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
                <p className="mt-2 text-center text-xs text-slate-500">
                  {t('signatures.profile.helper', 'This is the signature stored on your profile.')}
                </p>
              </div>
            ) : (
              <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
                {t(
                  'signatures.profile.empty',
                  'No profile signature found. Set one up in your profile or draw/upload a one-off below.',
                )}
              </div>
            )}
          </TabsContent>

          <TabsContent value="draw" className="mt-4">
            <SignatureCanvas ref={drawRef} onChange={setDrawHasInk} />
            {!drawHasInk ? (
              <p className="mt-2 text-xs text-slate-500">
                {t('signatures.draw.helper', 'Draw your signature in the box above.')}
              </p>
            ) : null}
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
            ) : (
              <p className="mt-3 text-xs text-slate-500">
                {t('signatures.upload.helper', 'PNG, JPG, or WEBP up to 2 MB.')}
              </p>
            )}
          </TabsContent>
        </Tabs>

        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}

        <DialogFooter className="mt-4">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button onClick={handleSubmit} disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                {t('signatures.dialog.submitting', 'Signing…')}
              </>
            ) : (
              t('signatures.dialog.submit', 'Sign & approve')
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
