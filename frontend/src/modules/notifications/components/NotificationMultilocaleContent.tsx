import React, { useMemo, useState, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import NotificationRichEditor from './NotificationRichEditor';
import { api } from '../../../lib/api';

export type ContentLocaleCode = 'en' | 'de' | 'es' | 'it' | 'fr';

const OPTIONAL_LOCALES: { code: ContentLocaleCode }[] = [
  { code: 'de' },
  { code: 'es' },
  { code: 'it' },
  { code: 'fr' },
];

const emptyLocales = (): Record<ContentLocaleCode, string> => ({
  en: '',
  de: '',
  es: '',
  it: '',
  fr: '',
});

export interface NotificationMultilocaleContentProps {
  resetKey: number;
  value: Record<ContentLocaleCode, string>;
  onChange: (next: Record<ContentLocaleCode, string>) => void;
  optionalSelected: Set<ContentLocaleCode>;
  onOptionalSelectedChange: (next: Set<ContentLocaleCode>) => void;
}

const NotificationMultilocaleContent: React.FC<NotificationMultilocaleContentProps> = ({
  resetKey,
  value,
  onChange,
  optionalSelected,
  onOptionalSelectedChange,
}) => {
  const { t } = useTranslation();
  const [activeLocale, setActiveLocale] = useState<ContentLocaleCode>('en');
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);

  useEffect(() => {
    setActiveLocale('en');
    setTranslateError(null);
  }, [resetKey]);

  const tabs = useMemo(() => {
    const t: ContentLocaleCode[] = ['en'];
    OPTIONAL_LOCALES.forEach(({ code }) => {
      if (optionalSelected.has(code)) t.push(code);
    });
    return t;
  }, [optionalSelected]);

  const setHtmlFor = useCallback(
    (code: ContentLocaleCode, html: string) => {
      onChange({ ...value, [code]: html });
    },
    [onChange, value]
  );

  const toggleOptional = (code: ContentLocaleCode) => {
    const next = new Set(optionalSelected);
    if (next.has(code)) {
      next.delete(code);
      if (activeLocale === code) setActiveLocale('en');
    } else {
      next.add(code);
    }
    onOptionalSelectedChange(next);
  };

  const handleTranslate = async () => {
    const enHtml = value.en?.trim();
    if (!enHtml) {
      return;
    }
    const targets = OPTIONAL_LOCALES.filter(({ code }) => optionalSelected.has(code)).map(({ code }) => code);
    if (targets.length === 0) return;
    setTranslateError(null);
    setTranslating(true);
    try {
      const { translations } = await api.campaignNotifications.translateContent({
        html: value.en,
        from: 'en',
        targets,
      });
      const next = { ...value };
      for (const code of targets) {
        if (translations[code]) next[code] = translations[code];
      }
      onChange(next);
    } catch (e: any) {
      setTranslateError(e?.message || t('notifications.multilocale.translationFailed'));
    } finally {
      setTranslating(false);
    }
  };

  return (
    <div className="notification-multilocale">
      <label className="notification-required-label">
        {t('notifications.multilocale.languagesLabel')} <span className="notification-asterisk">*</span>
      </label>
      <p className="notification-multilocale-hint">
        {t('notifications.multilocale.hint')}
      </p>
      <div className="notification-multilocale-checkboxes">
        <span className="notification-multilocale-locked">{t('notifications.multilocale.englishDefault')}</span>
        {OPTIONAL_LOCALES.map(({ code }) => (
          <label key={code} className="notification-multilocale-check-label">
            <input
              type="checkbox"
              checked={optionalSelected.has(code)}
              onChange={() => toggleOptional(code)}
            />
            {t(`lang.${code}` as 'lang.en' | 'lang.de' | 'lang.es' | 'lang.it' | 'lang.fr')}
          </label>
        ))}
      </div>

      {optionalSelected.size > 0 && (
        <div className="notification-translate-row">
          {translateError && (
            <p className="notification-translate-error" role="alert">
              {translateError}
            </p>
          )}
          <button
            type="button"
            className="notification-btn-outline"
            disabled={translating || !value.en?.trim()}
            onClick={() => void handleTranslate()}
          >
            {translating ? t('notifications.create.translating') : t('notifications.multilocale.translateButton')}
          </button>
        </div>
      )}

      <div className="notification-locale-tabs" role="tablist">
        {tabs.map((code) => (
          <button
            key={code}
            type="button"
            role="tab"
            aria-selected={activeLocale === code}
            className={`notification-locale-tab ${activeLocale === code ? 'active' : ''}`}
            onClick={() => setActiveLocale(code)}
          >
            {t(`lang.${code}` as 'lang.en' | 'lang.de' | 'lang.es' | 'lang.it' | 'lang.fr')}
          </button>
        ))}
      </div>

      <NotificationRichEditor
        key={`${resetKey}-${activeLocale}`}
        editorKey={`${resetKey}-${activeLocale}`}
        initialHtml={value[activeLocale] || ''}
        onHtmlChange={(html) => setHtmlFor(activeLocale, html)}
      />
    </div>
  );
};

export { emptyLocales, OPTIONAL_LOCALES };
export default NotificationMultilocaleContent;
