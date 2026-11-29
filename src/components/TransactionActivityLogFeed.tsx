import React, { useMemo, useState } from 'react';
import {
  Clock,
  Search,
  ArrowRight,
  CheckCircle2,
  Edit3,
  AlertTriangle,
  Banknote,
  FilePlus2,
  Trash2,
} from 'lucide-react';
import { TransactionActivityAction, TransactionActivityLogEntry } from '../types/pos';

const ACTION_META: Record<
  TransactionActivityAction,
  { label: string; toneClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  dibuat: {
    label: 'Dibuat',
    toneClass: 'text-teal-700',
    Icon: FilePlus2,
  },
  nominal_diubah: {
    label: 'Nominal Diubah',
    toneClass: 'text-amber-700',
    Icon: Banknote,
  },
  status_diubah: {
    label: 'Status Diubah',
    toneClass: 'text-blue-700',
    Icon: CheckCircle2,
  },
  pembayaran_hutang: {
    label: 'Pelunasan Kasbon',
    toneClass: 'text-emerald-700',
    Icon: CheckCircle2,
  },
  data_diubah: {
    label: 'Data Diubah',
    toneClass: 'text-slate-700',
    Icon: Edit3,
  },
  dibatalkan: {
    label: 'Dibatalkan',
    toneClass: 'text-rose-700',
    Icon: Trash2,
  },
};

interface TransactionTimelineListProps {
  logs: TransactionActivityLogEntry[];
  fallbackCreatedDate?: string;
  fallbackSummary?: string;
}

export const TransactionTimelineList: React.FC<TransactionTimelineListProps> = ({
  logs,
  fallbackCreatedDate,
  fallbackSummary,
}) => {
  const ordered = useMemo(() => {
    if (!logs || logs.length === 0) return [];
    return [...logs].sort((a, b) => b.isoTimestamp.localeCompare(a.isoTimestamp));
  }, [logs]);

  if (ordered.length === 0) {
    return (
      <div className="border border-slate-200 rounded-xl bg-slate-50 p-3 text-xs space-y-1">
        <div className="flex items-center justify-between text-slate-700 font-semibold">
          <span>Transaksi Awal Tercatat</span>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
            {fallbackCreatedDate || '-'}
          </span>
        </div>
        {fallbackSummary && <p className="text-[11px] text-slate-500">{fallbackSummary}</p>}
        <p className="text-[11px] text-slate-400">
          Perubahan status atau nominal berikutnya akan terekam otomatis di sini.
        </p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white overflow-hidden">
      {ordered.map((entry) => {
        const meta = ACTION_META[entry.action] || ACTION_META.data_diubah;
        const Icon = meta.Icon;
        return (
          <div key={entry.id} className="p-3 space-y-1.5 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Icon className={`w-3.5 h-3.5 shrink-0 ${meta.toneClass}`} />
                <span className={`font-bold truncate ${meta.toneClass}`}>{entry.title}</span>
              </div>
              <span className="font-mono text-[10.5px] text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                {entry.timestamp}
              </span>
            </div>

            <p className="text-[11.5px] text-slate-700 leading-relaxed">{entry.summary}</p>

            {entry.changes && entry.changes.length > 0 && (
              <div className="pt-1 space-y-1 border-t border-slate-100">
                {entry.changes.map((chg, idx) => (
                  <div
                    key={`${entry.id}-chg-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px]"
                  >
                    <span className="text-slate-500 font-medium">{chg.label}</span>
                    <span className="font-mono tabular-nums flex items-center gap-1.5 text-slate-800">
                      <span className="text-slate-400">{chg.before}</span>
                      <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="font-bold text-slate-900">{chg.after}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="text-[10.5px] text-slate-400 flex items-center gap-1.5">
              <span>{meta.label}</span>
              <span aria-hidden="true">·</span>
              <span>Oleh {entry.actor}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{entry.refNo}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface BackgroundActivityFeedPanelProps {
  logs: TransactionActivityLogEntry[];
  domain: 'ppob' | 'atm_mini';
  onSelectTxId?: (txId: string) => void;
  compact?: boolean;
}

export const BackgroundActivityFeedPanel: React.FC<BackgroundActivityFeedPanelProps> = ({
  logs,
  domain,
  onSelectTxId,
  compact = false,
}) => {
  const [filterAction, setFilterAction] = useState<'all' | 'nominal' | 'status' | 'settlement'>('all');
  const [query, setQuery] = useState('');

  const domainLogs = useMemo(() => {
    return logs.filter((l) => l.domain === domain);
  }, [logs, domain]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return domainLogs.filter((l) => {
      if (filterAction === 'nominal' && l.action !== 'nominal_diubah') return false;
      if (filterAction === 'status' && l.action !== 'status_diubah') return false;
      if (
        filterAction === 'settlement' &&
        l.action !== 'pembayaran_hutang' &&
        l.action !== 'dibatalkan'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        l.refNo.toLowerCase().includes(q) ||
        l.title.toLowerCase().includes(q) ||
        l.summary.toLowerCase().includes(q) ||
        l.actor.toLowerCase().includes(q)
      );
    });
  }, [domainLogs, filterAction, query]);

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {[
            { id: 'all', label: `Semua (${domainLogs.length})` },
            { id: 'nominal', label: 'Nominal' },
            { id: 'status', label: 'Status' },
            { id: 'settlement', label: 'Kasbon & Batal' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterAction(tab.id as any)}
              className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md transition whitespace-nowrap shrink-0 cursor-pointer ${
                filterAction === tab.id
                  ? 'bg-white text-slate-900 shadow-2xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 sm:max-w-[240px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari ref, nominal, kasir..."
            className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="border border-slate-200 rounded-xl bg-white p-6 text-center space-y-1.5">
          <Clock className="w-7 h-7 text-slate-300 mx-auto" />
          <p className="text-xs font-semibold text-slate-700">
            {domainLogs.length === 0
              ? 'Belum ada log aktivitas tercatat'
              : 'Tidak ada log yang sesuai filter'}
          </p>
          <p className="text-[11px] text-slate-500">
            Setiap transaksi baru, perubahan nominal, perubahan status, atau pelunasan kasbon akan
            tercatat otomatis di latar belakang.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
          {filtered.map((entry) => {
            const meta = ACTION_META[entry.action] || ACTION_META.data_diubah;
            const Icon = meta.Icon;
            return (
              <div
                key={entry.id}
                className={`${compact ? 'p-3' : 'p-3.5'} hover:bg-slate-50/80 transition space-y-1.5 text-xs`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${meta.toneClass}`} />
                    <span className={`font-bold truncate ${meta.toneClass}`}>{entry.title}</span>
                  </div>
                  <span className="font-mono text-[10.5px] text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                    {entry.timestamp}
                  </span>
                </div>

                <p className="text-[11.5px] text-slate-700 leading-snug">{entry.summary}</p>

                {entry.changes && entry.changes.length > 0 && (
                  <div className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5 text-[11px]">
                    {entry.changes.map((c, idx) => (
                      <div key={`${entry.id}-c-${idx}`} className="flex items-center gap-1 font-mono tabular-nums">
                        <span className="text-slate-500 font-sans">{c.label}:</span>
                        <span className="text-slate-400">{c.before}</span>
                        <ArrowRight className="w-3 h-3 text-slate-400" />
                        <span className="font-bold text-slate-900">{c.after}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1 text-[10.5px] text-slate-500">
                  <div className="flex items-center gap-1.5 min-w-0 truncate">
                    <span className="font-mono font-semibold text-slate-700">{entry.refNo}</span>
                    <span aria-hidden="true">·</span>
                    <span>{meta.label}</span>
                    <span aria-hidden="true">·</span>
                    <span>Oleh {entry.actor}</span>
                  </div>
                  {onSelectTxId && entry.action !== 'dibatalkan' && (
                    <button
                      type="button"
                      onClick={() => onSelectTxId(entry.txId)}
                      className="text-teal-700 hover:text-teal-900 font-bold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Lihat Transaksi →
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {domainLogs.length > 0 && (
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 px-1">
          <AlertTriangle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span>
            Log direkam otomatis setiap ada pembuatan, edit nominal/status, pelunasan kasbon, atau
            pembatalan.
          </span>
        </div>
      )}
    </div>
  );
};
