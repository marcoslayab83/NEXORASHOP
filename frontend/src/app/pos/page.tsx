'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Barcode,
  CheckCircle2,
  FileText,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { Sidebar } from '@/components/Sidebar';
import { apiFetch } from '@/lib/api';

interface Customer {
  id: string;
  name: string;
  rif: string;
  phone: string | null;
  isSpecialTaxpayer: boolean;
}

interface Product {
  id: string;
  sku: string;
  barcode: string | null;
  description: string;
  priceUsd: string;
  priceBs: number;
  currentStock: string;
  taxStatus: 'EXENTO' | 'GRAVADO_16';
  unitOfMeasure: string;
}

interface CartItem {
  product: Product;
  quantity: number;
  unitPriceUsd: number;
}

interface PaymentLine {
  paymentMethod: string;
  currency: 'BS' | 'USD';
  amount: number;
  isForeignCurrency: boolean;
  referenceNumber: string;
}

interface CommercialDocument {
  id: string;
  documentType: 'FAC' | 'NE' | 'NC' | 'ND';
  documentNumber: string;
  controlNumber: string | null;
  issuedAt: string;
  exchangeRate: string;
  exemptSubtotalUsd: string;
  taxableBaseUsd: string;
  taxAmountUsd: string;
  igtfAmountUsd: string;
  totalUsd: string;
  totalBs: string;
  customer: Customer;
  items: Array<{
    id: string;
    productId: string;
    skuSnapshot: string;
    descriptionSnapshot: string;
    quantity: string;
    unitPriceUsd: string;
    lineTotalUsd: string;
  }>;
}

function PosContent() {
  const searchParams = useSearchParams();
  const quoteIdParam = searchParams.get('quoteId');
  const convertTypeParam = searchParams.get('type') as 'FAC' | 'NE' | null;

  const searchInputRef = useRef<HTMLInputElement>(null);
  const [posTab, setPosTab] = useState<'sale' | 'credit-note' | 'history'>('sale');
  const [exchangeRate, setExchangeRate] = useState<number>(0);

  // Búsqueda productos
  const [productQuery, setProductQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [docType, setDocType] = useState<'FAC' | 'NE'>(convertTypeParam || 'FAC');
  const [activeQuoteId, setActiveQuoteId] = useState<string | null>(quoteIdParam);

  // Clientes
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [customerForm, setCustomerForm] = useState({
    name: '',
    rif: '',
    phone: '',
    address: '',
    isSpecialTaxpayer: false,
  });

  // Pagos
  const [payments, setPayments] = useState<PaymentLine[]>([
    {
      paymentMethod: 'PAGO_MOVIL',
      currency: 'BS',
      amount: 0,
      isForeignCurrency: false,
      referenceNumber: '',
    },
  ]);

  // Documentos recientes y recibo
  const [documents, setDocuments] = useState<CommercialDocument[]>([]);
  const [issuedDoc, setIssuedDoc] = useState<CommercialDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Nota de Crédito
  const [selectedFacId, setSelectedFacId] = useState('');
  const [ncQuantities, setNcQuantities] = useState<Record<string, number>>({});
  const [ncNotes, setNcNotes] = useState('');

  const loadInitial = useCallback(async () => {
    const [rateRes, custRes, docsRes] = await Promise.all([
      apiFetch<{ rate: string }>('/exchange-rate/active'),
      apiFetch<Customer[]>('/customers'),
      apiFetch<CommercialDocument[]>('/pos/documents?limit=30'),
    ]);
    setExchangeRate(Number(rateRes.rate));
    setCustomers(custRes);
    if (custRes.length > 0 && !selectedCustomerId) {
      setSelectedCustomerId(custRes[0].id);
    }
    setDocuments(docsRes);
  }, [selectedCustomerId]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  // Cargar cotización si viene ?quoteId=...
  useEffect(() => {
    if (!quoteIdParam) return;
    apiFetch<{
      id: string;
      customerId: string;
      items: Array<{ product: Product; quantity: string; unitPriceUsd: string }>;
    }>(`/quotes/${quoteIdParam}`)
      .then((q) => {
        setActiveQuoteId(q.id);
        setSelectedCustomerId(q.customerId);
        setCart(
          q.items.map((i) => ({
            product: i.product,
            quantity: Number(i.quantity),
            unitPriceUsd: Number(i.unitPriceUsd),
          })),
        );
      })
      .catch(() => {});
  }, [quoteIdParam]);

  // Atajo de teclado F2 -> foco en lector de código de barras
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!productQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      const res = await apiFetch<{ data: Product[] }>(
        `/inventory/products?search=${encodeURIComponent(productQuery.trim())}&limit=10`,
      );
      setSearchResults(res.data);
    }, 150);
    return () => clearTimeout(timer);
  }, [productQuery]);

  const addToCart = (product: Product) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        return prev.map((c) =>
          c.product.id === product.id ? { ...c, quantity: c.quantity + 1 } : c,
        );
      }
      return [...prev, { product, quantity: 1, unitPriceUsd: Number(product.priceUsd) }];
    });
    setProductQuery('');
    setSearchResults([]);
    searchInputRef.current?.focus();
  };

  const handleBarcodeEnter = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !productQuery.trim()) return;
    e.preventDefault();
    const res = await apiFetch<{ data: Product[] }>(
      `/inventory/products?search=${encodeURIComponent(productQuery.trim())}&limit=5`,
    );
    const exact = res.data.find(
      (p) =>
        p.barcode === productQuery.trim() ||
        p.sku.toUpperCase() === productQuery.trim().toUpperCase(),
    );
    if (exact) {
      addToCart(exact);
    } else if (res.data.length === 1) {
      addToCart(res.data[0]);
    }
  };

  // Cálculos en tiempo real
  const exemptUsd = cart
    .filter((c) => docType === 'NE' || c.product.taxStatus === 'EXENTO')
    .reduce((acc, c) => acc + c.unitPriceUsd * c.quantity, 0);

  const taxableUsd = cart
    .filter((c) => docType === 'FAC' && c.product.taxStatus === 'GRAVADO_16')
    .reduce((acc, c) => acc + c.unitPriceUsd * c.quantity, 0);

  const taxUsd = docType === 'FAC' ? taxableUsd * 0.16 : 0;

  const foreignPaidUsd = payments
    .filter((p) => p.isForeignCurrency && p.paymentMethod !== 'CREDIT')
    .reduce((acc, p) => acc + (p.currency === 'USD' ? p.amount : p.amount / (exchangeRate || 1)), 0);

  const igtfUsd = docType === 'FAC' ? foreignPaidUsd * 0.03 : 0;
  const totalUsd = exemptUsd + taxableUsd + taxUsd + igtfUsd;
  const totalBs = totalUsd * exchangeRate;

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await apiFetch<Customer>('/customers', {
      method: 'POST',
      body: JSON.stringify(customerForm),
    });
    setCustomers((prev) => [...prev, created]);
    setSelectedCustomerId(created.id);
    setShowNewCustomer(false);
    setCustomerForm({ name: '', rif: '', phone: '', address: '', isSpecialTaxpayer: false });
  };

  const handleEmitDocument = async () => {
    setErrorMsg('');
    if (!selectedCustomerId) {
      setErrorMsg('Debe seleccionar un cliente');
      return;
    }
    if (cart.length === 0) {
      setErrorMsg('Agregue al menos un producto al carrito');
      return;
    }
    setBusy(true);
    try {
      const created = await apiFetch<CommercialDocument>('/pos/documents', {
        method: 'POST',
        body: JSON.stringify({
          documentType: docType,
          customerId: selectedCustomerId,
          quoteId: activeQuoteId || undefined,
          items: cart.map((c) => ({
            productId: c.product.id,
            quantity: c.quantity,
            unitPriceUsd: c.unitPriceUsd,
          })),
          payments: payments.map((p) => ({
            ...p,
            amount: Number(p.amount) || 0,
          })),
        }),
      });
      setIssuedDoc(created);
      setCart([]);
      setActiveQuoteId(null);
      loadInitial();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al emitir documento');
    } finally {
      setBusy(false);
    }
  };

  const selectedFac = documents.find((d) => d.id === selectedFacId);

  const handleEmitCreditNote = async () => {
    if (!selectedFac) return;
    setErrorMsg('');
    const itemsToReturn = Object.entries(ncQuantities)
      .filter(([, qty]) => qty > 0)
      .map(([productId, quantity]) => ({ productId, quantity }));

    if (itemsToReturn.length === 0) {
      setErrorMsg('Indique al menos un producto a devolver');
      return;
    }

    setBusy(true);
    try {
      const nc = await apiFetch<CommercialDocument>('/pos/credit-notes', {
        method: 'POST',
        body: JSON.stringify({
          affectedDocumentId: selectedFac.id,
          notes: ncNotes,
          items: itemsToReturn,
        }),
      });
      setIssuedDoc(nc);
      setNcQuantities({});
      setNcNotes('');
      setSelectedFacId('');
      loadInitial();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al emitir Nota de Crédito');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar />

      <main className="flex-1 p-6 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Punto de Venta (POS)</h1>
            <p className="text-sm text-slate-500">
              Presiona <kbd className="px-1.5 py-0.5 bg-slate-200 rounded text-xs">F2</kbd> para
              escanear código de barras • Tasa BCV: Bs. {exchangeRate.toFixed(2)}
            </p>
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => setPosTab('sale')}
              className={`px-4 py-2 rounded-lg text-sm font-medium ${
                posTab === 'sale'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              Caja Rápida (FAC / NE)
            </button>
            <button
              onClick={() => setPosTab('credit-note')}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium ${
                posTab === 'credit-note'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              <RotateCcw className="w-4 h-4" />
              Nota de Crédito (NC)
            </button>
            <button
              onClick={() => setPosTab('history')}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium ${
                posTab === 'history'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              <FileText className="w-4 h-4" />
              Historial
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {errorMsg}
          </div>
        )}

        {/* TAB 1: CAJA RÁPIDA */}
        {posTab === 'sale' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Izquierda: Buscador y Carrito */}
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm relative">
                <div className="relative">
                  <Barcode className="w-5 h-5 text-amber-500 absolute left-3 top-3" />
                  <input
                    ref={searchInputRef}
                    autoFocus
                    type="text"
                    value={productQuery}
                    onChange={(e) => setProductQuery(e.target.value)}
                    onKeyDown={handleBarcodeEnter}
                    placeholder="Escanear código de barras, SKU o escribir descripción..."
                    className="w-full pl-10 pr-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-amber-500"
                  />
                </div>

                {searchResults.length > 0 && (
                  <div className="absolute left-4 right-4 top-16 bg-white border border-slate-200 rounded-xl shadow-xl z-20 max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {searchResults.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => addToCart(p)}
                        className="w-full px-4 py-2.5 text-left hover:bg-amber-50 flex items-center justify-between text-sm"
                      >
                        <div>
                          <div className="font-medium text-slate-900">{p.description}</div>
                          <div className="text-xs text-slate-500">
                            {p.sku} • Stock: {Number(p.currentStock)} {p.unitOfMeasure}
                          </div>
                        </div>
                        <div className="text-right font-mono">
                          <div className="font-bold text-slate-900">
                            ${Number(p.priceUsd).toFixed(2)}
                          </div>
                          <div className="text-xs text-emerald-700">
                            Bs. {p.priceBs.toFixed(2)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Producto</th>
                      <th className="px-4 py-3 text-center">Cant.</th>
                      <th className="px-4 py-3 text-right">Precio $</th>
                      <th className="px-4 py-3 text-right">Subtotal $</th>
                      <th className="px-4 py-3"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cart.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                          Carrito vacío. Escanea o busca un producto para comenzar.
                        </td>
                      </tr>
                    ) : (
                      cart.map((item) => (
                        <tr key={item.product.id}>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900">
                              {item.product.description}
                            </div>
                            <div className="text-xs text-slate-400">
                              {item.product.sku} • {item.product.taxStatus}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <input
                              type="number"
                              step="0.001"
                              min="0.001"
                              value={item.quantity}
                              onChange={(e) => {
                                const val = Math.max(0.001, Number(e.target.value) || 0);
                                setCart((prev) =>
                                  prev.map((c) =>
                                    c.product.id === item.product.id
                                      ? { ...c, quantity: val }
                                      : c,
                                  ),
                                );
                              }}
                              className="w-20 px-2 py-1 text-center border border-slate-300 rounded"
                            />
                          </td>
                          <td className="px-4 py-3 text-right font-mono">
                            ${item.unitPriceUsd.toFixed(2)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold">
                            ${(item.unitPriceUsd * item.quantity).toFixed(2)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              onClick={() =>
                                setCart((prev) =>
                                  prev.filter((c) => c.product.id !== item.product.id),
                                )
                              }
                              className="text-red-500 hover:text-red-700"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Derecha: Cliente, Documento, Pagos y Totales */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase text-slate-500">
                    Tipo de Documento
                  </span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setDocType('FAC')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                        docType === 'FAC'
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      Factura Fiscal (FAC)
                    </button>
                    <button
                      onClick={() => setDocType('NE')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                        docType === 'NE'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      Nota de Entrega (NE)
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold uppercase text-slate-500">
                      Cliente
                    </label>
                    <button
                      onClick={() => setShowNewCustomer(true)}
                      className="flex items-center gap-1 text-xs text-amber-600 hover:text-amber-700 font-medium"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Nuevo Cliente
                    </button>
                  </div>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  >
                    <option value="">Seleccione un cliente...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.rif} — {c.name} {c.isSpecialTaxpayer ? '(Contrib. Especial)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Pagos Multimoneda */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase text-slate-500">
                    Pagos (Bs. / Divisas)
                  </span>
                  <button
                    onClick={() =>
                      setPayments((prev) => [
                        ...prev,
                        {
                          paymentMethod: 'CASH_USD',
                          currency: 'USD',
                          amount: 0,
                          isForeignCurrency: true,
                          referenceNumber: '',
                        },
                      ])
                    }
                    className="flex items-center gap-1 text-xs text-blue-600 font-medium"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar Pago
                  </button>
                </div>

                {payments.map((p, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={p.paymentMethod}
                      onChange={(e) => {
                        const method = e.target.value;
                        const isUsd = method === 'CASH_USD' || method === 'ZELLE_USD';
                        setPayments((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  paymentMethod: method,
                                  currency: isUsd ? 'USD' : 'BS',
                                  isForeignCurrency: isUsd,
                                }
                              : row,
                          ),
                        );
                      }}
                      className="col-span-5 px-2 py-1.5 border border-slate-300 rounded text-xs"
                    >
                      <option value="PAGO_MOVIL">Pago Móvil (Bs.)</option>
                      <option value="POS_CARD">Punto Venta (Bs.)</option>
                      <option value="CASH_BS">Efectivo (Bs.)</option>
                      <option value="TRANSFER_BS">Transferencia (Bs.)</option>
                      <option value="CASH_USD">Efectivo USD (+3% IGTF)</option>
                      <option value="ZELLE_USD">Zelle USD (+3% IGTF)</option>
                      <option value="CREDIT">Crédito / CxC</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Monto"
                      value={p.amount || ''}
                      onChange={(e) => {
                        const val = Number(e.target.value) || 0;
                        setPayments((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, amount: val } : row)),
                        );
                      }}
                      className="col-span-4 px-2 py-1.5 border border-slate-300 rounded text-xs font-mono"
                    />
                    <input
                      placeholder="Ref."
                      value={p.referenceNumber}
                      onChange={(e) => {
                        const ref = e.target.value;
                        setPayments((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, referenceNumber: ref } : row,
                          ),
                        );
                      }}
                      className="col-span-2 px-2 py-1.5 border border-slate-300 rounded text-xs"
                    />
                    <button
                      onClick={() =>
                        setPayments((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="col-span-1 text-red-500 flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Resumen Financiero */}
              <div className="bg-slate-900 text-white p-5 rounded-xl space-y-2 text-sm">
                <div className="flex justify-between text-slate-300">
                  <span>Exento:</span>
                  <span className="font-mono">${exemptUsd.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Base Imponible (16%):</span>
                  <span className="font-mono">${taxableUsd.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>IVA (16%):</span>
                  <span className="font-mono">${taxUsd.toFixed(2)}</span>
                </div>
                {docType === 'FAC' && igtfUsd > 0 && (
                  <div className="flex justify-between text-amber-400">
                    <span>IGTF (3% Divisas):</span>
                    <span className="font-mono">${igtfUsd.toFixed(2)}</span>
                  </div>
                )}
                <div className="border-t border-slate-700 pt-2 flex justify-between text-lg font-bold">
                  <span>Total USD:</span>
                  <span className="font-mono text-amber-400">${totalUsd.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-base font-semibold text-emerald-400">
                  <span>Total Bs.:</span>
                  <span className="font-mono">Bs. {totalBs.toFixed(2)}</span>
                </div>

                <button
                  onClick={handleEmitDocument}
                  disabled={busy}
                  className="w-full mt-3 py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg transition disabled:opacity-50"
                >
                  {busy
                    ? 'Procesando...'
                    : `Emitir ${docType === 'FAC' ? 'Factura Fiscal' : 'Nota de Entrega'}`}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: NOTA DE CRÉDITO */}
        {posTab === 'credit-note' && (
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm max-w-3xl space-y-4">
            <h2 className="text-lg font-bold text-slate-900">
              Emitir Nota de Crédito (Devolución sobre Factura)
            </h2>
            <select
              value={selectedFacId}
              onChange={(e) => {
                setSelectedFacId(e.target.value);
                setNcQuantities({});
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="">Seleccione la Factura Fiscal afectada...</option>
              {documents
                .filter((d) => d.documentType === 'FAC')
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.documentNumber} (Ctrl: {f.controlNumber}) — {f.customer.name} — $
                    {Number(f.totalUsd).toFixed(2)}
                  </option>
                ))}
            </select>

            {selectedFac && (
              <div className="space-y-4">
                <table className="w-full text-sm border border-slate-200 rounded-lg overflow-hidden">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-left">Producto</th>
                      <th className="px-3 py-2 text-right">Facturado</th>
                      <th className="px-3 py-2 text-right">Precio $</th>
                      <th className="px-3 py-2 text-center">Cant. a Devolver</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedFac.items.map((item) => (
                      <tr key={item.id}>
                        <td className="px-3 py-2">
                          <div className="font-medium">{item.descriptionSnapshot}</div>
                          <div className="text-xs text-slate-400">{item.skuSnapshot}</div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {Number(item.quantity)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          ${Number(item.unitPriceUsd).toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-center">
                          <input
                            type="number"
                            step="0.001"
                            min="0"
                            max={Number(item.quantity)}
                            value={ncQuantities[item.productId] || ''}
                            onChange={(e) =>
                              setNcQuantities({
                                ...ncQuantities,
                                [item.productId]: Number(e.target.value) || 0,
                              })
                            }
                            className="w-24 px-2 py-1 border border-slate-300 rounded text-center"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <input
                  placeholder="Motivo de la devolución..."
                  value={ncNotes}
                  onChange={(e) => setNcNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />

                <button
                  onClick={handleEmitCreditNote}
                  disabled={busy}
                  className="px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white font-semibold rounded-lg text-sm"
                >
                  Emitir Nota de Crédito y Reingresar Stock
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: HISTORIAL */}
        {posTab === 'history' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Fecha</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">N° Documento</th>
                  <th className="px-4 py-3">N° Control</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3 text-right">Total USD</th>
                  <th className="px-4 py-3 text-right">Total Bs.</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {documents.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(d.issuedAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-bold ${
                          d.documentType === 'FAC'
                            ? 'bg-amber-100 text-amber-800'
                            : d.documentType === 'NC'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-blue-100 text-blue-700'
                        }`}
                      >
                        {d.documentType}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold">
                      {d.documentNumber}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {d.controlNumber || '-'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{d.customer.name}</div>
                      <div className="text-xs text-slate-400">{d.customer.rif}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold">
                      ${Number(d.totalUsd).toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-700">
                      Bs. {Number(d.totalBs).toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => setIssuedDoc(d)}
                        className="text-xs text-slate-600 hover:text-slate-900 underline"
                      >
                        Ver
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* MODAL NUEVO CLIENTE */}
      {showNewCustomer && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold">Nuevo Cliente</h3>
              <button onClick={() => setShowNewCustomer(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateCustomer} className="space-y-3 text-sm">
              <input
                required
                placeholder="Nombre o Razón Social *"
                value={customerForm.name}
                onChange={(e) =>
                  setCustomerForm({ ...customerForm, name: e.target.value })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <input
                required
                placeholder="RIF (Ej: J-07502440-0) *"
                value={customerForm.rif}
                onChange={(e) =>
                  setCustomerForm({ ...customerForm, rif: e.target.value })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <input
                placeholder="Teléfono (Ej: 04141234567)"
                value={customerForm.phone}
                onChange={(e) =>
                  setCustomerForm({ ...customerForm, phone: e.target.value })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <input
                placeholder="Dirección fiscal"
                value={customerForm.address}
                onChange={(e) =>
                  setCustomerForm({ ...customerForm, address: e.target.value })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <label className="flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={customerForm.isSpecialTaxpayer}
                  onChange={(e) =>
                    setCustomerForm({
                      ...customerForm,
                      isSpecialTaxpayer: e.target.checked,
                    })
                  }
                />
                Contribuyente Especial
              </label>
              <button
                type="submit"
                className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-lg"
              >
                Guardar Cliente
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL COMPROBANTE IMPRIMIBLE */}
      {issuedDoc && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-700 font-bold">
                <CheckCircle2 className="w-5 h-5" />
                Documento {issuedDoc.documentNumber} Emitido
              </div>
              <button onClick={() => setIssuedDoc(null)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div className="border border-slate-200 rounded-lg p-4 text-xs space-y-2">
              <div className="text-center font-bold text-sm">FERREELECTRIC EL BOSQUE</div>
              <div className="flex justify-between">
                <span>Documento: {issuedDoc.documentNumber}</span>
                <span>Control: {issuedDoc.controlNumber || 'N/A'}</span>
              </div>
              <div>
                Cliente: {issuedDoc.customer.name} ({issuedDoc.customer.rif})
              </div>
              <div className="border-t border-slate-200 pt-2 space-y-1">
                {issuedDoc.items.map((i) => (
                  <div key={i.id} className="flex justify-between">
                    <span>
                      {Number(i.quantity)} x {i.descriptionSnapshot}
                    </span>
                    <span className="font-mono">${Number(i.lineTotalUsd).toFixed(2)}</span>
                  </div>
                ))}
              </div>
              <div className="border-t border-slate-200 pt-2 font-bold flex justify-between text-sm">
                <span>TOTAL:</span>
                <span>
                  ${Number(issuedDoc.totalUsd).toFixed(2)} / Bs.{' '}
                  {Number(issuedDoc.totalBs).toFixed(2)}
                </span>
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => window.print()}
                className="flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-lg text-sm"
              >
                <Printer className="w-4 h-4" />
                Imprimir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PosPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">Cargando POS...</div>}>
      <PosContent />
    </Suspense>
  );
}
