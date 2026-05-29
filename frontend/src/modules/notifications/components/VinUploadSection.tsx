import React, { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import * as XLSX from 'xlsx';

interface VinUploadSectionProps {
  vinFile: File | null;
  onFileChange: (file: File | null) => void;
  vinCount: number;
  onVinCountChange: (count: number) => void;
}

const REQUIRED_COLUMNS = ['TYPE', 'VIN', 'Engine Type', 'Engine No', 'Production Date'];

const VinUploadSection: React.FC<VinUploadSectionProps> = ({
  vinFile,
  onFileChange,
  vinCount,
  onVinCountChange,
}) => {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = React.useState<string | null>(null);

  const handleFile = (file: File) => {
    setError(null);
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'xlsx' && ext !== 'xls') {
      setError(t('notifications.vin.errorWrongExt'));
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        if (!sheetName) {
          setError(t('notifications.vin.errorNoSheets'));
          return;
        }

        const sheet = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

        if (rows.length === 0) {
          setError(t('notifications.vin.errorEmpty'));
          return;
        }

        const headers = Object.keys(rows[0]);
        const missing = REQUIRED_COLUMNS.filter(
          (col) => !headers.some((h) => h.trim().toLowerCase() === col.toLowerCase())
        );

        if (missing.length > 0) {
          setError(t('notifications.vin.errorMissingCols', { cols: missing.join(', ') }));
          return;
        }

        const vinRows = rows.filter((r: any) => r['VIN'] || r['vin']);
        onVinCountChange(vinRows.length);
        onFileChange(file);
      } catch {
        setError(t('notifications.vin.errorParse'));
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  return (
    <div>
      <label style={{ display: 'block', marginBottom: '0.375rem', fontWeight: 500, fontSize: '0.875rem', color: '#374151' }}>
        {t('notifications.vin.label')}
      </label>

      <div
        className={`upload-zone ${vinFile ? 'has-file' : ''}`}
        onClick={() => inputRef.current?.click()}
        onDrop={handleDrop}
        onDragOver={(e) => e.preventDefault()}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.xls"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
          }}
        />
        {vinFile ? (
          <div>
            <p style={{ margin: 0, fontWeight: 500, color: '#059669' }}>{vinFile.name}</p>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.8125rem', color: '#6b7280' }}>
              {t('notifications.vin.clickReplace')}
            </p>
          </div>
        ) : (
          <div>
            <p style={{ margin: 0, color: '#6b7280' }}>{t('notifications.vin.dropHint')}</p>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.75rem', color: '#9ca3af' }}>
              {t('notifications.vin.requiredCols', { cols: REQUIRED_COLUMNS.join(', ') })}
            </p>
          </div>
        )}
      </div>

      {vinFile && vinCount > 0 && (
        <div className="vin-count-display">
          {vinCount} VIN{vinCount !== 1 ? 's' : ''} found in the uploaded file
        </div>
      )}

      {error && (
        <div style={{ marginTop: '0.5rem', padding: '0.5rem', background: '#fef2f2', color: '#dc2626', borderRadius: 4, fontSize: '0.8125rem' }}>
          {error}
        </div>
      )}

      {vinFile && (
        <button
          type="button"
          style={{ marginTop: '0.5rem', background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '0.8125rem' }}
          onClick={(e) => {
            e.stopPropagation();
            onFileChange(null);
            onVinCountChange(0);
            setError(null);
          }}
        >
          {t('notifications.vin.removeFile')}
        </button>
      )}
    </div>
  );
};

export default VinUploadSection;
