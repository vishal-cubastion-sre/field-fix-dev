import CsvImporter from './CsvImporter';

const D2S_COLUMNS = [
  'cl',
  'sold_to_code',
  'customer_name',
  'kit_part_number',
  'possible_order_qty',
  'orders_created_qty',
  'allocated_qty',
  'total_shipment_qty',
  'recall_qty',
  'dealer_stock_qty',
  'changed_on',
  'changed_by',
  'ingested_at',
  'source',
];

export default function D2sCsvLoader({ canMutate }: { canMutate: boolean }) {
  return (
    <div className="flex flex-col gap-4 px-2">
      <div className="rounded border border-gray-200 bg-white p-4">
        <h2 className="mb-1 text-base font-semibold text-gray-900">D2S CSV import</h2>
        <p className="mb-2 text-sm text-gray-600">
          Manual loader for <code className="font-mono text-xs">d2s_parts_allocations</code>: one row
          per kit-part × sold-to with Possible Order / Orders Created / Allocated / Total Shipment /
          Recall / Dealer Stock quantities. Re-imports upsert on{' '}
          <code className="font-mono text-xs">(kit_part_number, sold_to_code)</code> so the same file
          can be loaded twice safely.
        </p>
        <p className="text-xs text-gray-500">
          Joined with <code className="font-mono">sold_to_country_map</code> at query time to slice
          the dashboard data by country.
        </p>
      </div>

      <CsvImporter
        canMutate={canMutate}
        lockedTable="d2s_parts_allocations"
        columnTemplate={D2S_COLUMNS}
        heading="D2S · Parts allocations"
        description={
          'Upload a CSV for d2s_parts_allocations. The server-side preview validates each row ' +
          "against the table's schema and reports any rows that fail type coercion before commit."
        }
      />
    </div>
  );
}
