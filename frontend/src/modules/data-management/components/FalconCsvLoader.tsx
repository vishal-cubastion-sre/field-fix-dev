import { useMemo, useState } from 'react';
import CsvImporter from './CsvImporter';

type FalconTable =
  | 'falcon_work_orders'
  | 'falcon_work_order_costs'
  | 'falcon_fieldfixportal_claim_sync_stage';

interface TableSpec {
  key: FalconTable;
  label: string;
  blurb: string;
  columns: string[];
}

const TABLE_SPECS: TableSpec[] = [
  {
    key: 'falcon_work_orders',
    label: 'Work orders',
    blurb:
      'One row per Falcon work-order × VIN. Drives completion timing for the dashboards. ' +
      'cft_number is denormalised at ingest time; country_id is the FFP 2.0 UUID derived from sold-to.',
    columns: [
      'work_order_number',
      'vin',
      'kit_part_number',
      'cft_number',
      'sold_to_code',
      'country_id',
      'completion_date',
      'data_received_date',
      'status',
      'ingested_at',
      'source',
    ],
  },
  {
    key: 'falcon_work_order_costs',
    label: 'Work order costs',
    blurb:
      'One row per work order. Splits cost in JPY into Part, Labor, Non-OE, and Services buckets ' +
      '(matches the Excel J32 contract).',
    columns: [
      'work_order_number',
      'cost_part_jpy',
      'cost_labor_jpy',
      'cost_non_oe_jpy',
      'cost_services_jpy',
      'ingested_at',
      'source',
    ],
  },
  {
    key: 'falcon_fieldfixportal_claim_sync_stage',
    label: 'Claim sync stage',
    blurb:
      'Staging table for the legacy FieldFixPortal claim-sync feed. Columns mirror the legacy ' +
      'PascalCase CSV headers but stored as snake_case for the schema.',
    columns: [
      'distributor_code',
      'distributor_name',
      'vin',
      'field_fix_code',
      'claim_number',
      'overall_claim_status',
      'source_file',
      'source',
      'ingested_at',
    ],
  },
];

export default function FalconCsvLoader({ canMutate }: { canMutate: boolean }) {
  const [active, setActive] = useState<FalconTable>('falcon_work_orders');
  const spec = useMemo(() => TABLE_SPECS.find((s) => s.key === active)!, [active]);

  return (
    <div className="flex flex-col gap-4 px-2">
      <div className="rounded border border-gray-200 bg-white p-4">
        <h2 className="mb-1 text-base font-semibold text-gray-900">FALCON CSV import</h2>
        <p className="mb-3 text-sm text-gray-600">
          Manual loader for the three Falcon feed tables that power the budget-monitoring and
          parts-details dashboards. Pick a feed, upload its CSV, preview, then commit. Re-imports
          upsert on the table's natural key so it is safe to load the same file twice.
        </p>

        <div className="flex flex-wrap items-stretch gap-1 rounded border border-gray-200 bg-gray-50 p-1">
          {TABLE_SPECS.map((s) => {
            const isActive = s.key === active;
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => setActive(s.key)}
                className={`flex-1 min-w-[140px] rounded px-3 py-1.5 text-sm transition ${
                  isActive
                    ? 'bg-white font-medium text-[#d80c0c] shadow-sm'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>

        <div className="mt-3 rounded border border-gray-100 bg-gray-50/60 px-3 py-2 text-xs text-gray-700">
          <span className="mr-2 font-medium text-gray-900">{spec.label}</span>
          {spec.blurb}
        </div>
      </div>

      <CsvImporter
        key={spec.key}
        canMutate={canMutate}
        lockedTable={spec.key}
        columnTemplate={spec.columns}
        heading={`FALCON · ${spec.label}`}
        description={
          'Upload a CSV for the selected Falcon feed. The server-side preview validates each row ' +
          "against the table's schema and reports any rows that fail type coercion before commit."
        }
      />
    </div>
  );
}
