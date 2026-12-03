'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Package,
  ShoppingCart,
  FileText,
  Calculator,
  BarChart3,
  MessageSquare,
  Bot,
  Users,
  RefreshCw,
  LogOut,
  Check,
  X,
} from 'lucide-react';
import { io } from 'socket.io-client';
import { apiFetch, clearToken, SOCKET_URL } from '@/lib/api';

interface ExchangeRate {
  rate: string;
  source: string;
  effectiveDate: string;
}

interface RateSourceOption {
  source: 'BCV' | 'PARALELO' | 'EUR_BCV';
  label: string;
  rate: number | null;
  updatedAt: string | null;
}

interface SourcesOverview {
  active: ExchangeRate | null;
  sources: RateSourceOption[];
  lastSyncAt: string | null;
  autoSyncIntervalMinutes: number;
}

const SOURCE_LABELS: Record<string, string> = {
  BCV: 'USD BCV',
  PARALELO: 'Paralelo',
  EUR_BCV: 'EUR BCV',
  MANUAL: 'Manual',
};

const navItems = [
  { href: '/inventory', label: 'Inventario & Excel', icon: Package, active: true },
  { href: '/customers', label: 'Clientes & Excel', icon: Users, active: true },
  { href: '/pos', label: 'Punto de Venta', icon: ShoppingCart, active: true },
  { href: '/quotes', label: 'Cotizaciones', icon: FileText, active: true },
  { href: '/cash-register', label: 'Cierre de Caja', icon: Calculator, active: true },
  { href: '/reports', label: 'Libro SENIAT & P&L', icon: BarChart3, active: true },
  { href: '/whatsapp', label: 'WhatsApp', icon: MessageSquare, active: true },
  { href: '/faq', label: 'FAQ Semiautomático', icon: Bot, active: true },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [rateData, setRateData] = useState<ExchangeRate | null>(null);
  const [rateSources, setRateSources] = useState<RateSourceOption[]>([]);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [editingRate, setEditingRate] = useState(false);
  const [rateInput, setRateInput] = useState('');
  const [savingRate, setSavingRate] = useState(false);
  const [syncingRate, setSyncingRate] = useState(false);

  const applyOverview = (overview: SourcesOverview) => {
    if (overview.active) {
      setRateData(overview.active);
      setRateInput(Number(overview.active.rate).toFixed(2));
    }
    setRateSources(overview.sources || []);
    setLastSyncAt(overview.lastSyncAt);
  };

  const loadRate = async () => {
    try {
      const overview = await apiFetch<SourcesOverview>('/exchange-rate/sources');
      applyOverview(overview);
    } catch {
      try {
        const data = await apiFetch<ExchangeRate>('/exchange-rate/active');
        setRateData(data);
        setRateInput(Number(data.rate).toFixed(2));
      } catch {
        // Silencio si no autenticado aún
      }
    }
  };

  useEffect(() => {
    loadRate();
    const socket = io(SOCKET_URL);
    socket.on('exchange-rate:updated', (payload: ExchangeRate) => {
      setRateData(payload);
      setRateInput(Number(payload.rate).toFixed(2));
    });
    return () => {
      socket.disconnect();
    };
  }, []);

  const handleSaveRate = async () => {
    const numeric = Number(rateInput);
    if (!numeric || numeric <= 0) return;
    setSavingRate(true);
    try {
      const updated = await apiFetch<ExchangeRate>('/exchange-rate', {
        method: 'POST',
        body: JSON.stringify({ rate: numeric, source: 'MANUAL' }),
      });
      setRateData(updated);
      setEditingRate(false);
    } finally {
      setSavingRate(false);
    }
  };

  const handleSyncRates = async () => {
    setSyncingRate(true);
    try {
      const overview = await apiFetch<SourcesOverview>('/exchange-rate/sync', {
        method: 'POST',
      });
      applyOverview(overview);
    } finally {
      setSyncingRate(false);
    }
  };

  const handleSelectSource = async (source: 'BCV' | 'PARALELO' | 'EUR_BCV') => {
    setSavingRate(true);
    try {
      const overview = await apiFetch<SourcesOverview>('/exchange-rate/select-source', {
        method: 'POST',
        body: JSON.stringify({ source }),
      });
      applyOverview(overview);
      setEditingRate(false);
    } finally {
      setSavingRate(false);
    }
  };

  const handleLogout = () => {
    clearToken();
    router.push('/login');
  };

  return (
    <aside className="w-64 bg-slate-900 text-slate-100 flex flex-col min-h-screen shrink-0">
      <div className="p-5 border-b border-slate-800">
        <div className="text-lg font-bold tracking-tight text-amber-400">NEXORASHOP</div>
        <div className="text-xs text-slate-400 mt-0.5">Ferreelectric El Bosque</div>
      </div>

      {/* Widget Tasa Activa y Selector */}
      <div className="mx-3 mt-4 p-3 rounded-lg bg-slate-800 border border-slate-700">
        <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
          <div className="flex items-center gap-1.5">
            <span>Tasa Activa</span>
            {rateData?.source && (
              <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-amber-500/20 text-amber-300">
                {SOURCE_LABELS[rateData.source] || rateData.source}
              </span>
            )}
          </div>
          <button
            onClick={handleSyncRates}
            disabled={syncingRate}
            title="Sincronizar tasas automáticamente ahora"
            className="p-1 rounded hover:bg-slate-700 text-amber-400 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingRate ? 'animate-spin' : ''}`} />
          </button>
        </div>
        {editingRate ? (
          <div className="flex items-center gap-1.5 mt-1">
            <input
              type="number"
              step="0.01"
              value={rateInput}
              onChange={(e) => setRateInput(e.target.value)}
              className="w-full px-2 py-1 text-sm bg-slate-900 border border-slate-600 rounded text-white focus:outline-none focus:border-amber-400"
            />
            <button
              onClick={handleSaveRate}
              disabled={savingRate}
              className="p-1.5 bg-emerald-600 hover:bg-emerald-500 rounded text-white"
              title="Guardar tasa manual"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setEditingRate(false)}
              className="p-1.5 bg-slate-700 hover:bg-slate-600 rounded text-slate-300"
              title="Cancelar"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="flex items-baseline justify-between">
            <span className="text-xl font-bold text-white">
              {rateData ? `Bs. ${Number(rateData.rate).toFixed(2)}` : 'Cargando...'}
            </span>
            <button
              onClick={() => setEditingRate(true)}
              className="text-xs text-amber-400 hover:text-amber-300 underline"
            >
              Manual
            </button>
          </div>
        )}

        {rateSources.length > 0 && (
          <div className="mt-2.5 pt-2 border-t border-slate-700/80 space-y-1">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">
              Trabajar con:
            </div>
            <div className="grid grid-cols-3 gap-1">
              {rateSources.map((opt) => {
                const isSelected = rateData?.source === opt.source;
                return (
                  <button
                    key={opt.source}
                    type="button"
                    disabled={savingRate || !opt.rate}
                    onClick={() => handleSelectSource(opt.source)}
                    className={`px-1.5 py-1 rounded text-left transition border ${
                      isSelected
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-slate-900/60 border-slate-700 text-slate-300 hover:border-slate-500'
                    } disabled:opacity-40`}
                    title={`Usar ${opt.label}`}
                  >
                    <div className="text-[10px] font-semibold truncate">{opt.label}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {opt.rate ? opt.rate.toFixed(2) : '—'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-1.5 text-[10px] text-slate-500 flex items-center justify-between">
          <span>Auto-sync 30m</span>
          {lastSyncAt && (
            <span>
              {new Date(lastSyncAt).toLocaleTimeString('es-VE', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          )}
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isCurrent = pathname.startsWith(item.href);
          if (!item.active) {
            return (
              <div
                key={item.href}
                className="flex items-center justify-between px-3 py-2.5 rounded-lg text-sm text-slate-500 cursor-not-allowed"
                title="Próximo módulo en Paso 3"
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </span>
                <span className="text-[10px] uppercase bg-slate-800 px-1.5 py-0.5 rounded">
                  Pronto
                </span>
              </div>
            );
          }

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                isCurrent
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-800">
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-slate-400 hover:bg-slate-800 hover:text-white transition"
        >
          <LogOut className="w-4 h-4" />
          Cerrar Sesión
        </button>
      </div>
    </aside>
  );
}
