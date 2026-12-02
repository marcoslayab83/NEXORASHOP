'use client';

import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download, FileSpreadsheet, Plus } from 'lucide-react';
import { Sidebar } from '@/components/Sidebar';
import { apiFetch, downloadProtectedFile } from '@/lib/api';

interface SeniatRow {
  opNumber: number;
  date: string;
  type: string;
  controlNumber: string;
  invoiceNumber: string;
  ncNumber: string;
  affectedInvoice: string;
  customerName: string;
  rif: string;
  isSpecialTaxpayer: string;
  transactionType: string;
  totalWithVat: number;
  exemptSales: number;
  taxableBase: number;
  taxRatePct: number;
  vat: number;
  retainedVat: number;
  igtfCollected: number;
}

interface SeniatResponse {
  rows: SeniatRow[];
  summary: {
    ventasInternasAlicuotaGeneralBase: number;
    ventasInternasAlicuotaGeneralDebito: number;
    totalVentasYDebitosFiscalesBase: number;
    totalVentasYDebitosFiscalesDebito: number;
    totalVentasExentas: number;
    totalesGenerales: number;
    totalIvaRetenidoComprador: number;
    totalIgtfCobrado: number;
  };
}

interface IncomeStatement {
  grossSalesUsd: number;
  creditNotesUsd: number;
  netSalesUsd: number;
  costOfSalesUsd: number;
  grossProfitUsd: number;
  operatingExpensesUsd: number;
  netProfitUsd: number;
  expenses: Array<{
    id: string;
    description: string;
    category: string;
    amountUsd: string;
    expenseDate: string;
  }>;
}

export default function ReportsPage() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [tab, setTab] = useState<'seniat' | 'pnl'>('seniat');

  const [seniat, setSeniat] = useState<SeniatResponse | null>(null);
  const [pnl, setPnl] = useState<IncomeStatement | null>(null);

  const [expForm, setExpForm] = useState({
    description: '',
    category: 'Servicios',
    amountUsd: '',
  });

  const loadReports = useCallback(async () => {
    const [sRes, pRes] = await Promise.all([
      apiFetch<SeniatResponse>(`/reports/seniat-sales-book?year=${year}&month=${month}`),
      apiFetch<IncomeStatement>(`/reports/income-statement?year=${year}&month=${month}`),
    ]);
    setSeniat(sRes);
    setPnl(pRes);
  }, [year, month]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/reports/expenses', {
      method: 'POST',
      body: JSON.stringify({
        description: expForm.description,
        category: expForm.category,
        amountUsd: Number(expForm.amountUsd),
      }),
    });
    setExpForm({ description: '', category: 'Servicios', amountUsd: '' });
    loadReports();
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar />
      <main className="flex-1 p-6 space-y-6 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Reportes Fiscales SENIAT & Estado de Resultados
            </h1>
            <p className="text-sm text-slate-500">
              Libro de Ventas mensual oficial y rentabilidad neta de Ferreelectric El Bosque.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  Mes {String(m).padStart(2, '0')}
                </option>
              ))}
            </select>
            <input
              type="number"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="w-24 px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
            />
            <button
              onClick={() => setTab('seniat')}
              className={`px-4 py-2 rounded-lg text-sm font-medium ${
                tab === 'seniat' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200'
              }`}
            >
              Libro SENIAT
            </button>
            <button
              onClick={() => setTab('pnl')}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium ${
                tab === 'pnl' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              Estado de Resultados
            </button>
          </div>
        </div>

        {/* LIBRO DE VENTAS SENIAT */}
        {tab === 'seniat' && seniat && (
          <div className="space-y-4">
            <div className="flex justify-end gap-2">
              <button
                onClick={() =>
                  downloadProtectedFile(
                    `/reports/seniat-sales-book/excel?year=${year}&month=${month}`,
                    `libro_ventas_seniat_${year}_${month}.xlsx`,
                  )
                }
                className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-sm font-semibold"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Exportar Excel (.xlsx)
              </button>
              <button
                onClick={() =>
                  downloadProtectedFile(
                    `/reports/seniat-sales-book/pdf?year=${year}&month=${month}`,
                    `libro_ventas_seniat_${year}_${month}.pdf`,
                  )
                }
                className="flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-sm font-semibold"
              >
                <Download className="w-4 h-4" />
                Exportar PDF
              </button>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-900 text-white uppercase">
                  <tr>
                    <th className="px-3 py-2.5">Op.</th>
                    <th className="px-3 py-2.5">Fecha</th>
                    <th className="px-3 py-2.5">Tipo</th>
                    <th className="px-3 py-2.5">Control</th>
                    <th className="px-3 py-2.5">Factura</th>
                    <th className="px-3 py-2.5">NC</th>
                    <th className="px-3 py-2.5">Fact. Afec.</th>
                    <th className="px-3 py-2.5">Cliente</th>
                    <th className="px-3 py-2.5">RIF</th>
                    <th className="px-3 py-2.5">CE</th>
                    <th className="px-3 py-2.5">Trans.</th>
                    <th className="px-3 py-2.5 text-right">Total+IVA</th>
                    <th className="px-3 py-2.5 text-right">Exentas</th>
                    <th className="px-3 py-2.5 text-right">Base Imp.</th>
                    <th className="px-3 py-2.5 text-right">%</th>
                    <th className="px-3 py-2.5 text-right">IVA</th>
                    <th className="px-3 py-2.5 text-right">Retenido</th>
                    <th className="px-3 py-2.5 text-right">IGTF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {seniat.rows.length === 0 ? (
                    <tr>
                      <td colSpan={18} className="px-4 py-8 text-center text-slate-400">
                        Sin documentos fiscales emitidos en este período.
                      </td>
                    </tr>
                  ) : (
                    seniat.rows.map((r) => (
                      <tr key={r.opNumber} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono">{r.opNumber}</td>
                        <td className="px-3 py-2 font-mono">{r.date}</td>
                        <td className="px-3 py-2 font-bold">{r.type}</td>
                        <td className="px-3 py-2 font-mono">{r.controlNumber}</td>
                        <td className="px-3 py-2 font-mono">{r.invoiceNumber || '-'}</td>
                        <td className="px-3 py-2 font-mono">{r.ncNumber || '-'}</td>
                        <td className="px-3 py-2 font-mono">{r.affectedInvoice || '-'}</td>
                        <td className="px-3 py-2">{r.customerName}</td>
                        <td className="px-3 py-2 font-mono">{r.rif}</td>
                        <td className="px-3 py-2">{r.isSpecialTaxpayer}</td>
                        <td className="px-3 py-2">{r.transactionType}</td>
                        <td className="px-3 py-2 text-right font-mono">{r.totalWithVat.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right font-mono">{r.exemptSales.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right font-mono">{r.taxableBase.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right font-mono">{r.taxRatePct}%</td>
                        <td className="px-3 py-2 text-right font-mono">{r.vat.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right font-mono">{r.retainedVat.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right font-mono">{r.igtfCollected.toFixed(2)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* RESUMEN GENERAL */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm max-w-2xl">
              <h3 className="font-bold text-slate-900 mb-3 text-sm uppercase">
                Resumen General (SENIAT)
              </h3>
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <span>Ventas Internas Alícuota General (Base / Débito 16%):</span>
                  <span className="font-mono font-semibold">
                    Bs. {seniat.summary.ventasInternasAlicuotaGeneralBase.toFixed(2)} / Bs.{' '}
                    {seniat.summary.ventasInternasAlicuotaGeneralDebito.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Total Ventas Exentas:</span>
                  <span className="font-mono font-semibold">
                    Bs. {seniat.summary.totalVentasExentas.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-1.5">
                  <span>Totales Generales:</span>
                  <span className="font-mono">
                    Bs. {seniat.summary.totalesGenerales.toFixed(2)} (IGTF: Bs.{' '}
                    {seniat.summary.totalIgtfCobrado.toFixed(2)})
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Total IVA Retenido por el Comprador:</span>
                  <span className="font-mono">
                    Bs. {seniat.summary.totalIvaRetenidoComprador.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ESTADO DE RESULTADOS */}
        {tab === 'pnl' && pnl && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-3 text-sm">
              <h2 className="text-lg font-bold text-slate-900">
                Estado de Resultados Mensual (USD)
              </h2>
              <div className="flex justify-between">
                <span>Ventas Brutas (FAC):</span>
                <span className="font-mono">${pnl.grossSalesUsd.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-red-600">
                <span>(-) Notas de Crédito (NC):</span>
                <span className="font-mono">-${pnl.creditNotesUsd.toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-semibold border-t border-slate-200 pt-2">
                <span>Ventas Netas:</span>
                <span className="font-mono">${pnl.netSalesUsd.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>(-) Costo de Ventas (Histórico):</span>
                <span className="font-mono">-${pnl.costOfSalesUsd.toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-2">
                <span>Utilidad Bruta:</span>
                <span className="font-mono">${pnl.grossProfitUsd.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>(-) Gastos Operativos:</span>
                <span className="font-mono">-${pnl.operatingExpensesUsd.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-lg font-bold text-emerald-700 border-t border-slate-300 pt-2">
                <span>Utilidad Neta del Período:</span>
                <span className="font-mono">${pnl.netProfitUsd.toFixed(2)}</span>
              </div>
            </div>

            <div className="lg:col-span-6 bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
              <h3 className="font-bold text-slate-900">Registrar Gasto Operativo</h3>
              <form onSubmit={handleAddExpense} className="grid grid-cols-12 gap-2 text-sm">
                <input
                  required
                  placeholder="Descripción del gasto"
                  value={expForm.description}
                  onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
                  className="col-span-5 px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  required
                  placeholder="Categoría"
                  value={expForm.category}
                  onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
                  className="col-span-3 px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  required
                  type="number"
                  step="0.01"
                  placeholder="USD"
                  value={expForm.amountUsd}
                  onChange={(e) => setExpForm({ ...expForm, amountUsd: e.target.value })}
                  className="col-span-2 px-3 py-2 border border-slate-300 rounded-lg font-mono"
                />
                <button
                  type="submit"
                  className="col-span-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-lg flex items-center justify-center"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>

              <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto text-xs">
                {pnl.expenses.map((ex) => (
                  <div key={ex.id} className="py-2 flex justify-between">
                    <div>
                      <span className="font-medium text-slate-800">{ex.description}</span>{' '}
                      <span className="text-slate-400">({ex.category})</span>
                    </div>
                    <span className="font-mono font-semibold">
                      ${Number(ex.amountUsd).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
