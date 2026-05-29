import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { NotificationRelease } from '../../../lib/api';

interface CascadeTimelineProps {
  status: string;
  releases: NotificationRelease[];
  /** Field Fix notifications start at CS (no QM stage). */
  fieldFixFlow?: boolean;
}

/** Level N means steps 0..N-1 are completed; step N is active (empty). Use 4 after full GD release so GD shows a check like prior steps. */
const STATUS_ORDER: Record<string, number> = {
  draft: 0,
  released_to_cs: 1,
  released_to_rc: 2,
  partially_released_to_gd: 3,
  released_to_gd: 4,
  completed: 4,
};

/** Same statuses as STATUS_ORDER but for CS→RO→GD only (no QM step). */
const STATUS_ORDER_FIELD_FIX: Record<string, number> = {
  draft: 0,
  released_to_cs: 1,
  released_to_rc: 2,
  partially_released_to_gd: 2,
  released_to_gd: 3,
  completed: 3,
};

function formatStepDate(d: string): string {
  try {
    const date = d.includes('T') ? parseISO(d) : new Date(d);
    if (Number.isNaN(date.getTime())) return '';
    return format(date, 'dd/MM/yyyy');
  } catch {
    return '';
  }
}

const CascadeTimeline: React.FC<CascadeTimelineProps> = ({ status, releases, fieldFixFlow = false }) => {
  const { t } = useTranslation();
  const STEPS = useMemo(
    () =>
      fieldFixFlow
        ? [
            { key: 'CS', label: t('notifications.timeline.csReview') },
            { key: 'RO', label: t('notifications.timeline.roReview') },
            { key: 'GD', label: t('notifications.timeline.gdReceived') },
          ]
        : [
            { key: 'QM', label: t('notifications.timeline.qmCreated') },
            { key: 'CS', label: t('notifications.timeline.csReview') },
            { key: 'RO', label: t('notifications.timeline.roReview') },
            { key: 'GD', label: t('notifications.timeline.gdReceived') },
          ],
    [t, fieldFixFlow]
  );
  const statusOrder = fieldFixFlow ? STATUS_ORDER_FIELD_FIX : STATUS_ORDER;
  const currentLevel = statusOrder[status] ?? 0;
  const lastStepIndex = STEPS.length - 1;
  const hasGdRelease = releases.some((r) => String(r.to_role).toUpperCase() === 'GD');

  const getStepState = (index: number): 'completed' | 'active' | 'pending' => {
    if (index < currentLevel) return 'completed';
    if (index === currentLevel) {
      // Partially to GD but at least one GD receipt exists — show GD as done like other steps
      if (index === lastStepIndex && status === 'partially_released_to_gd' && hasGdRelease) {
        return 'completed';
      }
      return 'active';
    }
    return 'pending';
  };

  return (
    <div className="cascade-timeline">
      {STEPS.map((step, idx) => {
        const state = getStepState(idx);
        const release = releases.find((r) => r.to_role === step.key);
        const dateStr = release ? formatStepDate(release.release_date) : '';

        return (
          <React.Fragment key={step.key}>
            {idx > 0 && (
              <div className={`cascade-connector ${idx <= currentLevel ? 'completed' : ''}`} />
            )}
            <div className={`cascade-step ${state}`}>
              <div className="step-circle" aria-hidden>
                {state === 'completed' ? (
                  <Check className="cascade-step-check" size={20} strokeWidth={2.5} />
                ) : null}
              </div>
              <div className="step-label">{step.label}</div>
              {dateStr ? (
                <div className="cascade-step-date">{dateStr}</div>
              ) : null}
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
};

export default CascadeTimeline;
