import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw, CheckCircle2, XCircle, ChevronRight } from 'lucide-react';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '../ui/sheet';
import { api, type WscBucketRow } from '../../../lib/api';
import { useTranslation } from 'react-i18next';

export function WscBucketMasterPage() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<WscBucketRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drilldown, setDrilldown] = useState<WscBucketRow | null>(null);
  const [countries, setCountries] = useState<Array<{
    id: string;
    code: string;
    name: string;
    region_id: string | null;
    region_code: string | null;
    region_name: string | null;
  }>>([]);
  const [countriesLoading, setCountriesLoading] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.wscBuckets.list();
      setRows(list);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const handleToggleActive = useCallback(
    async (row: WscBucketRow) => {
      try {
        await api.wscBuckets.update(row.id, { active: !row.active });
        await reload();
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [reload],
  );

  const handleOpen = useCallback(async (row: WscBucketRow) => {
    setDrilldown(row);
    setCountriesLoading(true);
    try {
      const list = await api.wscBuckets.listCountries(row.id);
      setCountries(list);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCountriesLoading(false);
    }
  }, []);

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {t('wscBuckets.title', 'WSC Bucket Master')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {t(
              'wscBuckets.description',
              'WSC market buckets group countries for QM work order generation. Each bucket gets its own QM cover letter + work order.',
            )}
          </p>
        </div>
        <Button variant="outline" onClick={reload}>
          <RefreshCw className="mr-1.5 h-4 w-4" />
          {t('common.refresh', 'Refresh')}
        </Button>
      </div>

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('wscBuckets.listTitle', 'Buckets')}</CardTitle>
          <CardDescription>{rows.length} {t('common.rows', 'rows')}</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t('common.loading', 'Loading…')}
            </div>
          ) : rows.length === 0 ? (
            <p className="text-sm text-slate-500">{t('wscBuckets.empty', 'No buckets configured.')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">{t('wscBuckets.code', 'Code')}</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">{t('common.name', 'Name')}</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">{t('wscBuckets.countries', 'Countries')}</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">{t('common.active', 'Active')}</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-700">{t('templates.cols.actions', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/60">
                      <td className="px-3 py-2 font-mono text-xs text-slate-800">
                        <Badge variant="outline">{r.code}</Badge>
                      </td>
                      <td className="px-3 py-2 text-slate-700">{r.name}</td>
                      <td className="px-3 py-2 text-slate-600">{r.country_count}</td>
                      <td className="px-3 py-2">
                        {r.active ? (
                          <span className="inline-flex items-center text-emerald-700">
                            <CheckCircle2 className="mr-1 h-4 w-4" />
                            {t('common.active', 'Active')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center text-slate-500">
                            <XCircle className="mr-1 h-4 w-4" />
                            {t('common.inactive', 'Inactive')}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="inline-flex gap-1">
                          <Button variant="outline" size="sm" onClick={() => handleOpen(r)}>
                            <ChevronRight className="mr-1 h-3.5 w-3.5" />
                            {t('wscBuckets.openCountries', 'View countries')}
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => handleToggleActive(r)}>
                            {r.active ? t('templates.deactivate', 'Deactivate') : t('templates.activate', 'Activate')}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Sheet open={Boolean(drilldown)} onOpenChange={(open) => !open && setDrilldown(null)}>
        <SheetContent className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>
              {drilldown?.code} — {drilldown?.name}
            </SheetTitle>
            <SheetDescription>
              {t('wscBuckets.countriesDescription', 'Countries currently mapped to this bucket.')}
            </SheetDescription>
          </SheetHeader>
          <div className="mt-4">
            {countriesLoading ? (
              <div className="flex items-center text-sm text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {t('common.loading', 'Loading…')}
              </div>
            ) : countries.length === 0 ? (
              <p className="text-sm text-slate-500">{t('wscBuckets.noCountries', 'No countries mapped to this bucket yet.')}</p>
            ) : (
              <ul className="space-y-2">
                {countries.map((c) => (
                  <li key={c.id} className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2 text-sm">
                    <div>
                      <div className="font-medium text-slate-800">{c.name}</div>
                      <div className="text-xs text-slate-500">
                        {c.code}{c.region_code ? ` · ${c.region_code} — ${c.region_name}` : ''}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

export default WscBucketMasterPage;
