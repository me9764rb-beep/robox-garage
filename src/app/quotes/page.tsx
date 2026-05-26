'use client'

import { useState, useEffect, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import { Plus, Pencil, Trash2, X, LogOut } from 'lucide-react'

type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'rejected' | 'expired'

interface QuoteItem {
  name: string
  quantity: number
  unit_price: number
}

interface Vehicle {
  id: string
  make: string
  model: string
  year: number | null
  license_plate: string
}

interface Quote {
  id: string
  quote_number: number
  vehicle_id: string | null
  title: string
  notes: string | null
  status: QuoteStatus
  items: QuoteItem[]
  labor_cost: number
  total_cost: number
  package_price: number | null
  owner_id: string
  created_at: string
  vehicles?: Vehicle | null
}

const STATUS_LABELS: Record<QuoteStatus, string> = {
  draft: 'טיוטה',
  sent: 'נשלח',
  accepted: 'התקבל',
  rejected: 'נדחה',
  expired: 'פג תוקף',
}

const STATUS_COLORS: Record<QuoteStatus, string> = {
  draft: 'bg-gray-100 text-gray-600',
  sent: 'bg-blue-100 text-blue-700',
  accepted: 'bg-green-100 text-green-700',
  rejected: 'bg-red-100 text-red-700',
  expired: 'bg-orange-100 text-orange-700',
}

function formatCurrency(amount: number): string {
  return `₪${Number(amount).toLocaleString('he-IL', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('he-IL', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

const EMPTY_FORM = {
  title: '',
  vehicle_id: '',
  status: 'draft' as QuoteStatus,
  notes: '',
  items: [] as QuoteItem[],
  labor_cost: 0,
  package_price: '',
}

type FormState = typeof EMPTY_FORM

function calcTotal(form: FormState): number {
  if (form.package_price !== '' && !isNaN(Number(form.package_price))) {
    return Number(form.package_price)
  }
  const itemsTotal = form.items.reduce((sum, item) => sum + item.quantity * item.unit_price, 0)
  return itemsTotal + Number(form.labor_cost || 0)
}

export default function QuotesPage() {
  const supabase = createClient()
  const router = useRouter()

  const [quotes, setQuotes] = useState<Quote[]>([])
  const [vehicles, setVehicles] = useState<Vehicle[]>([])
  const [userEmail, setUserEmail] = useState('')
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState('')

  const [modalOpen, setModalOpen] = useState(false)
  const [editingQuote, setEditingQuote] = useState<Quote | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  const [deleteTarget, setDeleteTarget] = useState<Quote | null>(null)
  const [deleting, setDeleting] = useState(false)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<QuoteStatus | ''>('')

  const loadData = useCallback(async () => {
    setLoading(true)
    const [quotesRes, vehiclesRes, userRes] = await Promise.all([
      supabase
        .from('quotes')
        .select('*, vehicles(id, make, model, year, license_plate)')
        .order('quote_number', { ascending: false }),
      supabase
        .from('vehicles')
        .select('id, make, model, year, license_plate')
        .order('license_plate'),
      supabase.auth.getUser(),
    ])

    if (quotesRes.error) setPageError(quotesRes.error.message)
    else setQuotes(quotesRes.data as Quote[])

    if (!vehiclesRes.error) setVehicles(vehiclesRes.data as Vehicle[])
    if (userRes.data.user) setUserEmail(userRes.data.user.email ?? '')

    setLoading(false)
  }, [supabase])

  useEffect(() => { loadData() }, [loadData])

  function openCreate() {
    setEditingQuote(null)
    setForm(EMPTY_FORM)
    setFormError('')
    setModalOpen(true)
  }

  function openEdit(quote: Quote) {
    setEditingQuote(quote)
    setForm({
      title: quote.title,
      vehicle_id: quote.vehicle_id ?? '',
      status: quote.status,
      notes: quote.notes ?? '',
      items: Array.isArray(quote.items) ? quote.items : [],
      labor_cost: Number(quote.labor_cost) || 0,
      package_price: quote.package_price !== null ? String(quote.package_price) : '',
    })
    setFormError('')
    setModalOpen(true)
  }

  function closeModal() {
    setModalOpen(false)
    setEditingQuote(null)
    setForm(EMPTY_FORM)
    setFormError('')
  }

  async function handleSave() {
    if (!form.title.trim()) {
      setFormError('חובה להזין כותרת')
      return
    }
    setSaving(true)
    setFormError('')

    const total = calcTotal(form)
    const payload = {
      title: form.title.trim(),
      vehicle_id: form.vehicle_id || null,
      status: form.status,
      notes: form.notes.trim() || null,
      items: form.items,
      labor_cost: Number(form.labor_cost) || 0,
      package_price: form.package_price !== '' ? Number(form.package_price) : null,
      total_cost: total,
      updated_at: new Date().toISOString(),
    }

    if (editingQuote) {
      const { error } = await supabase.from('quotes').update(payload).eq('id', editingQuote.id)
      if (error) { setFormError(error.message); setSaving(false); return }
    } else {
      const { data: { user } } = await supabase.auth.getUser()
      const { error } = await supabase.from('quotes').insert({ ...payload, owner_id: user!.id })
      if (error) { setFormError(error.message); setSaving(false); return }
    }

    setSaving(false)
    closeModal()
    loadData()
  }

  async function handleDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    const { error } = await supabase.from('quotes').delete().eq('id', deleteTarget.id)
    if (error) {
      setPageError(error.message)
    } else {
      setQuotes(prev => prev.filter(q => q.id !== deleteTarget!.id))
    }
    setDeleting(false)
    setDeleteTarget(null)
  }

  async function handleLogout() {
    await supabase.auth.signOut()
    router.push('/login')
  }

  function addItem() {
    setForm(f => ({ ...f, items: [...f.items, { name: '', quantity: 1, unit_price: 0 }] }))
  }

  function removeItem(index: number) {
    setForm(f => ({ ...f, items: f.items.filter((_, i) => i !== index) }))
  }

  function updateItem(index: number, field: keyof QuoteItem, value: string | number) {
    setForm(f => ({
      ...f,
      items: f.items.map((item, i) =>
        i === index ? { ...item, [field]: field === 'name' ? value : Number(value) } : item
      ),
    }))
  }

  const filteredQuotes = quotes.filter(q => {
    const matchSearch =
      !search ||
      q.title.includes(search) ||
      String(q.quote_number).includes(search) ||
      (q.vehicles?.license_plate ?? '').includes(search)
    const matchStatus = !statusFilter || q.status === statusFilter
    return matchSearch && matchStatus
  })

  return (
    <div className="min-h-screen bg-gray-50" dir="rtl">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-2xl">🔧</span>
            <h1 className="text-xl font-bold text-gray-900">רובוקס גראז׳</h1>
          </div>
          <div className="flex items-center gap-4">
            {userEmail && <span className="text-sm text-gray-400 hidden sm:block">{userEmail}</span>}
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition-colors"
            >
              <LogOut size={16} />
              יציאה
            </button>
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Page title */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">הצעות מחיר</h2>
            <p className="text-sm text-gray-400 mt-0.5">{quotes.length} הצעות בסך הכל</p>
          </div>
          <button
            onClick={openCreate}
            className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2.5 rounded-xl hover:bg-blue-700 transition-colors font-medium text-sm shadow-sm"
          >
            <Plus size={18} />
            הצעה חדשה
          </button>
        </div>

        {/* Filters */}
        <div className="flex gap-3 mb-6">
          <input
            type="text"
            placeholder="חיפוש לפי כותרת, מספר או לוחית..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="flex-1 border border-gray-200 rounded-xl px-4 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm"
          />
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as QuoteStatus | '')}
            className="border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm"
          >
            <option value="">כל הסטטוסים</option>
            {(Object.keys(STATUS_LABELS) as QuoteStatus[]).map(s => (
              <option key={s} value={s}>{STATUS_LABELS[s]}</option>
            ))}
          </select>
        </div>

        {pageError && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl mb-4 text-sm">
            {pageError}
          </div>
        )}

        {/* Table */}
        {loading ? (
          <div className="text-center py-20 text-gray-400">
            <div className="text-4xl mb-3 animate-pulse">🔧</div>
            <p>טוען הצעות מחיר...</p>
          </div>
        ) : filteredQuotes.length === 0 ? (
          <div className="text-center py-20 text-gray-400 bg-white rounded-2xl border border-gray-200 shadow-sm">
            <div className="text-4xl mb-3">📋</div>
            <p className="text-base font-medium text-gray-600 mb-1">
              {search || statusFilter ? 'לא נמצאו תוצאות' : 'אין הצעות מחיר עדיין'}
            </p>
            <p className="text-sm">
              {search || statusFilter ? 'נסה לשנות את הסינון' : 'לחץ על "הצעה חדשה" כדי להתחיל'}
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr>
                    <th className="text-right px-5 py-3.5 font-medium text-gray-500">#</th>
                    <th className="text-right px-5 py-3.5 font-medium text-gray-500">כותרת</th>
                    <th className="text-right px-5 py-3.5 font-medium text-gray-500">רכב</th>
                    <th className="text-right px-5 py-3.5 font-medium text-gray-500">סטטוס</th>
                    <th className="text-right px-5 py-3.5 font-medium text-gray-500">סה״כ</th>
                    <th className="text-right px-5 py-3.5 font-medium text-gray-500">תאריך</th>
                    <th className="px-5 py-3.5 w-20"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {filteredQuotes.map(quote => (
                    <tr key={quote.id} className="hover:bg-gray-50/50 transition-colors group">
                      <td className="px-5 py-4 font-mono text-gray-400 text-xs">{quote.quote_number}</td>
                      <td className="px-5 py-4">
                        <div className="font-medium text-gray-900">{quote.title}</div>
                        {quote.notes && (
                          <div className="text-gray-400 text-xs mt-0.5 truncate max-w-[220px]">{quote.notes}</div>
                        )}
                      </td>
                      <td className="px-5 py-4 text-gray-600">
                        {quote.vehicles ? (
                          <div>
                            <div className="font-medium">{quote.vehicles.make} {quote.vehicles.model}</div>
                            <div className="text-gray-400 text-xs">{quote.vehicles.license_plate}</div>
                          </div>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[quote.status]}`}>
                          {STATUS_LABELS[quote.status]}
                        </span>
                      </td>
                      <td className="px-5 py-4 font-semibold text-gray-900">
                        {formatCurrency(quote.total_cost)}
                      </td>
                      <td className="px-5 py-4 text-gray-400 text-xs">{formatDate(quote.created_at)}</td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-1 justify-end opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => openEdit(quote)}
                            className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                            title="עריכה"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            onClick={() => setDeleteTarget(quote)}
                            className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            title="מחיקה"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-start justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-2xl my-8 shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">
                {editingQuote ? `עריכת הצעה #${editingQuote.quote_number}` : 'הצעת מחיר חדשה'}
              </h3>
              <button onClick={closeModal} className="text-gray-400 hover:text-gray-600 transition-colors">
                <X size={20} />
              </button>
            </div>

            <div className="px-6 py-5 space-y-5">
              {formError && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 rounded-xl text-sm">
                  {formError}
                </div>
              )}

              {/* Title */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">כותרת *</label>
                <input
                  type="text"
                  value={form.title}
                  onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                  placeholder="לדוגמה: טיפול שמן, ברקסים קידמיים..."
                  autoFocus
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                />
              </div>

              {/* Vehicle + Status */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">רכב</label>
                  <select
                    value={form.vehicle_id}
                    onChange={e => setForm(f => ({ ...f, vehicle_id: e.target.value }))}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm bg-white"
                  >
                    <option value="">ללא רכב</option>
                    {vehicles.map(v => (
                      <option key={v.id} value={v.id}>
                        {v.license_plate} — {v.make} {v.model}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">סטטוס</label>
                  <select
                    value={form.status}
                    onChange={e => setForm(f => ({ ...f, status: e.target.value as QuoteStatus }))}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm bg-white"
                  >
                    {(Object.entries(STATUS_LABELS) as [QuoteStatus, string][]).map(([val, label]) => (
                      <option key={val} value={val}>{label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">הערות</label>
                <textarea
                  value={form.notes}
                  onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                  placeholder="הערות נוספות..."
                  rows={2}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm resize-none"
                />
              </div>

              {/* Items */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-medium text-gray-700">פריטים</label>
                  <button
                    onClick={addItem}
                    className="text-sm text-blue-600 hover:text-blue-700 font-medium flex items-center gap-1 transition-colors"
                  >
                    <Plus size={14} />
                    הוסף פריט
                  </button>
                </div>

                {form.items.length > 0 ? (
                  <div className="border border-gray-200 rounded-xl overflow-hidden">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50 border-b border-gray-100">
                        <tr>
                          <th className="text-right px-3 py-2 font-medium text-gray-500">שם</th>
                          <th className="text-right px-3 py-2 font-medium text-gray-500 w-20">כמות</th>
                          <th className="text-right px-3 py-2 font-medium text-gray-500 w-28">מחיר יח׳</th>
                          <th className="text-right px-3 py-2 font-medium text-gray-500 w-24">סה״כ</th>
                          <th className="w-8"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {form.items.map((item, i) => (
                          <tr key={i}>
                            <td className="px-3 py-2">
                              <input
                                type="text"
                                value={item.name}
                                onChange={e => updateItem(i, 'name', e.target.value)}
                                placeholder="שם הפריט"
                                className="w-full focus:outline-none text-sm bg-transparent"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                min="1"
                                value={item.quantity}
                                onChange={e => updateItem(i, 'quantity', e.target.value)}
                                className="w-full focus:outline-none text-sm bg-transparent"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                min="0"
                                value={item.unit_price}
                                onChange={e => updateItem(i, 'unit_price', e.target.value)}
                                className="w-full focus:outline-none text-sm bg-transparent"
                              />
                            </td>
                            <td className="px-3 py-2 text-gray-500 text-xs">
                              {formatCurrency(item.quantity * item.unit_price)}
                            </td>
                            <td className="px-2 py-2">
                              <button
                                onClick={() => removeItem(i)}
                                className="text-gray-300 hover:text-red-500 transition-colors"
                              >
                                <X size={14} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="border border-dashed border-gray-200 rounded-xl py-5 text-center text-sm text-gray-400">
                    אין פריטים — לחץ &quot;הוסף פריט&quot; להוספה
                  </div>
                )}
              </div>

              {/* Costs */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">עלות עבודה (₪)</label>
                  <input
                    type="number"
                    min="0"
                    value={form.labor_cost}
                    onChange={e => setForm(f => ({ ...f, labor_cost: Number(e.target.value) }))}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">
                    מחיר חבילה (₪)
                    <span className="text-gray-400 font-normal"> — מחליף חישוב אוטומטי</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.package_price}
                    onChange={e => setForm(f => ({ ...f, package_price: e.target.value }))}
                    placeholder="אופציונלי"
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm placeholder-gray-300"
                  />
                </div>
              </div>

              {/* Total */}
              <div className="bg-blue-50 border border-blue-100 rounded-xl px-5 py-3.5 flex items-center justify-between">
                <span className="text-sm font-medium text-blue-700">סה״כ לתשלום</span>
                <span className="text-2xl font-bold text-blue-800">{formatCurrency(calcTotal(form))}</span>
              </div>
            </div>

            {/* Modal footer */}
            <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-100">
              <button
                onClick={closeModal}
                className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700 font-medium transition-colors"
              >
                ביטול
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-5 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-50 font-medium text-sm transition-colors shadow-sm"
              >
                {saving ? 'שומר...' : editingQuote ? 'עדכן הצעה' : 'צור הצעה'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl p-6">
            <div className="flex items-start gap-3 mb-4">
              <div className="w-10 h-10 bg-red-100 rounded-xl flex items-center justify-center flex-shrink-0">
                <Trash2 size={18} className="text-red-600" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">מחיקת הצעה</h3>
                <p className="text-sm text-gray-500 mt-0.5">
                  הצעה #{deleteTarget.quote_number} — &quot;{deleteTarget.title}&quot;
                </p>
              </div>
            </div>
            <p className="text-sm text-gray-600 mb-5">
              האם אתה בטוח? פעולה זו לא ניתנת לביטול.
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700 font-medium transition-colors"
              >
                ביטול
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="px-4 py-2 bg-red-600 text-white rounded-xl hover:bg-red-700 disabled:opacity-50 font-medium text-sm transition-colors"
              >
                {deleting ? 'מוחק...' : 'מחק'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
