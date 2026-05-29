import React, { useMemo, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import DOMPurify from 'dompurify';
import type { ContentLocaleCode } from './NotificationMultilocaleContent';

const ALL_LOCALES: ContentLocaleCode[] = ['en', 'de', 'es', 'it', 'fr'];

function htmlToPlainText(html: string): string {
  if (!html?.trim()) return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return (doc.body.textContent || '').trim();
}

function normalizeContentLocales(raw: unknown): Record<string, string> {
  if (raw == null) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, string>;
      }
    } catch {
      return {};
    }
    return {};
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, string>;
  }
  return {};
}

export interface NotificationContentLocaleViewerProps {
  contentLocales?: Record<string, string> | unknown;
  displayContentHtml?: string | null;
  resolvedContentLocale?: string | null;
}

const NotificationContentLocaleViewer: React.FC<NotificationContentLocaleViewerProps> = ({
  contentLocales: contentLocalesRaw,
  displayContentHtml,
  resolvedContentLocale,
}) => {
  const { t } = useTranslation();

  const contentLocales = useMemo(
    () => normalizeContentLocales(contentLocalesRaw),
    [contentLocalesRaw],
  );

  const localesWithContent = useMemo(
    () => ALL_LOCALES.filter((code) => htmlToPlainText(contentLocales[code] || '').length > 0),
    [contentLocales],
  );

  const defaultLocale = useMemo((): ContentLocaleCode => {
    const resolved = resolvedContentLocale?.toLowerCase().slice(0, 2);
    if (resolved && ALL_LOCALES.includes(resolved as ContentLocaleCode)) {
      return resolved as ContentLocaleCode;
    }
    if (localesWithContent.includes('en')) return 'en';
    if (localesWithContent.length > 0) return localesWithContent[0];
    return 'en';
  }, [resolvedContentLocale, localesWithContent]);

  const [activeLocale, setActiveLocale] = useState<ContentLocaleCode>(defaultLocale);

  useEffect(() => {
    setActiveLocale(defaultLocale);
  }, [defaultLocale, contentLocalesRaw]);

  const activeHtml = useMemo(() => {
    const fromLocale = contentLocales[activeLocale];
    if (htmlToPlainText(fromLocale || '').length > 0) return fromLocale!;
    if (activeLocale === defaultLocale && displayContentHtml?.trim()) return displayContentHtml;
    return '';
  }, [contentLocales, activeLocale, displayContentHtml, defaultLocale]);

  const hasAnyContent =
    localesWithContent.length > 0 || Boolean(displayContentHtml?.trim());

  if (!hasAnyContent) {
    return null;
  }

  const activeHasContent = htmlToPlainText(activeHtml).length > 0;

  return (
    <div className="notification-detail-content-block">
      <div className="notification-detail-content-header">
        <h2 className="notification-detail-section-title m-0">{t('notifications.detail.contentTitle')}</h2>
        <div
          className="notification-content-locale-switcher"
          role="tablist"
          aria-label={t('notifications.detail.contentLanguage')}
        >
          {ALL_LOCALES.map((code) => {
            const filled = htmlToPlainText(contentLocales[code] || '').length > 0;
            return (
              <button
                key={code}
                type="button"
                role="tab"
                aria-selected={activeLocale === code}
                className={`notification-content-locale-btn${activeLocale === code ? ' notification-content-locale-btn--active' : ''}${!filled ? ' notification-content-locale-btn--empty' : ''}`}
                onClick={() => setActiveLocale(code)}
              >
                {t(`lang.${code}`)}
              </button>
            );
          })}
        </div>
      </div>
      <div className="notification-detail-content-surface">
        {activeHasContent ? (
          <div
            className="notification-detail-html-body"
            dangerouslySetInnerHTML={{
              __html: DOMPurify.sanitize(activeHtml, { USE_PROFILES: { html: true } }),
            }}
          />
        ) : (
          <p className="notification-detail-locale-empty m-0 text-sm text-slate-500">
            {t('notifications.detail.contentLocaleEmpty')}
          </p>
        )}
      </div>
    </div>
  );
};

export default NotificationContentLocaleViewer;
