'use client';

import { useCallback, useEffect, useState } from 'react';
import { Bot, Plus, X } from 'lucide-react';
import { Sidebar } from '@/components/Sidebar';
import { apiFetch } from '@/lib/api';

interface FaqCategory {
  id: string;
  name: string;
}

interface FaqEntry {
  id: string;
  title: string;
  triggerKeywords: string[];
  responseTemplate: string;
  allowAutoReply: boolean;
  isActive: boolean;
  usageCount: number;
  category: FaqCategory;
}

export default function FaqPage() {
  const [categories, setCategories] = useState<FaqCategory[]>([]);
  const [entries, setEntries] = useState<FaqEntry[]>([]);
  const [catName, setCatName] = useState('');
  const [showNew, setShowNew] = useState(false);

  const [form, setForm] = useState({
    categoryId: '',
    title: '',
    keywords: '',
    responseTemplate: '',
    allowAutoReply: false,
  });

  const loadData = useCallback(async () => {
    const [cats, ents] = await Promise.all([
      apiFetch<FaqCategory[]>('/faq/categories'),
      apiFetch<FaqEntry[]>('/faq/entries'),
    ]);
    setCategories(cats);
    setEntries(ents);
    if (cats.length > 0 && !form.categoryId) {
      setForm((p) => ({ ...p, categoryId: cats[0].id }));
    }
  }, [form.categoryId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    await apiFetch('/faq/categories', {
      method: 'POST',
      body: JSON.stringify({ name: catName }),
    });
    setCatName('');
    loadData();
  };

  const handleCreateEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/faq/entries', {
      method: 'POST',
      body: JSON.stringify({
        categoryId: form.categoryId,
        title: form.title,
        triggerKeywords: form.keywords.split(',').map((k) => k.trim()),
        responseTemplate: form.responseTemplate,
        allowAutoReply: form.allowAutoReply,
      }),
    });
    setShowNew(false);
    setForm((p) => ({ ...p, title: '', keywords: '', responseTemplate: '', allowAutoReply: false }));
    loadData();
  };

  const toggleActive = async (entry: FaqEntry) => {
    await apiFetch(`/faq/entries/${entry.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !entry.isActive }),
    });
    loadData();
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar />
      <main className="flex-1 p-6 space-y-6 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Base de Conocimiento FAQ (WhatsApp)
            </h1>
            <p className="text-sm text-slate-500">
              Variables soportadas: <code>{'{{tasa_bcv}}'}</code>,{' '}
              <code>{'{{producto_precio}}'}</code>, <code>{'{{producto_stock}}'}</code>,{' '}
              <code>{'{{cotizacion_estado}}'}</code>
            </p>
          </div>
          <button
            onClick={() => setShowNew(true)}
            className="flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-lg text-sm"
          >
            <Plus className="w-4 h-4" />
            Nueva Pregunta/Respuesta
          </button>
        </div>

        {/* Categorías */}
        <form onSubmit={handleCreateCategory} className="flex gap-2 max-w-md">
          <input
            placeholder="Nueva categoría (ej: Horarios, Pagos, Envíos)..."
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            className="flex-1 px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
          />
          <button
            type="submit"
            className="px-4 py-2 bg-slate-900 text-white rounded-lg text-sm font-medium"
          >
            Crear
          </button>
        </form>

        {/* Lista FAQ */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {entries.map((e) => (
            <div
              key={e.id}
              className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-2"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bot className="w-4 h-4 text-amber-500" />
                  <span className="font-bold text-slate-900">{e.title}</span>
                </div>
                <div className="flex items-center gap-2">
                  {e.allowAutoReply && (
                    <span className="px-2 py-0.5 bg-emerald-100 text-emerald-700 rounded text-[10px] font-bold">
                      AUTO_SAFE
                    </span>
                  )}
                  <button
                    onClick={() => toggleActive(e)}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      e.isActive ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    {e.isActive ? 'ACTIVA' : 'INACTIVA'}
                  </button>
                </div>
              </div>
              <div className="text-xs text-slate-500">
                Categoría: <strong>{e.category.name}</strong> • Usos: {e.usageCount}
              </div>
              <div className="flex flex-wrap gap-1">
                {e.triggerKeywords.map((kw, i) => (
                  <span
                    key={i}
                    className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-[11px] font-mono"
                  >
                    {kw}
                  </span>
                ))}
              </div>
              <div className="p-3 bg-slate-50 rounded-lg text-xs text-slate-700 whitespace-pre-wrap">
                {e.responseTemplate}
              </div>
            </div>
          ))}
        </div>
      </main>

      {showNew && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">Nueva Respuesta FAQ</h3>
              <button onClick={() => setShowNew(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateEntry} className="space-y-3 text-sm">
              <select
                required
                value={form.categoryId}
                onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              >
                <option value="">Seleccione categoría...</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="Título (ej: Tasa BCV del día)"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <input
                required
                placeholder="Palabras clave separadas por coma (ej: tasa,bcv,dolar,cambio)"
                value={form.keywords}
                onChange={(e) => setForm({ ...form, keywords: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <textarea
                required
                rows={4}
                placeholder="Plantilla de respuesta (ej: Hoy nuestra tasa BCV es {{tasa_bcv}}...)"
                value={form.responseTemplate}
                onChange={(e) => setForm({ ...form, responseTemplate: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={form.allowAutoReply}
                  onChange={(e) => setForm({ ...form, allowAutoReply: e.target.checked })}
                />
                Permitir respuesta automática en modo AUTO_SAFE (solo preguntas seguras)
              </label>
              <button
                type="submit"
                className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-lg"
              >
                Guardar FAQ
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
