'use client';

import { useCallback, useEffect, useState } from 'react';
import { Calculator, Download, Lock, Unlock } from 'lucide-react';
import { Sidebar } from '@/components/Sidebar';
import { apiFetch, downloadProtectedFile } from '@/lib/api';

interface CashRegister {
  id: string;
  code: string;
  name: string;
}

interface CashSession {
  id: string;
  status: 'OPEN' | 'CLOSED';
  openedAt: string;
  closedAt: string | null;
  openingCashBs: string;
  openingCashUsd: string;
  expectedCashBs: number;
  expectedCashUsd: number;
  expectedPosBs: number;
  expectedPagoMovilBs: number;
  expectedTransferBs: number;
  expectedZelleUsd: number;
  differenceBs: string | null;
  differenceUsd: string | null;
  cashRegister: CashRegister;
  user: { fullName: string };
}

export default function CashRegisterPage() {
  const [registers, setRegisters] = useState<CashRegister[]>([]);
  const [activeSession, setActiveSession] = useState<CashSession | null>(null);
  const [sessions, setSessions] = useState<CashSession[]>([]);
  const [errorMsg, setErrorMsg] = useState('');

  const [openForm, setOpenForm] = useState({
    cashRegisterId: '',
    openingCashBs: '0',
    openingCashUsd: '0',
  });

  const [closeForm, setCloseForm] = useState({
    countedCashBs: '0',
    countedCashUsd: '0',
    countedPosBs: '0',
    countedPagoMovilBs: '0',
    countedTransferBs: '0',
    countedZelleUsd: '0',
    notes: '',
  });

  const loadData = useCallback(async () => {
    const [regs, active, hist] = await Promise.all([
      apiFetch<CashRegister[]>('/cash-register/registers'),
      apiFetch<CashSession | null>('/cash-register/sessions/active'),
      apiFetch<CashSession[]>('/cash-register/sessions'),
    ]);
    setRegisters(regs);
    if (regs.length > 0 && !openForm.cashRegisterId) {
      setOpenForm((prev) => ({ ...prev, cashRegisterId: regs[0].id }));
    }
    setActiveSession(active);
    setSessions(hist);
  }, [openForm.cashRegisterId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleOpen = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      await apiFetch('/cash-register/sessions/open', {
        method: 'POST',
        body: JSON.stringify({
          cashRegisterId: openForm.cashRegisterId,
          openingCashBs: Number(openForm.openingCashBs) || 0,
          openingCashUsd: Number(openForm.openingCashUsd) || 0,
        }),
      });
      loadData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al abrir caja');
    }
  };

  const handleClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    setErrorMsg('');
    try {
      await apiFetch(`/cash-register/sessions/${activeSession.id}/close`, {
        method: 'POST',
        body: JSON.stringify({
          countedCashBs: Number(closeForm.countedCashBs) || 0,
          countedCashUsd: Number(closeForm.countedCashUsd) || 0,
          countedPosBs: Number(closeForm.countedPosBs) || 0,
          countedPagoMovilBs: Number(closeForm.countedPagoMovilBs) || 0,
          countedTransferBs: Number(closeForm.countedTransferBs) || 0,
          countedZelleUsd: Number(closeForm.countedZelleUsd) || 0,
          notes: closeForm.notes,
        }),
      });
      loadData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al cerrar caja');
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar />
      <main className="flex-1 p-6 space-y-6 overflow-x-auto">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Control y Cierre de Caja</h1>
          <p className="text-sm text-slate-500">
            Apertura, arqueo multimoneda por turno y generación de reporte PDF.
          </p>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {errorMsg}
          </div>
        )}

        {!activeSession ? (
          <form
            onSubmit={handleOpen}
            className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm max-w-lg space-y-4"
          >
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <Unlock className="w-5 h-5 text-emerald-600" />
              Abrir Turno de Caja
            </div>
            <select
              value={openForm.cashRegisterId}
              onChange={(e) => setOpenForm({ ...openForm, cashRegisterId: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              {registers.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} — {r.name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Fondo Inicial Bs.</label>
                <input
                  type="number"
                  step="0.01"
                  value={openForm.openingCashBs}
                  onChange={(e) => setOpenForm({ ...openForm, openingCashBs: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Fondo Inicial USD</label>
                <input
                  type="number"
                  step="0.01"
                  value={openForm.openingCashUsd}
                  onChange={(e) => setOpenForm({ ...openForm, openingCashUsd: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg text-sm"
            >
              Abrir Caja
            </button>
          </form>
        ) : (
          <form
            onSubmit={handleClose}
            className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <Calculator className="w-5 h-5 text-amber-500" />
                Caja Abierta: {activeSession.cashRegister.name}
              </div>
              <span className="text-xs text-slate-500">
                Apertura: {new Date(activeSession.openedAt).toLocaleString()}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              {[
                { label: 'Efectivo Bs.', exp: activeSession.expectedCashBs, key: 'countedCashBs', prefix: 'Bs. ' },
                { label: 'Punto de Venta Bs.', exp: activeSession.expectedPosBs, key: 'countedPosBs', prefix: 'Bs. ' },
                { label: 'Pago Móvil Bs.', exp: activeSession.expectedPagoMovilBs, key: 'countedPagoMovilBs', prefix: 'Bs. ' },
                { label: 'Transferencias Bs.', exp: activeSession.expectedTransferBs, key: 'countedTransferBs', prefix: 'Bs. ' },
                { label: 'Efectivo USD', exp: activeSession.expectedCashUsd, key: 'countedCashUsd', prefix: '$' },
                { label: 'Zelle USD', exp: activeSession.expectedZelleUsd, key: 'countedZelleUsd', prefix: '$' },
              ].map((item) => (
                <div key={item.key} className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-600">{item.label}</div>
                  <div className="text-xs text-slate-500">
                    Sistema: <strong className="font-mono">{item.prefix}{Number(item.exp).toFixed(2)}</strong>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Contado físico"
                    value={closeForm[item.key as keyof typeof closeForm]}
                    onChange={(e) =>
                      setCloseForm({ ...closeForm, [item.key]: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono bg-white"
                  />
                </div>
              ))}
            </div>

            <input
              placeholder="Observaciones del cierre..."
              value={closeForm.notes}
              onChange={(e) => setCloseForm({ ...closeForm, notes: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />

            <button
              type="submit"
              className="flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg text-sm"
            >
              <Lock className="w-4 h-4" />
              Cerrar Turno y Calcular Diferencias
            </button>
          </form>
        )}

        {/* Historial de Cierres */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
          <div className="p-4 border-b border-slate-200 font-semibold text-slate-900">
            Historial de Turnos
          </div>
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Caja</th>
                <th className="px-4 py-3">Cajero</th>
                <th className="px-4 py-3">Apertura</th>
                <th className="px-4 py-3">Cierre</th>
                <th className="px-4 py-3 text-right">Dif. Bs.</th>
                <th className="px-4 py-3 text-right">Dif. USD</th>
                <th className="px-4 py-3 text-right">Reporte</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sessions.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3 font-medium">{s.cashRegister.code}</td>
                  <td className="px-4 py-3">{s.user.fullName}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {new Date(s.openedAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {s.closedAt ? new Date(s.closedAt).toLocaleString() : 'ABIERTA'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono">
                    {s.differenceBs !== null ? `Bs. ${Number(s.differenceBs).toFixed(2)}` : '-'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono">
                    {s.differenceUsd !== null ? `$${Number(s.differenceUsd).toFixed(2)}` : '-'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() =>
                        downloadProtectedFile(
                          `/cash-register/sessions/${s.id}/pdf`,
                          `cierre_caja_${s.id.slice(0, 8)}.pdf`,
                        )
                      }
                      className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline font-medium"
                    >
                      <Download className="w-3.5 h-3.5" />
                      PDF
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
