'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Edit2,
  FileSpreadsheet,
  Plus,
  Search,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { Sidebar } from '@/components/Sidebar';
import { apiFetch, downloadProtectedFile } from '@/lib/api';

interface Customer {
  id: string;
  name: string;
  rif: string;
  phone: string | null;
  address: string | null;
  isSpecialTaxpayer: boolean;
  email: string | null;
}

interface PreviewRow {
  rowNumber: number;
  action: 'CREATE' | 'UPDATE' | 'ERROR';
  name: string;
  rif: string;
  phone: string | null;
  address: string | null;
  isSpecialTaxpayer: boolean;
  email: string | null;
  errorMessage?: string;
}

interface PreviewResponse {
  totalRows: number;
  validRows: number;
  toCreate: number;
  toUpdate: number;
  errorsCount: number;
  rows: PreviewRow[];
}

interface CommitResponse {
  createdCount: number;
  updatedCount: number;
  skippedErrorsCount: number;
}

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Carga masiva Excel
  const [showBulkPanel, setShowBulkPanel] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [committing, setCommitting] = useState(false);

  // Modal crear/editar cliente individual
  const [showModal, setShowModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [form, setForm] = useState({
    name: '',
    rif: '',
    phone: '',
    address: '',
    email: '',
    isSpecialTaxpayer: false,
  });

  const loadCustomers = useCallback(async (q: string) => {
    setLoading(true);
    try {
      const qs = q.trim() ? `?search=${encodeURIComponent(q.trim())}` : '';
      const data = await apiFetch<Customer[]>(`/customers${qs}`);
      setCustomers(data);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudieron cargar los clientes',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCustomers(search);
    }, 250);
    return () => clearTimeout(timer);
  }, [search, loadCustomers]);

  const handleDownloadTemplate = async () => {
    try {
      await downloadProtectedFile(
        '/customers/bulk-import/template',
        'plantilla_clientes_nexorashop.xlsx',
      );
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error descargando plantilla',
      });
    }
  };

  const handlePreview = async () => {
    if (!selectedFile) return;
    setPreviewing(true);
    setBanner(null);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      const res = await apiFetch<PreviewResponse>('/customers/bulk-import/preview', {
        method: 'POST',
        body: fd,
      });
      setPreview(res);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al previsualizar el archivo',
      });
      setPreview(null);
    } finally {
      setPreviewing(false);
    }
  };

  const handleCommit = async () => {
    if (!selectedFile) return;
    setCommitting(true);
    setBanner(null);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      const res = await apiFetch<CommitResponse>('/customers/bulk-import/commit', {
        method: 'POST',
        body: fd,
      });
      setBanner({
        type: 'success',
        text: `Carga completada: ${res.createdCount} creados, ${res.updatedCount} actualizados${
          res.skippedErrorsCount > 0 ? `, ${res.skippedErrorsCount} filas con error omitidas` : ''
        }.`,
      });
      setPreview(null);
      setSelectedFile(null);
      setShowBulkPanel(false);
      await loadCustomers(search);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al confirmar la carga masiva',
      });
    } finally {
      setCommitting(false);
    }
  };

  const openCreateModal = () => {
    setEditingCustomer(null);
    setForm({
      name: '',
      rif: '',
      phone: '',
      address: '',
      email: '',
      isSpecialTaxpayer: false,
    });
    setShowModal(true);
  };

  const openEditModal = (c: Customer) => {
    setEditingCustomer(c);
    setForm({
      name: c.name,
      rif: c.rif,
      phone: c.phone || '',
      address: c.address || '',
      email: c.email || '',
      isSpecialTaxpayer: c.isSpecialTaxpayer,
    });
    setShowModal(true);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCustomer(true);
    setBanner(null);
    try {
      const payload = {
        name: form.name.trim(),
        ...(editingCustomer ? {} : { rif: form.rif.trim().toUpperCase() }),
        phone: form.phone.trim() || undefined,
        address: form.address.trim() || undefined,
        email: form.email.trim() || undefined,
        isSpecialTaxpayer: form.isSpecialTaxpayer,
      };

      if (editingCustomer) {
        await apiFetch(`/customers/${editingCustomer.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'success', text: 'Cliente actualizado correctamente.' });
      } else {
        await apiFetch('/customers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'success', text: 'Cliente creado correctamente.' });
      }
      setShowModal(false);
      await loadCustomers(search);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo guardar el cliente',
      });
    } finally {
      setSavingCustomer(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-100">
      <Sidebar />

      <main className="flex-1 p-6 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-6 h-6 text-amber-500" />
              Clientes &amp; Carga Masiva
            </h1>
            <p className="text-sm text-slate-600">
              Administra tu cartera de clientes o impórtalos masivamente desde Excel (.xlsx).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleDownloadTemplate}
              className="flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-sm font-medium"
            >
              <Download className="w-4 h-4 text-slate-500" />
              Plantilla Excel
            </button>
            <button
              onClick={() => setShowBulkPanel((v) => !v)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-sm font-medium"
            >
              <FileSpreadsheet className="w-4 h-4 text-amber-400" />
              Carga Masiva Excel
            </button>
            <button
              onClick={openCreateModal}
              className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 text-sm font-semibold"
            >
              <Plus className="w-4 h-4" />
              Nuevo Cliente
            </button>
          </div>
        </div>

        {banner && (
          <div
            className={`mb-5 px-4 py-3 rounded-lg text-sm flex items-center justify-between border ${
              banner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {banner.text}
            </span>
            <button onClick={() => setBanner(null)} className="p-1 hover:opacity-70">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Panel de Carga Masiva */}
        {showBulkPanel && (
          <div className="mb-6 bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Importar Clientes desde Excel (.xlsx)
                </h2>
                <p className="text-xs text-slate-500">
                  Columnas soportadas: <code>nombre</code>, <code>rif</code> (obligatorios),{' '}
                  <code>telefono</code>, <code>direccion</code>,{' '}
                  <code>contribuyente_especial</code> (SI/NO), <code>correo</code>.
                </p>
              </div>
              <button
                onClick={() => setShowBulkPanel(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <input
                type="file"
                accept=".xlsx"
                onChange={(e) => {
                  setSelectedFile(e.target.files?.[0] || null);
                  setPreview(null);
                }}
                className="text-sm text-slate-700 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-slate-100 file:text-slate-800 hover:file:bg-slate-200"
              />
              <button
                onClick={handlePreview}
                disabled={!selectedFile || previewing}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40 text-sm font-medium"
              >
                <Upload className="w-4 h-4" />
                {previewing ? 'Analizando...' : 'Previsualizar'}
              </button>
            </div>

            {preview && (
              <div className="mt-5">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <div className="flex flex-wrap gap-2 text-xs font-medium">
                    <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                      Total: {preview.totalRows}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800">
                      Por crear: {preview.toCreate}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-blue-100 text-blue-800">
                      Por actualizar: {preview.toUpdate}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-800">
                      Errores: {preview.errorsCount}
                    </span>
                  </div>

                  <button
                    onClick={handleCommit}
                    disabled={committing || preview.validRows === 0}
                    className="px-4 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-40 text-sm font-semibold"
                  >
                    {committing
                      ? 'Importando...'
                      : `Confirmar Carga (${preview.validRows} válidos)`}
                  </button>
                </div>

                <div className="max-h-72 overflow-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 sticky top-0">
                      <tr>
                        <th className="px-3 py-2">Fila</th>
                        <th className="px-3 py-2">Acción</th>
                        <th className="px-3 py-2">RIF</th>
                        <th className="px-3 py-2">Nombre</th>
                        <th className="px-3 py-2">Teléfono</th>
                        <th className="px-3 py-2">Correo</th>
                        <th className="px-3 py-2">Especial</th>
                        <th className="px-3 py-2">Detalle</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {preview.rows.map((r) => (
                        <tr key={r.rowNumber} className="hover:bg-slate-50">
                          <td className="px-3 py-2 text-slate-500">{r.rowNumber}</td>
                          <td className="px-3 py-2">
                            <span
                              className={`px-2 py-0.5 rounded font-semibold ${
                                r.action === 'CREATE'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : r.action === 'UPDATE'
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {r.action === 'CREATE'
                                ? 'CREAR'
                                : r.action === 'UPDATE'
                                  ? 'ACTUALIZAR'
                                  : 'ERROR'}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-mono">{r.rif || '—'}</td>
                          <td className="px-3 py-2 font-medium text-slate-900">{r.name || '—'}</td>
                          <td className="px-3 py-2">{r.phone || '—'}</td>
                          <td className="px-3 py-2">{r.email || '—'}</td>
                          <td className="px-3 py-2">{r.isSpecialTaxpayer ? 'SI' : 'NO'}</td>
                          <td className="px-3 py-2 text-rose-600">{r.errorMessage || 'OK'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Buscador y tabla de clientes */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar por nombre, RIF o teléfono..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-amber-500"
              />
            </div>
            <span className="text-xs text-slate-500">
              {loading ? 'Cargando...' : `${customers.length} clientes mostrados`}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Nombre / Razón Social</th>
                  <th className="px-4 py-3">RIF / Cédula</th>
                  <th className="px-4 py-3">Teléfono</th>
                  <th className="px-4 py-3">Correo</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.length === 0 && !loading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      No hay clientes registrados con ese criterio.
                    </td>
                  </tr>
                ) : (
                  customers.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        <div>{c.name}</div>
                        {c.address && (
                          <div className="text-xs text-slate-500 truncate max-w-xs">{c.address}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">{c.rif}</td>
                      <td className="px-4 py-3 text-slate-700">{c.phone || '—'}</td>
                      <td className="px-4 py-3 text-slate-700">{c.email || '—'}</td>
                      <td className="px-4 py-3">
                        {c.isSpecialTaxpayer ? (
                          <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-amber-100 text-amber-800">
                            Cont. Especial
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 text-xs rounded-full bg-slate-100 text-slate-600">
                            Ordinario
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => openEditModal(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-slate-300 text-slate-700 hover:bg-slate-100"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          Editar
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* Modal Crear/Editar Cliente */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">
                {editingCustomer ? 'Editar Cliente' : 'Nuevo Cliente'}
              </h3>
              <button
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomer} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nombre / Razón Social *
                </label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  RIF / Cédula *
                </label>
                <input
                  required
                  disabled={!!editingCustomer}
                  value={form.rif}
                  onChange={(e) => setForm({ ...form, rif: e.target.value })}
                  placeholder="J-40123456-7"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Teléfono</label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Correo</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Dirección</label>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-amber-500"
                />
              </div>

              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isSpecialTaxpayer}
                  onChange={(e) => setForm({ ...form, isSpecialTaxpayer: e.target.checked })}
                  className="rounded border-slate-300 text-amber-500 focus:ring-amber-500"
                />
                <span className="text-xs text-slate-700">Contribuyente Especial</span>
              </label>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingCustomer}
                  className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold hover:bg-amber-400 disabled:opacity-50"
                >
                  {savingCustomer ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
