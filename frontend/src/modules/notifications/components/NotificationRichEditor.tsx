import React, { useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

interface NotificationRichEditorProps {
  /** Controlled HTML body */
  initialHtml?: string;
  onHtmlChange: (html: string) => void;
  /** Increment when opening the modal or switching tabs to reset dirty state */
  editorKey?: string | number;
}

const runCmd = (command: string, value?: string) => {
  try {
    document.execCommand(command, false, value);
  } catch {
    /* ignore */
  }
};

const NotificationRichEditor: React.FC<NotificationRichEditorProps> = ({
  initialHtml = '',
  onHtmlChange,
  editorKey = 0,
}) => {
  const { t } = useTranslation();
  const editorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (el.innerHTML !== (initialHtml || '')) {
      el.innerHTML = initialHtml || '';
    }
  }, [initialHtml, editorKey]);

  const sync = () => {
    const el = editorRef.current;
    if (el) onHtmlChange(el.innerHTML);
  };

  return (
    <div className="notification-rich-editor">
      <div className="notification-rich-toolbar" role="toolbar" aria-label="Formatting">
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => runCmd('bold')}>
          <strong>B</strong>
        </button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => runCmd('italic')}>
          <em>I</em>
        </button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => runCmd('underline')}>
          <u>U</u>
        </button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => runCmd('strikeThrough')}>
          <s>S</s>
        </button>
        <span className="notification-rich-toolbar-sep" />
        <select
          className="notification-rich-size"
          defaultValue="3"
          onChange={(e) => runCmd('fontSize', e.target.value)}
          aria-label={t('notifications.richEditor.fontSize')}
        >
          <option value="1">{t('notifications.richEditor.size')}</option>
          <option value="2">{t('notifications.richEditor.small')}</option>
          <option value="3">{t('notifications.richEditor.normal')}</option>
          <option value="4">{t('notifications.richEditor.large')}</option>
          <option value="5">{t('notifications.richEditor.larger')}</option>
        </select>
        <span className="notification-rich-toolbar-sep" />
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => runCmd('insertUnorderedList')}>
          {t('notifications.richEditor.bulletList')}
        </button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => runCmd('insertOrderedList')}>
          {t('notifications.richEditor.orderedList')}
        </button>
        <span className="notification-rich-toolbar-sep" />
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => runCmd('justifyLeft')}>
          L
        </button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => runCmd('justifyCenter')}>
          C
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const url = typeof window !== 'undefined' ? window.prompt(t('notifications.richEditor.urlPrompt')) : '';
            if (url) runCmd('createLink', url);
          }}
        >
          {t('notifications.richEditor.link')}
        </button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => runCmd('undo')}>
          {t('notifications.richEditor.undo')}
        </button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => runCmd('redo')}>
          {t('notifications.richEditor.redo')}
        </button>
      </div>
      <div
        ref={editorRef}
        className="notification-rich-editable"
        contentEditable
        role="textbox"
        aria-multiline
        suppressContentEditableWarning
        data-placeholder={t('notifications.richEditor.placeholder')}
        onInput={sync}
        onBlur={sync}
      />
    </div>
  );
};

export default NotificationRichEditor;
