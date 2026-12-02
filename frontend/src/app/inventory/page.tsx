'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Package,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { io } from 'socket.io-client';
import { Sidebar } from '@/components/Sidebar';
import { apiFetch, downloadProtectedFile, SOCKET_URL } from '@/lib/api';

interface Category {
  id: string;
  name: string;
}

interface Product {
  id: string;
  sku: string;
  barcode: string | null;
  description: string;
  unitOfMeasure: 'UNIDAD' | 'METRO' | 'KG' | 'CAJA';
  unitCostUsd: string;
  profitMarginPct: string;
  priceUsd: string;
  priceBs: number;
  currentStock: string;
  minStock: string;
  taxStatus: 'EXENTO' | 'GRAVADO_16';
  category: Category | null;
}

interface KardexRow {
  id: string;
  movementType: 'IN' | 'OUT' | 'ADJUSTMENT';
  reason: string;
  quantity: string;
  previousStock: string;
  newStock: string;
  unitCostUsd: string;
  notes: string | null;
  createdAt: string;
  product: { sku: string; description: string; unitOfMeasure: string };
  user: { fullName: string };
}

interface ImportPreviewRow {
  id: string;
  rowNumber: number;
  sku: string | null;
  action: 'CREATE' | 'UPDATE' | 'ERROR' | 'SKIPPED';
  errorMessage: string | null;
  rawPayload: {
    description?: string;
    priceUsd?: number;
    stock?: number;
    taxStatus?: string;
  } | null;
}

interface ImportBatch {
  id: string;
  fileName: string;
  totalRows: number;
  createdCount: number;
  updatedCount: number;
  errorCount: number;
  status: string;
  rows?: ImportPreviewRow[];
}

export default function InventoryPage() {
  const [tab, setTab] = useState<'catalog' | 'import' | 'kardex'>('catalog');
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [kardex, setKardex] = useState<KardexRow[]>([]);
  const [exchangeRate, setExchangeRate] = useState<number>(0);
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  // Modal Nuevo Producto
  const [showNewModal, setShowNewModal] = useState(false);
  const [newForm, setNewForm] = useState({
    sku: '',
    barcode: '',
    description: '',
    categoryId: '',
    unitOfMeasure: 'UNIDAD',
    unitCostUsd: '',
    profitMarginPct: '40',
    currentStock: '0',
    minStock: '5',
    taxStatus: 'GRAVADO_16',
  });

  // Modal Ajuste Stock
  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [adjustForm, setAdjustForm] = useState({
    movementType: 'IN',
    quantity: '',
    notes: '',
  });

  // Carga Masiva Excel
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewBatch, setPreviewBatch] = useState<ImportBatch | null>(null);
  const [commitResult, setCommitResult] = useState<ImportBatch | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState('');

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (lowStockOnly) params.set('lowStockOnly', 'true');
      const [prodRes, catRes] = await Promise.all([
        apiFetch<{ data: Product[]; meta: { exchangeRate: number } }>(
          `/inventory/products?${params.toString()}`,
        ),
        apiFetch<Category[]>('/inventory/categories'),
      ]);
      setProducts(prodRes.data);
      setExchangeRate(prodRes.meta.exchangeRate);
      setCategories(catRes);
    } finally {
      setLoading(false);
    }
  }, [search, lowStockOnly]);

  const loadKardex = useCallback(async () => {
    const data = await apiFetch<KardexRow[]>('/inventory/kardex?limit=80');
    setKardex(data);
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    if (tab === 'kardex') {
      loadKardex();
    }
  }, [tab, loadKardex]);

  useEffect(() => {
    const socket = io(SOCKET_URL);
    socket.on('inventory:updated', () => {
      loadCatalog();
      if (tab === 'kardex') loadKardex();
    });
    socket.on('exchange-rate:updated', () => {
      loadCatalog();
    });
    return () => {
      socket.disconnect();
    };
  }, [loadCatalog, loadKardex, tab]);

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/inventory/products', {
      method: 'POST',
      body: JSON.stringify({
        sku: newForm.sku,
        barcode: newForm.barcode || undefined,
        description: newForm.description,
        categoryId: newForm.categoryId || undefined,
        unitOfMeasure: newForm.unitOfMeasure,
        unitCostUsd: Number(newForm.unitCostUsd),
        profitMarginPct: Number(newForm.profitMarginPct),
        currentStock: Number(newForm.currentStock),
        minStock: Number(newForm.minStock),
        taxStatus: newForm.taxStatus,
      }),
    });
    setShowNewModal(false);
    setNewForm({
      sku: '',
      barcode: '',
      description: '',
      categoryId: '',
      unitOfMeasure: 'UNIDAD',
      unitCostUsd: '',
      profitMarginPct: '40',
      currentStock: '0',
      minStock: '5',
      taxStatus: 'GRAVADO_16',
    });
    loadCatalog();
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    await apiFetch(`/inventory/products/${adjustTarget.id}/adjust`, {
      method: 'POST',
      body: JSON.stringify({
        movementType: adjustForm.movementType,
        quantity: Number(adjustForm.quantity),
        notes: adjustForm.notes,
      }),
    });
    setAdjustTarget(null);
    setAdjustForm({ movementType: 'IN', quantity: '', notes: '' });
    loadCatalog();
  };

  const handlePreviewExcel = async () => {
    if (!selectedFile) return;
    setImportError('');
    setCommitResult(null);
    setImportBusy(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      const batch = await apiFetch<ImportBatch>('/inventory/bulk-import/preview', {
        method: 'POST',
        body: formData,
      });
      setPreviewBatch(batch);
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Error al procesar archivo');
    } finally {
      setImportBusy(false);
    }
  };

  const handleCommitExcel = async () => {
    if (!previewBatch) return;
    setImportBusy(true);
    setImportError('');
    try {
      const result = await apiFetch<ImportBatch>(
        `/inventory/bulk-import/${previewBatch.id}/commit`,
        { method: 'POST' },
      );
      setCommitResult(result);
      setPreviewBatch(null);
      setSelectedFile(null);
      loadCatalog();
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Error al confirmar importación');
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar />

      <main className="flex-1 p-6 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Inventario, Kardex y Carga Masiva
            </h1>
            <p className="text-sm text-slate-500">
              Precios base en USD convertidos automáticamente a Bs. (Tasa: Bs.{' '}
              {exchangeRate.toFixed(2)})
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setTab('catalog')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition ${
                tab === 'catalog'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Package className="w-4 h-4" />
              Catálogo
            </button>
            <button
              onClick={() => setTab('import')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition ${
                tab === 'import'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" />
              Carga Masiva Excel
            </button>
            <button
              onClick={() => setTab('kardex')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition ${
                tab === 'kardex'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <History className="w-4 h-4" />
              Kardex
            </button>
          </div>
        </div>

        {/* TAB 1: CATÁLOGO */}
        {tab === 'catalog' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 flex-1 min-w-[280px]">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    placeholder="Buscar por SKU, código de barras o descripción..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-amber-500"
                  />
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lowStockOnly}
                    onChange={(e) => setLowStockOnly(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Solo stock bajo
                </label>
              </div>

              <button
                onClick={() => setShowNewModal(true)}
                className="flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-lg text-sm transition"
              >
                <Plus className="w-4 h-4" />
                Nuevo Producto
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">SKU / Barras</th>
                    <th className="px-4 py-3">Descripción</th>
                    <th className="px-4 py-3">Unidad</th>
                    <th className="px-4 py-3 text-right">Costo USD</th>
                    <th className="px-4 py-3 text-right">Precio USD</th>
                    <th className="px-4 py-3 text-right">Precio Bs.</th>
                    <th className="px-4 py-3 text-right">Stock</th>
                    <th className="px-4 py-3">Fiscal</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                        Cargando inventario...
                      </td>
                    </tr>
                  ) : products.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                        No hay productos que coincidan con la búsqueda.
                      </td>
                    </tr>
                  ) : (
                    products.map((p) => {
                      const low = Number(p.currentStock) <= Number(p.minStock);
                      return (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3">
                            <div className="font-mono font-semibold text-slate-900">
                              {p.sku}
                            </div>
                            {p.barcode && (
                              <div className="text-xs text-slate-400">{p.barcode}</div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900">{p.description}</div>
                            {p.category && (
                              <div className="text-xs text-slate-400">{p.category.name}</div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{p.unitOfMeasure}</td>
                          <td className="px-4 py-3 text-right font-mono text-slate-600">
                            ${Number(p.unitCostUsd).toFixed(2)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                            ${Number(p.priceUsd).toFixed(2)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700">
                            Bs. {p.priceBs.toFixed(2)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                                low
                                  ? 'bg-red-100 text-red-700'
                                  : 'bg-emerald-100 text-emerald-700'
                              }`}
                            >
                              {low && <AlertTriangle className="w-3 h-3" />}
                              {Number(p.currentStock)}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2 py-0.5 rounded text-xs font-medium ${
                                p.taxStatus === 'EXENTO'
                                  ? 'bg-slate-100 text-slate-700'
                                  : 'bg-blue-100 text-blue-700'
                              }`}
                            >
                              {p.taxStatus === 'EXENTO' ? 'EXENTO' : 'IVA 16%'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              onClick={() => setAdjustTarget(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md"
                            >
                              <ArrowDownUp className="w-3.5 h-3.5" />
                              Ajustar
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: CARGA MASIVA EXCEL */}
        {tab === 'import' && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Importar / Actualizar Inventario desde Excel (.xlsx / .csv)
                  </h2>
                  <p className="text-sm text-slate-500">
                    Valida fila por fila antes de guardar y registra cada movimiento en el Kardex.
                  </p>
                </div>
                <button
                  onClick={() =>
                    downloadProtectedFile(
                      '/inventory/bulk-import/template',
                      'plantilla_inventario_nexorashop.xlsx',
                    )
                  }
                  className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-medium rounded-lg text-sm"
                >
                  <Download className="w-4 h-4" />
                  Descargar Plantilla Excel
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-4 p-4 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50">
                <input
                  type="file"
                  accept=".xlsx,.csv"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="text-sm text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-amber-500 file:text-slate-950 hover:file:bg-amber-400"
                />
                <button
                  onClick={handlePreviewExcel}
                  disabled={!selectedFile || importBusy}
                  className="flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-medium rounded-lg text-sm disabled:opacity-50"
                >
                  <Upload className="w-4 h-4" />
                  {importBusy ? 'Analizando...' : 'Previsualizar y Validar'}
                </button>
              </div>

              {importError && (
                <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                  {importError}
                </div>
              )}

              {commitResult && (
                <div className="mt-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-3 text-emerald-900">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div className="text-sm">
                    <strong>Importación completada ({commitResult.fileName}):</strong>{' '}
                    {commitResult.createdCount} productos creados,{' '}
                    {commitResult.updatedCount} actualizados y {commitResult.errorCount}{' '}
                    filas con error omitidas.
                  </div>
                </div>
              )}
            </div>

            {previewBatch && (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4 text-sm">
                    <span className="font-semibold text-slate-900">
                      Vista previa: {previewBatch.fileName}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-medium">
                      Crear: {previewBatch.createdCount}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 font-medium">
                      Actualizar: {previewBatch.updatedCount}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 font-medium">
                      Errores: {previewBatch.errorCount}
                    </span>
                  </div>

                  <button
                    onClick={handleCommitExcel}
                    disabled={
                      importBusy ||
                      previewBatch.createdCount + previewBatch.updatedCount === 0
                    }
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg text-sm disabled:opacity-50"
                  >
                    {importBusy ? 'Guardando...' : 'Confirmar e Importar Válidas'}
                  </button>
                </div>

                <div className="overflow-x-auto max-h-[450px]">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5">Fila</th>
                        <th className="px-4 py-2.5">Acción</th>
                        <th className="px-4 py-2.5">SKU</th>
                        <th className="px-4 py-2.5">Descripción</th>
                        <th className="px-4 py-2.5 text-right">Precio USD</th>
                        <th className="px-4 py-2.5 text-right">Stock</th>
                        <th className="px-4 py-2.5">Observación / Error</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {previewBatch.rows?.map((r) => (
                        <tr
                          key={r.id}
                          className={r.action === 'ERROR' ? 'bg-red-50/50' : ''}
                        >
                          <td className="px-4 py-2.5 font-mono text-xs">{r.rowNumber}</td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`px-2 py-0.5 rounded text-xs font-semibold ${
                                r.action === 'CREATE'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : r.action === 'UPDATE'
                                    ? 'bg-blue-100 text-blue-700'
                                    : 'bg-red-100 text-red-700'
                              }`}
                            >
                              {r.action}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-mono">{r.sku || '-'}</td>
                          <td className="px-4 py-2.5">
                            {r.rawPayload?.description || '-'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono">
                            {r.rawPayload?.priceUsd !== undefined
                              ? `$${Number(r.rawPayload.priceUsd).toFixed(2)}`
                              : '-'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono">
                            {r.rawPayload?.stock ?? '-'}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-red-600">
                            {r.errorMessage || 'Válida'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: KARDEX */}
        {tab === 'kardex' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Fecha</th>
                  <th className="px-4 py-3">Producto</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Motivo</th>
                  <th className="px-4 py-3 text-right">Cantidad</th>
                  <th className="px-4 py-3 text-right">Stock Ant.</th>
                  <th className="px-4 py-3 text-right">Stock Nuevo</th>
                  <th className="px-4 py-3">Usuario</th>
                  <th className="px-4 py-3">Notas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {kardex.map((k) => (
                  <tr key={k.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(k.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs font-semibold text-slate-800">
                        {k.product.sku}
                      </div>
                      <div className="text-xs text-slate-500">{k.product.description}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-semibold ${
                          k.movementType === 'IN'
                            ? 'bg-emerald-100 text-emerald-700'
                            : k.movementType === 'OUT'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {k.movementType}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-600">
                      {k.reason}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold">
                      {Number(k.quantity)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-500">
                      {Number(k.previousStock)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                      {Number(k.newStock)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{k.user.fullName}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{k.notes || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* MODAL NUEVO PRODUCTO */}
      {showNewModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">Nuevo Producto</h3>
              <button onClick={() => setShowNewModal(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateProduct} className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  placeholder="SKU *"
                  value={newForm.sku}
                  onChange={(e) => setNewForm({ ...newForm, sku: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  placeholder="Código de Barras"
                  value={newForm.barcode}
                  onChange={(e) => setNewForm({ ...newForm, barcode: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <input
                required
                placeholder="Descripción del producto *"
                value={newForm.description}
                onChange={(e) => setNewForm({ ...newForm, description: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={newForm.categoryId}
                  onChange={(e) => setNewForm({ ...newForm, categoryId: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                >
                  <option value="">Sin categoría</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={newForm.unitOfMeasure}
                  onChange={(e) => setNewForm({ ...newForm, unitOfMeasure: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                >
                  <option value="UNIDAD">UNIDAD</option>
                  <option value="METRO">METRO</option>
                  <option value="KG">KG</option>
                  <option value="CAJA">CAJA</option>
                </select>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <input
                  required
                  type="number"
                  step="0.01"
                  placeholder="Costo USD *"
                  value={newForm.unitCostUsd}
                  onChange={(e) => setNewForm({ ...newForm, unitCostUsd: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  required
                  type="number"
                  step="0.01"
                  placeholder="Margen % *"
                  value={newForm.profitMarginPct}
                  onChange={(e) =>
                    setNewForm({ ...newForm, profitMarginPct: e.target.value })
                  }
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <select
                  value={newForm.taxStatus}
                  onChange={(e) => setNewForm({ ...newForm, taxStatus: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                >
                  <option value="GRAVADO_16">GRAVADO_16</option>
                  <option value="EXENTO">EXENTO</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  type="number"
                  step="0.001"
                  placeholder="Stock Inicial"
                  value={newForm.currentStock}
                  onChange={(e) => setNewForm({ ...newForm, currentStock: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  required
                  type="number"
                  step="0.001"
                  placeholder="Stock Mínimo"
                  value={newForm.minStock}
                  onChange={(e) => setNewForm({ ...newForm, minStock: e.target.value })}
                  className="px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-lg"
              >
                Guardar Producto
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL AJUSTE STOCK */}
      {adjustTarget && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">
                Ajustar Stock ({adjustTarget.sku})
              </h3>
              <button onClick={() => setAdjustTarget(null)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <p className="text-xs text-slate-500 mb-3">
              {adjustTarget.description} — Stock actual:{' '}
              <strong>{Number(adjustTarget.currentStock)}</strong>
            </p>
            <form onSubmit={handleAdjustStock} className="space-y-3 text-sm">
              <select
                value={adjustForm.movementType}
                onChange={(e) =>
                  setAdjustForm({ ...adjustForm, movementType: e.target.value })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              >
                <option value="IN">Entrada (+)</option>
                <option value="OUT">Salida (-)</option>
                <option value="ADJUSTMENT">Fijar Stock Exacto</option>
              </select>
              <input
                required
                type="number"
                step="0.001"
                placeholder="Cantidad"
                value={adjustForm.quantity}
                onChange={(e) => setAdjustForm({ ...adjustForm, quantity: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <input
                placeholder="Motivo / Nota de ajuste"
                value={adjustForm.notes}
                onChange={(e) => setAdjustForm({ ...adjustForm, notes: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg"
              >
                Registrar en Kardex
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
