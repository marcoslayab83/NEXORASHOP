'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, FileText, Plus, Search, Trash2, X } from 'lucide-react';
import { Sidebar } from '@/components/Sidebar';
import { apiFetch } from '@/lib/api';

interface Customer {
  id: string;
  name: string;
  rif: string;
}

interface Product {
  id: string;
  sku: string;
  description: string;
  priceUsd: string;
  currentStock: string;
}

interface Quote {
  id: string;
  quoteNumber: string;
  status: string;
  validUntil: string;
  totalUsd: string;
  totalBs: string;
  createdAt: string;
  customer: Customer;
  convertedDocument: { documentType: string; documentNumber: string } | null;
  items: Array<{
    id: string;
    description: string;
    quantity: string;
    lineTotalUsd: string;
  }>;
}

export default function QuotesPage() {
  const router = useRouter();
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [showCreate, setShowCreate] = useState(false);

  const [customerId, setCustomerId] = useState('');
  const [validDays, setValidDays] = useState('7');
  const [notes, setNotes] = useState('');
  const [prodSearch, setProdSearch] = useState('');
  const [prodResults, setProdResults] = useState<Product[]>([]);
  const [items, setItems] = useState<Array<{ product: Product; quantity: number }>>([]);

  const loadQuotes = useCallback(async () => {
    const [qRes, cRes] = await Promise.all([
      apiFetch<Quote[]>('/quotes'),
      apiFetch<Customer[]>('/customers'),
    ]);
    setQuotes(qRes);
    setCustomers(cRes);
    if (cRes.length > 0 && !customerId) setCustomerId(cRes[0].id);
  }, [customerId]);

  useEffect(() => {
    loadQuotes();
  }, [loadQuotes]);

  useEffect(() => {
    if (!prodSearch.trim()) {
      setProdResults([]);
      return;
    }
    const t = setTimeout(async () => {
      const res = await apiFetch<{ data: Product[] }>(
        `/inventory/products?search=${encodeURIComponent(prodSearch.trim())}&limit=8`,
      );
      setProdResults(res.data);
    }, 150);
    return () => clearTimeout(t);
  }, [prodSearch]);

  const handleCreateQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId || items.length === 0) return;
    await apiFetch('/quotes', {
      method: 'POST',
      body: JSON.stringify({
        customerId,
        validDays: Number(validDays) || 7,
        notes,
        items: items.map((i) => ({ productId: i.product.id, quantity: i.quantity })),
      }),
    });
    setShowCreate(false);
    setItems([]);
    setNotes('');
    loadQuotes();
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar />

      <main className="flex-1 p-6 overflow-x-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Cotizaciones (COT)</h1>
            <p className="text-sm text-slate-500">
              No descuentan inventario y se convierten en Nota de Entrega o Factura en 1 clic.
            </p>
          </div>
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-lg text-sm"
          >
            <Plus className="w-4 h-4" />
            Nueva Cotización
          </button>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">N° Cotización</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Vigencia</th>
                <th className="px-4 py-3 text-right">Total USD</th>
                <th className="px-4 py-3 text-right">Total Bs.</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3 text-right">Convertir en POS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {quotes.map((q) => (
                <tr key={q.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono font-bold text-slate-900">
                    {q.quoteNumber}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{q.customer.name}</div>
                    <div className="text-xs text-slate-400">{q.customer.rif}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {new Date(q.validUntil).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold">
                    ${Number(q.totalUsd).toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-700">
                    Bs. {Number(q.totalBs).toFixed(2)}
                  </td>
                  <td className="px-4 py-3">
                    {q.convertedDocument ? (
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-xs font-semibold">
                        Convertida → {q.convertedDocument.documentNumber}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-700 text-xs font-semibold">
                        {q.status}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {!q.convertedDocument && q.status !== 'CANCELLED' && (
                      <div className="inline-flex gap-2">
                        <button
                          onClick={() => router.push(`/pos?quoteId=${q.id}&type=NE`)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded text-xs font-semibold"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          A Nota Entrega
                        </button>
                        <button
                          onClick={() => router.push(`/pos?quoteId=${q.id}&type=FAC`)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded text-xs font-semibold"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                          A Factura
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>

      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-2xl w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">Nueva Cotización</h3>
              <button onClick={() => setShowCreate(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateQuote} className="space-y-3 text-sm">
              <div className="grid grid-cols-3 gap-3">
                <select
                  required
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="col-span-2 px-3 py-2 border border-slate-300 rounded-lg"
                >
                  <option value="">Seleccione cliente...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.rif} — {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="1"
                  value={validDays}
                  onChange={(e) => setValidDays(e.target.value)}
                  placeholder="Días vigencia"
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  placeholder="Buscar producto para agregar..."
                  value={prodSearch}
                  onChange={(e) => setProdSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg"
                />
                {prodResults.length > 0 && (
                  <div className="absolute left-0 right-0 top-11 bg-white border border-slate-200 rounded-lg shadow-lg z-10 max-h-48 overflow-y-auto">
                    {prodResults.map((p) => (
                      <button
                        type="button"
                        key={p.id}
                        onClick={() => {
                          setItems((prev) => [...prev, { product: p, quantity: 1 }]);
                          setProdSearch('');
                          setProdResults([]);
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-slate-50 flex justify-between text-xs"
                      >
                        <span>
                          {p.sku} — {p.description}
                        </span>
                        <span className="font-mono font-bold">
                          ${Number(p.priceUsd).toFixed(2)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {items.length > 0 && (
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-48 overflow-y-auto">
                  {items.map((i, idx) => (
                    <div key={idx} className="px-3 py-2 flex items-center justify-between gap-2">
                      <span className="flex-1 text-xs">{i.product.description}</span>
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        value={i.quantity}
                        onChange={(e) => {
                          const qty = Number(e.target.value) || 1;
                          setItems((prev) =>
                            prev.map((row, k) => (k === idx ? { ...row, quantity: qty } : row)),
                          );
                        }}
                        className="w-20 px-2 py-1 border border-slate-300 rounded text-center text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((_, k) => k !== idx))}
                        className="text-red-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <input
                placeholder="Notas / Condiciones comerciales"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />

              <button
                type="submit"
                disabled={items.length === 0}
                className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-lg disabled:opacity-50"
              >
                Emitir Cotización
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
