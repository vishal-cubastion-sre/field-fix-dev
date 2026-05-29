import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../context/AuthContext';
import {
  UserManagementTabButton,
  UserManagementTabList,
} from '../../../app/components/layout';
import SchemaExplorer from '../components/SchemaExplorer';
import SchemaGraph from '../components/SchemaGraph';
import TableBrowser from '../components/TableBrowser';
import DemoLoader from '../components/DemoLoader';
import CsvImporter from '../components/CsvImporter';
import FalconCsvLoader from '../components/FalconCsvLoader';
import D2sCsvLoader from '../components/D2sCsvLoader';
import MigrationMapper from '../components/MigrationMapper';
import LegacyBrowser from '../components/LegacyBrowser';
import FFP1Importer from '../components/FFP1Importer';
import DataManagementErrorBoundary from '../components/ErrorBoundary';

type TabKey =
  | 'schema'
  | 'graph'
  | 'browse'
  | 'demo'
  | 'import'
  | 'falcon-csv'
  | 'd2s-csv'
  | 'mapper'
  | 'legacy'
  | 'ffp1';

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'schema', label: 'Schema explorer' },
  { key: 'graph', label: 'Schema graph' },
  { key: 'browse', label: 'Table browser' },
  { key: 'demo', label: 'Demo loader' },
  { key: 'import', label: 'CSV import' },
  { key: 'falcon-csv', label: 'FALCON CSV' },
  { key: 'd2s-csv', label: 'D2S CSV' },
  { key: 'mapper', label: 'Migration mapper' },
  { key: 'ffp1', label: 'FFP 1.0 importer' },
  { key: 'legacy', label: 'Legacy DB' },
];

export default function DataManagementPage() {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const canMutate = hasPermission('DATA_MIGRATION', 'full');

  const [tab, setTab] = useState<TabKey>('schema');
  const [browseTable, setBrowseTable] = useState<string | null>(null);
  const [focusedTable, setFocusedTable] = useState<string | null>(null);

  return (
    <div className="master-model-tab-content">
      <div className="px-1 pb-2 pt-1">
        <p className="mb-3 text-sm text-gray-600">
          Admin tools for inspecting the database, loading demo data, importing CSV feeds and running
          source → target migrations. Mutating actions require <strong>{t('common.fullAccess', { defaultValue: 'FULL' })}</strong> on
          the <code>DATA_MIGRATION</code> module; every write is audited.
          {!canMutate && (
            <span className="ml-2 rounded bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
              Read-only mode
            </span>
          )}
        </p>
      </div>

      <UserManagementTabList className="data-management-tabs">
        {TABS.map((tabDef) => (
          <UserManagementTabButton
            key={tabDef.key}
            active={tab === tabDef.key}
            onClick={() => setTab(tabDef.key)}
          >
            {tabDef.label}
          </UserManagementTabButton>
        ))}
      </UserManagementTabList>

      <div className="pb-6">
        <DataManagementErrorBoundary key={tab} label={`Failed to render the ${tab} tab.`}>
          {tab === 'schema' && (
            <SchemaExplorer
              focusedTable={focusedTable}
              onOpenInBrowser={(name) => {
                setBrowseTable(name);
                setTab('browse');
              }}
            />
          )}
          {tab === 'graph' && (
            <SchemaGraph
              onOpenBrowser={(name) => {
                setBrowseTable(name);
                setTab('browse');
              }}
              onOpenSchema={(name) => {
                setFocusedTable(name);
                setTab('schema');
              }}
            />
          )}
          {tab === 'browse' && <TableBrowser initialTable={browseTable} canEdit={canMutate} />}
          {tab === 'demo' && <DemoLoader canMutate={canMutate} />}
          {tab === 'import' && <CsvImporter canMutate={canMutate} />}
          {tab === 'falcon-csv' && <FalconCsvLoader canMutate={canMutate} />}
          {tab === 'd2s-csv' && <D2sCsvLoader canMutate={canMutate} />}
          {tab === 'mapper' && <MigrationMapper canMutate={canMutate} />}
          {tab === 'ffp1' && <FFP1Importer canMutate={canMutate} />}
          {tab === 'legacy' && <LegacyBrowser />}
        </DataManagementErrorBoundary>
      </div>
    </div>
  );
}
