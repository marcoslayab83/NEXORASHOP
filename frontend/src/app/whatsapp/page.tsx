'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  Bot,
  FileText,
  Image as ImageIcon,
  PauseCircle,
  PlayCircle,
  QrCode,
  Search,
  Send,
  Sparkles,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { io } from 'socket.io-client';
import { Sidebar } from '@/components/Sidebar';
import { apiFetch, API_URL, getToken, SOCKET_URL } from '@/lib/api';

interface ConversationSummary {
  id: string;
  phoneNumber: string;
  contactName: string | null;
  automationMode: 'COPILOT' | 'AUTO_SAFE' | 'MANUAL';
  isAutoPaused: boolean;
  pauseReason: string | null;
  unreadCount: number;
  lastMessageAt: string;
  customer: { id: string; name: string; rif: string } | null;
}

interface ChatMessage {
  id: string;
  direction: 'INBOUND' | 'OUTBOUND';
  senderType: 'CUSTOMER' | 'AGENT' | 'BOT';
  messageType: 'TEXT' | 'IMAGE' | 'DOCUMENT' | 'AUDIO';
  body: string | null;
  mediaLocalPath: string | null;
  createdAt: string;
}

interface ConversationDetail extends ConversationSummary {
  messages: ChatMessage[];
  quotes: Array<{ id: string; quoteNumber: string; totalUsd: string; status: string }>;
  activeSuggestion: { faqId: string; title: string; resolvedText: string } | null;
}

interface Product {
  id: string;
  sku: string;
  description: string;
  priceUsd: string;
}

interface Customer {
  id: string;
  name: string;
  rif: string;
}

export default function WhatsappPage() {
  const router = useRouter();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [messageInput, setMessageInput] = useState('');

  // Cotización rápida en chat
  const [showQuoteBuilder, setShowQuoteBuilder] = useState(false);
  const [prodQuery, setProdQuery] = useState('');
  const [prodResults, setProdResults] = useState<Product[]>([]);
  const [quoteItems, setQuoteItems] = useState<Array<{ product: Product; quantity: number }>>([]);

  // Aprendizaje rápido FAQ
  const [learnMsg, setLearnMsg] = useState<ChatMessage | null>(null);

  // Conexión Evolution API + QR
  const [waStatus, setWaStatus] = useState<{
    reachable: boolean;
    state: string;
    instanceName: string;
    evoUrl?: string;
    qrBase64?: string | null;
    error?: string;
  } | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [connectingWa, setConnectingWa] = useState(false);
  const [faqCategories, setFaqCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [learnForm, setLearnForm] = useState({
    categoryId: '',
    title: '',
    keywords: '',
  });

  const loadConversations = useCallback(async () => {
    const [convs, custs, cats] = await Promise.all([
      apiFetch<ConversationSummary[]>('/whatsapp/conversations'),
      apiFetch<Customer[]>('/customers'),
      apiFetch<Array<{ id: string; name: string }>>('/faq/categories'),
    ]);
    setConversations(convs);
    setCustomers(custs);
    setFaqCategories(cats);
    if (cats.length > 0 && !learnForm.categoryId) {
      setLearnForm((p) => ({ ...p, categoryId: cats[0].id }));
    }
  }, [learnForm.categoryId]);

  const loadDetail = useCallback(async (id: string) => {
    if (!id) return;
    const data = await apiFetch<ConversationDetail>(`/whatsapp/conversations/${id}`);
    setDetail(data);
  }, []);

  const loadWaStatus = useCallback(async () => {
    try {
      const status = await apiFetch<{
        reachable: boolean;
        state: string;
        instanceName: string;
        evoUrl?: string;
      }>('/whatsapp/connection/status');
      setWaStatus(status);
    } catch {
      // Silencio si no autenticado
    }
  }, []);

  const handleConnectQr = async () => {
    setShowQrModal(true);
    setConnectingWa(true);
    try {
      const res = await apiFetch<{
        reachable: boolean;
        state: string;
        instanceName: string;
        evoUrl?: string;
        qrBase64?: string | null;
        error?: string;
      }>('/whatsapp/connection/connect', { method: 'POST' });
      setWaStatus(res);
    } finally {
      setConnectingWa(false);
    }
  };

  useEffect(() => {
    loadConversations();
    loadWaStatus();
  }, [loadConversations, loadWaStatus]);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  useEffect(() => {
    const socket = io(SOCKET_URL);
    socket.on('whatsapp:message', (payload: { conversationId: string }) => {
      loadConversations();
      if (payload.conversationId === selectedId) {
        loadDetail(selectedId);
      }
    });
    socket.on('whatsapp:auto-paused', () => {
      loadConversations();
      if (selectedId) loadDetail(selectedId);
    });
    return () => {
      socket.disconnect();
    };
  }, [loadConversations, loadDetail, selectedId]);

  useEffect(() => {
    if (!prodQuery.trim()) {
      setProdResults([]);
      return;
    }
    const t = setTimeout(async () => {
      const res = await apiFetch<{ data: Product[] }>(
        `/inventory/products?search=${encodeURIComponent(prodQuery.trim())}&limit=8`,
      );
      setProdResults(res.data);
    }, 150);
    return () => clearTimeout(t);
  }, [prodQuery]);

  const handleSendText = async (textToSend?: string, faqId?: string) => {
    const content = (textToSend ?? messageInput).trim();
    if (!selectedId || !content) return;
    await apiFetch(`/whatsapp/conversations/${selectedId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ text: content, faqId }),
    });
    if (!textToSend) setMessageInput('');
    loadDetail(selectedId);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedId) return;
    const fd = new FormData();
    fd.append('file', file);
    await apiFetch(`/whatsapp/conversations/${selectedId}/images`, {
      method: 'POST',
      body: fd,
    });
    loadDetail(selectedId);
  };

  const handleChangeMode = async (
    automationMode: 'COPILOT' | 'AUTO_SAFE' | 'MANUAL',
    resume = false,
  ) => {
    if (!selectedId) return;
    await apiFetch(`/whatsapp/conversations/${selectedId}/mode`, {
      method: 'PATCH',
      body: JSON.stringify({ automationMode, resume }),
    });
    loadDetail(selectedId);
    loadConversations();
  };

  const handleLinkCustomer = async (customerId: string) => {
    if (!selectedId || !customerId) return;
    await apiFetch(`/whatsapp/conversations/${selectedId}/link-customer`, {
      method: 'PATCH',
      body: JSON.stringify({ customerId }),
    });
    loadDetail(selectedId);
  };

  const handleSendChatQuote = async () => {
    if (!selectedId || !detail?.customer?.id || quoteItems.length === 0) return;
    await apiFetch(`/whatsapp/conversations/${selectedId}/quote`, {
      method: 'POST',
      body: JSON.stringify({
        customerId: detail.customer.id,
        items: quoteItems.map((i) => ({ productId: i.product.id, quantity: i.quantity })),
      }),
    });
    setShowQuoteBuilder(false);
    setQuoteItems([]);
    loadDetail(selectedId);
  };

  const handleSaveAsFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!learnMsg || !learnMsg.body) return;
    await apiFetch('/faq/entries', {
      method: 'POST',
      body: JSON.stringify({
        categoryId: learnForm.categoryId,
        title: learnForm.title,
        triggerKeywords: learnForm.keywords.split(',').map((k) => k.trim()),
        responseTemplate: learnMsg.body,
        createdFromMessageId: learnMsg.id,
      }),
    });
    setLearnMsg(null);
    setLearnForm((p) => ({ ...p, title: '', keywords: '' }));
  };

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden">
      <Sidebar />

      {/* Lista de conversaciones */}
      <div className="w-80 bg-white border-r border-slate-200 flex flex-col">
        <div className="p-4 border-b border-slate-200 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-slate-900">Bandeja WhatsApp</h2>
              <p className="text-xs text-slate-500">Evolution API en tiempo real</p>
            </div>
            <button
              onClick={handleConnectQr}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-xs font-medium shrink-0"
              title="Conectar WhatsApp con código QR"
            >
              <QrCode className="w-3.5 h-3.5 text-amber-400" />
              Conectar
            </button>
          </div>

          {waStatus && (
            <div
              className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] font-medium ${
                waStatus.state === 'CONNECTED'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : waStatus.reachable
                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
              }`}
            >
              <span className="flex items-center gap-1.5 truncate">
                {waStatus.state === 'CONNECTED' ? (
                  <Wifi className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 shrink-0" />
                )}
                {waStatus.state === 'CONNECTED'
                  ? `Conectado (${waStatus.instanceName})`
                  : waStatus.reachable
                    ? `Sin vincular (${waStatus.state})`
                    : 'Evolution API sin iniciar'}
              </span>
              <button
                onClick={loadWaStatus}
                className="underline hover:opacity-80 ml-2 shrink-0"
              >
                Verificar
              </button>
            </div>
          )}
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {conversations.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              Esperando mensajes entrantes desde Evolution API...
            </div>
          ) : (
            conversations.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelectedId(c.id)}
                className={`w-full p-3.5 text-left hover:bg-slate-50 transition ${
                  selectedId === c.id ? 'bg-amber-50 border-l-4 border-amber-500' : ''
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sm text-slate-900 truncate">
                    {c.customer?.name || c.contactName || c.phoneNumber}
                  </span>
                  {c.unreadCount > 0 && (
                    <span className="px-1.5 py-0.5 bg-emerald-500 text-white rounded-full text-[10px] font-bold">
                      {c.unreadCount}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between mt-1">
                  <span className="text-xs text-slate-500 font-mono">{c.phoneNumber}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                      c.isAutoPaused
                        ? 'bg-red-100 text-red-700'
                        : c.automationMode === 'AUTO_SAFE'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-blue-100 text-blue-700'
                    }`}
                  >
                    {c.isAutoPaused ? 'PAUSADO' : c.automationMode}
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Área de chat */}
      <div className="flex-1 flex flex-col bg-slate-100">
        {!detail ? (
          <div className="flex-1 flex items-center justify-center text-slate-400 text-sm">
            Selecciona una conversación para atender al cliente.
          </div>
        ) : (
          <>
            {/* Header del chat */}
            <div className="bg-white p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-bold text-slate-900">
                  {detail.customer?.name || detail.contactName || detail.phoneNumber}
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <select
                    value={detail.customer?.id || ''}
                    onChange={(e) => handleLinkCustomer(e.target.value)}
                    className="text-xs px-2 py-1 border border-slate-300 rounded bg-slate-50"
                  >
                    <option value="">Vincular con cliente del sistema...</option>
                    {customers.map((cu) => (
                      <option key={cu.id} value={cu.id}>
                        {cu.rif} — {cu.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={detail.automationMode}
                  onChange={(e) =>
                    handleChangeMode(
                      e.target.value as 'COPILOT' | 'AUTO_SAFE' | 'MANUAL',
                    )
                  }
                  className="text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg font-semibold"
                >
                  <option value="COPILOT">Modo Copiloto (Sugerencias)</option>
                  <option value="AUTO_SAFE">Auto-Responder Seguro</option>
                  <option value="MANUAL">Manual</option>
                </select>

                {detail.isAutoPaused && (
                  <button
                    onClick={() => handleChangeMode('AUTO_SAFE', true)}
                    className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-semibold"
                  >
                    <PlayCircle className="w-3.5 h-3.5" />
                    Reanudar Auto
                  </button>
                )}

                <button
                  onClick={() => setShowQuoteBuilder(true)}
                  disabled={!detail.customer}
                  title={
                    detail.customer
                      ? 'Crear cotización en chat'
                      : 'Vincula primero un cliente para cotizar'
                  }
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-lg text-xs disabled:opacity-40"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Cotizar aquí
                </button>
              </div>
            </div>

            {detail.isAutoPaused && (
              <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 flex items-center gap-2 text-xs text-amber-900">
                <PauseCircle className="w-4 h-4 text-amber-600" />
                <span>
                  <strong>Automatización pausada:</strong> {detail.pauseReason}. Requiere atención
                  humana.
                </span>
              </div>
            )}

            {/* Cotizaciones creadas en este chat */}
            {detail.quotes.length > 0 && (
              <div className="bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-2 overflow-x-auto text-xs">
                <span className="font-semibold text-slate-500">Cotizaciones:</span>
                {detail.quotes.map((q) => (
                  <div
                    key={q.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 rounded-lg"
                  >
                    <span className="font-mono font-bold">{q.quoteNumber}</span>
                    <span>(${Number(q.totalUsd).toFixed(2)})</span>
                    {q.status !== 'CONVERTED' && (
                      <button
                        onClick={() => router.push(`/pos?quoteId=${q.id}&type=FAC`)}
                        className="text-amber-700 font-semibold hover:underline inline-flex items-center"
                      >
                        POS <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Mensajes */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {detail.messages.map((m) => {
                const isOutbound = m.direction === 'OUTBOUND';
                return (
                  <div
                    key={m.id}
                    className={`flex ${isOutbound ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-md rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                        isOutbound
                          ? m.senderType === 'BOT'
                            ? 'bg-emerald-700 text-white'
                            : 'bg-slate-900 text-white'
                          : 'bg-white text-slate-900'
                      }`}
                    >
                      {m.senderType === 'BOT' && (
                        <div className="text-[10px] uppercase tracking-wider text-emerald-200 mb-1 flex items-center gap-1">
                          <Bot className="w-3 h-3" /> Respuesta Automática
                        </div>
                      )}
                      {m.messageType === 'IMAGE' && m.mediaLocalPath && (
                        <img
                          src={`${API_URL}/whatsapp/messages/${m.id}/media?token=${getToken() || ''}`}
                          alt="Adjunto WhatsApp"
                          className="rounded-lg mb-2 max-h-56 object-cover"
                        />
                      )}
                      <div className="whitespace-pre-wrap">{m.body}</div>
                      <div className="flex items-center justify-between gap-4 mt-1 text-[10px] opacity-60">
                        <span>{new Date(m.createdAt).toLocaleTimeString()}</span>
                        {isOutbound && m.senderType === 'AGENT' && m.body && (
                          <button
                            onClick={() => setLearnMsg(m)}
                            className="inline-flex items-center gap-0.5 hover:underline"
                            title="Guardar como FAQ reutilizable"
                          >
                            <BookmarkPlus className="w-3 h-3" />
                            Guardar FAQ
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Sugerencia Copiloto 1-clic */}
            {detail.activeSuggestion && (
              <div className="mx-4 mb-2 p-3 bg-blue-50 border border-blue-200 rounded-xl flex items-center justify-between gap-3">
                <div className="text-xs text-blue-900">
                  <div className="font-bold flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                    Sugerencia Copiloto ({detail.activeSuggestion.title}):
                  </div>
                  <div className="mt-0.5 line-clamp-2">{detail.activeSuggestion.resolvedText}</div>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button
                    onClick={() => setMessageInput(detail.activeSuggestion!.resolvedText)}
                    className="px-2.5 py-1.5 bg-white border border-blue-300 text-blue-700 rounded-lg text-xs font-semibold"
                  >
                    Editar
                  </button>
                  <button
                    onClick={() =>
                      handleSendText(
                        detail.activeSuggestion!.resolvedText,
                        detail.activeSuggestion!.faqId,
                      )
                    }
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold"
                  >
                    Enviar 1-Clic
                  </button>
                </div>
              </div>
            )}

            {/* Input de mensaje */}
            <div className="bg-white p-3 border-t border-slate-200 flex items-center gap-2">
              <label className="p-2 text-slate-500 hover:text-slate-800 cursor-pointer">
                <ImageIcon className="w-5 h-5" />
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                />
              </label>
              <input
                value={messageInput}
                onChange={(e) => setMessageInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendText();
                  }
                }}
                placeholder="Escribe un mensaje al cliente..."
                className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-amber-500"
              />
              <button
                onClick={() => handleSendText()}
                className="p-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Modal Cotización Rápida desde Chat */}
      {showQuoteBuilder && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Cotización Rápida en Chat</h3>
              <button onClick={() => setShowQuoteBuilder(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                placeholder="Buscar producto..."
                value={prodQuery}
                onChange={(e) => setProdQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
              {prodResults.length > 0 && (
                <div className="absolute left-0 right-0 top-11 bg-white border border-slate-200 rounded-lg shadow-lg z-10 max-h-40 overflow-y-auto">
                  {prodResults.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => {
                        setQuoteItems((prev) => [...prev, { product: p, quantity: 1 }]);
                        setProdQuery('');
                        setProdResults([]);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-slate-50 text-xs flex justify-between"
                    >
                      <span>{p.description}</span>
                      <span className="font-mono">${Number(p.priceUsd).toFixed(2)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
              {quoteItems.map((i, idx) => (
                <div key={idx} className="py-2 flex items-center justify-between text-xs gap-2">
                  <span className="flex-1">{i.product.description}</span>
                  <input
                    type="number"
                    min="0.001"
                    step="0.001"
                    value={i.quantity}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 1;
                      setQuoteItems((prev) =>
                        prev.map((row, k) => (k === idx ? { ...row, quantity: val } : row)),
                      );
                    }}
                    className="w-16 px-2 py-1 border border-slate-300 rounded text-center"
                  />
                  <button
                    onClick={() => setQuoteItems((prev) => prev.filter((_, k) => k !== idx))}
                    className="text-red-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={handleSendChatQuote}
              disabled={quoteItems.length === 0}
              className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-lg text-sm disabled:opacity-50"
            >
              Crear y Enviar Cotización por WhatsApp
            </button>
          </div>
        </div>
      )}

      {/* Modal Aprendizaje Rápido FAQ */}
      {learnMsg && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <h3 className="font-bold">Guardar Respuesta como FAQ</h3>
              <button onClick={() => setLearnMsg(null)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveAsFaq} className="space-y-3">
              <select
                required
                value={learnForm.categoryId}
                onChange={(e) => setLearnForm({ ...learnForm, categoryId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              >
                {faqCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="Título de la FAQ *"
                value={learnForm.title}
                onChange={(e) => setLearnForm({ ...learnForm, title: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <input
                required
                placeholder="Palabras clave separadas por coma (ej: horario,abren,hora)"
                value={learnForm.keywords}
                onChange={(e) => setLearnForm({ ...learnForm, keywords: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <div className="p-2.5 bg-slate-50 rounded text-xs text-slate-600">
                {learnMsg.body}
              </div>
              <button
                type="submit"
                className="w-full py-2 bg-slate-900 text-white font-semibold rounded-lg"
              >
                Guardar en Base de Conocimiento
              </button>
            </form>
          </div>
        </div>
      )}
      {/* Modal Conectar WhatsApp QR (Evolution API) */}
      {showQrModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <QrCode className="w-5 h-5 text-amber-500" />
                Conectar WhatsApp (Evolution API)
              </h3>
              <button
                onClick={() => setShowQrModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {connectingWa ? (
              <div className="py-10 text-center text-sm text-slate-500">
                Consultando Evolution API y generando QR...
              </div>
            ) : waStatus?.state === 'CONNECTED' ? (
              <div className="py-6 text-center space-y-2">
                <div className="text-emerald-600 font-semibold">
                  ¡WhatsApp conectado correctamente!
                </div>
                <p className="text-xs text-slate-500">
                  Instancia: <code>{waStatus.instanceName}</code>
                </p>
              </div>
            ) : waStatus?.qrBase64 ? (
              <div className="text-center space-y-3">
                <p className="text-xs text-slate-600">
                  Abre WhatsApp en tu teléfono → <strong>Dispositivos vinculados</strong> →{' '}
                  <strong>Vincular un dispositivo</strong> y escanea este código:
                </p>
                <div className="flex justify-center">
                  <img
                    src={waStatus.qrBase64}
                    alt="Código QR WhatsApp"
                    className="w-64 h-64 border border-slate-200 rounded-lg p-2 bg-white"
                  />
                </div>
                <button
                  onClick={handleConnectQr}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                >
                  Actualizar QR / Verificar conexión
                </button>
              </div>
            ) : (
              <div className="space-y-3 text-sm">
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                  {waStatus?.error ||
                    `Evolution API no responde en ${waStatus?.evoUrl || 'http://localhost:8080'}.`}
                </div>
                <div className="p-3 rounded-lg bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto">
                  docker compose -f docker-compose.evolution.yml up -d
                </div>
                <p className="text-xs text-slate-500">
                  Una vez iniciado el contenedor en Docker Desktop, haz clic en reintentar para
                  mostrar el código QR aquí.
                </p>
                <button
                  onClick={handleConnectQr}
                  className="w-full py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400"
                >
                  Reintentar conexión
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
