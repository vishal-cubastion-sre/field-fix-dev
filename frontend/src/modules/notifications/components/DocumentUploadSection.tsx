import React, { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload } from 'lucide-react';

interface DocumentUploadSectionProps {
  documents: File[];
  onDocumentsChange: (files: File[]) => void;
  /** Matches Field Fix Portal notification modal styling */
  variant?: 'default' | 'notification';
}

const DocumentUploadSection: React.FC<DocumentUploadSectionProps> = ({
  documents,
  onDocumentsChange,
  variant = 'default',
}) => {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = (fileList: FileList) => {
    const newFiles = Array.from(fileList);
    onDocumentsChange([...documents, ...newFiles]);
  };

  const removeFile = (index: number) => {
    onDocumentsChange(documents.filter((_, i) => i !== index));
  };

  const isNotification = variant === 'notification';

  return (
    <div className={isNotification ? 'notification-document-upload-wrap' : undefined}>
      <label
        className={isNotification ? 'notification-required-label' : undefined}
        style={
          isNotification
            ? undefined
            : { display: 'block', marginBottom: '0.375rem', fontWeight: 500, fontSize: '0.875rem', color: '#374151' }
        }
      >
        {isNotification ? (
          <>
            {t('notifications.document.uploadLabel')} <span className="notification-asterisk">*</span>
          </>
        ) : (
          t('notifications.document.documents')
        )}
      </label>

      <div
        className={`upload-zone${isNotification ? ' upload-zone-notification' : ''}`}
        onClick={() => inputRef.current?.click()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files) handleFiles(e.dataTransfer.files);
        }}
        onDragOver={(e) => e.preventDefault()}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          style={{ display: 'none' }}
          onChange={(e) => {
            if (e.target.files) handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
        {isNotification && (
          <div className="upload-zone-notification-icon" aria-hidden>
            <Upload size={28} strokeWidth={1.75} />
          </div>
        )}
        <p className={isNotification ? 'upload-zone-notification-title' : undefined} style={isNotification ? undefined : { margin: 0, color: '#6b7280' }}>
          {isNotification ? t('notifications.document.uploadTitle') : t('notifications.document.dropDefault')}
        </p>
        <p
          className={isNotification ? 'upload-zone-notification-sub' : undefined}
          style={isNotification ? undefined : { margin: '0.25rem 0 0', fontSize: '0.75rem', color: '#9ca3af' }}
        >
          {isNotification ? t('notifications.document.formatNotification') : t('notifications.document.formatDefault')}
        </p>
      </div>

      {documents.length > 0 && (
        <ul className="uploaded-files-list">
          {documents.map((file, i) => (
            <li key={`${file.name}-${i}`}>
              <span>{file.name} ({(file.size / 1024).toFixed(1)} KB)</span>
              <button type="button" onClick={() => removeFile(i)}>&times;</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default DocumentUploadSection;
