'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Package, AlertTriangle, Edit2, Trash2, X, Save, ShoppingCart } from 'lucide-react'
import { useInventoryStore, useLocationStore, BRANCHES } from '@/store/locationStore'
import type { InventoryProduct, ReorderStatus } from '@/store/locationStore'

// ── Status config ──────────────────────────────────────────────────────────────
const REORDER_STATUSES: { value: ReorderStatus; label: string; bg: string; color: string }[] = [
  { value: 'ordered',   label: 'Ordered',   bg: 'var(--accent-light)', color: 'var(--accent)'      },
  { value: 'received',  label: 'Received',  bg: 'var(--success-bg)',   color: 'var(--success-text)' },
  { value: 'cancelled', label: 'Cancelled', bg: 'var(--danger-bg)',    color: 'var(--danger)'       },
]

function StatusBadge({ status }: { status: ReorderStatus }) {
  const cfg = REORDER_STATUSES.find(s => s.value === status) ?? REORDER_STATUSES[0]
  return (
    <span className="px-2.5 py-1 rounded-full text-xs font-semibold capitalize"
      style={{ background: cfg.bg, color: cfg.color }}>
      {cfg.label}
    </span>
  )
}

export default function ReorderPage() {
  const { branchId }                 = useLocationStore()
  const activeBranch                 = BRANCHES.find(b => b.id === branchId) ?? BRANCHES[0]
  const { allProducts, setProducts } = useInventoryStore()

  const products     = allProducts[branchId]
  const reorderItems = products.filter(p => p.reorderRequested)

  // ── Edit modal state ──────────────────────────────────────────────────────
  const [editProduct, setEditProduct] = useState<InventoryProduct | null>(null)
  const [form, setForm] = useState({
    name: '', category: '', stock: '', minThreshold: '',
    supplier: '', lastOrderDate: '', costPrice: '', sellingPrice: '',
    reorderStatus: 'ordered' as ReorderStatus,
  })

  const openEdit = (p: InventoryProduct) => {
    setEditProduct(p)
    setForm({
      name: p.name, category: p.category,
      stock: String(p.stock), minThreshold: String(p.minThreshold),
      supplier: p.supplier, lastOrderDate: p.lastOrderDate,
      costPrice: String(p.costPrice), sellingPrice: String(p.sellingPrice),
      reorderStatus: p.reorderStatus,
    })
  }

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editProduct) return
    setProducts(branchId, prev => prev.map(p =>
      p.id === editProduct.id ? {
        ...p,
        name: form.name, category: form.category,
        stock: Number(form.stock), minThreshold: Number(form.minThreshold),
        supplier: form.supplier, lastOrderDate: form.lastOrderDate,
        costPrice: Number(form.costPrice), sellingPrice: Number(form.sellingPrice),
        reorderStatus: form.reorderStatus,
      } : p
    ))
    setEditProduct(null)
  }

  // Remove from reorder list (keeps product in inventory)
  const handleRemove = (id: number) => {
    if (!confirm('Remove this item from the reorder list?')) return
    setProducts(branchId, prev => prev.map(p =>
      p.id === id ? { ...p, reorderRequested: false } : p
    ))
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-2">
        <ShoppingCart size={18} style={{ color: 'var(--accent)' }} />
        <h1 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>Reorder Items</h1>
        <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
          style={{ background: 'var(--accent-light)', color: 'var(--accent)' }}>
          {activeBranch.short}
        </span>
      </div>

      {/* Alert banner */}
      {reorderItems.length > 0 && (
        <div className="rounded-2xl p-4 flex items-center gap-2"
          style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger)' }}>
          <AlertTriangle size={16} style={{ color: 'var(--danger)' }} />
          <span className="text-sm font-semibold" style={{ color: 'var(--danger)' }}>
            {reorderItems.length} item{reorderItems.length !== 1 ? 's' : ''} pending reorder
          </span>
        </div>
      )}

      {/* Edit Modal */}
      {editProduct && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background-secondary/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl shadow-xl"
            style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}>
            <div className="h-1 bg-gradient-to-r from-accent-dark to-accent" />
            <div className="p-6">
              <div className="flex items-center justify-between mb-5">
                <h2 className="font-bold text-base" style={{ color: 'var(--text-primary)' }}>Edit Reorder Item</h2>
                <button onClick={() => setEditProduct(null)} className="p-1.5 rounded-lg"
                  style={{ color: 'var(--text-secondary)' }}>
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleSave} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  {/* Text / number fields */}
                  {([
                    ['Product Name',       'name',          'text'],
                    ['Category',           'category',      'text'],
                    ['Current Stock',      'stock',         'number'],
                    ['Reorder Level',      'minThreshold',  'number'],
                    ['Supplier',           'supplier',      'text'],
                    ['Last Order Date',    'lastOrderDate', 'date'],
                    ['Cost Price (₹)',     'costPrice',     'number'],
                    ['Selling Price (₹)', 'sellingPrice',  'number'],
                  ] as const).map(([label, key, type]) => (
                    <div key={key}>
                      <label className="block text-xs font-semibold mb-1.5"
                        style={{ color: 'var(--text-secondary)' }}>{label}</label>
                      <input
                        type={type}
                        value={(form as Record<string, string>)[key]}
                        onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
                        className="w-full px-3 py-2.5 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-accent"
                        style={{ border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                      />
                    </div>
                  ))}

                  {/* Status select — spans full row */}
                  <div className="col-span-2">
                    <label className="block text-xs font-semibold mb-1.5"
                      style={{ color: 'var(--text-secondary)' }}>Status</label>
                    <select
                      value={form.reorderStatus}
                      onChange={e => setForm(f => ({ ...f, reorderStatus: e.target.value as ReorderStatus }))}
                      className="w-full px-3 py-2.5 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-accent"
                      style={{ border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                    >
                      {REORDER_STATUSES.map(s => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex gap-3 pt-2">
                  <button type="button" onClick={() => setEditProduct(null)}
                    className="flex-1 py-2.5 rounded-xl text-sm font-semibold"
                    style={{ border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
                    Cancel
                  </button>
                  <button type="submit"
                    className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-white text-sm font-semibold"
                    style={{ background: '#6F5AA3' }}>
                    <Save size={13} /> Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Table — Product · Current Stock · Reorder Level · Category · Supplier · Last Order · Cost · Selling · Status · Action */}
      <div className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}>
        <div className="h-0.5 bg-gradient-to-r from-accent-dark via-accent to-[var(--accent-light)]" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)', background: 'var(--hover)' }}>
                {['Product', 'Current Stock', 'Reorder Level', 'Category', 'Supplier', 'Last Order', 'Cost', 'Selling', 'Status', 'Action'].map(h => (
                  <th key={h} className="text-left px-4 py-3.5 text-xs font-semibold whitespace-nowrap"
                    style={{ color: 'var(--text-secondary)' }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {reorderItems.map(item => {
                const isOut = item.stock === 0
                return (
                  <tr key={item.id} style={{ borderBottom: '1px solid var(--border)' }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--hover)')}
                    onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>

                    {/* Product */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center"
                          style={{ background: 'var(--accent-light)' }}>
                          <Package size={14} style={{ color: 'var(--accent)' }} />
                        </div>
                        <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>{item.name}</span>
                      </div>
                    </td>

                    {/* Current Stock */}
                    <td className="px-4 py-3">
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold"
                        style={{
                          background: isOut ? 'var(--danger-bg)' : 'var(--warning-bg)',
                          color:      isOut ? 'var(--danger)' : 'var(--warning-text)',
                        }}>
                        {item.stock} {item.unit}
                      </span>
                    </td>

                    {/* Reorder Level */}
                    <td className="px-4 py-3 text-sm" style={{ color: 'var(--text-secondary)' }}>
                      {item.minThreshold} {item.unit}
                    </td>

                    {/* Category */}
                    <td className="px-4 py-3">
                      <span className="text-xs px-2 py-1 rounded-full"
                        style={{ background: 'var(--hover)', color: 'var(--text-secondary)' }}>
                        {item.category}
                      </span>
                    </td>

                    {/* Supplier */}
                    <td className="px-4 py-3 text-sm" style={{ color: 'var(--text-secondary)' }}>{item.supplier}</td>

                    {/* Last Order */}
                    <td className="px-4 py-3 text-xs" style={{ color: 'var(--text-secondary)' }}>{item.lastOrderDate}</td>

                    {/* Cost */}
                    <td className="px-4 py-3 text-sm" style={{ color: 'var(--text-secondary)' }}>₹{item.costPrice}</td>

                    {/* Selling */}
                    <td className="px-4 py-3 text-sm font-semibold" style={{ color: 'var(--accent)' }}>₹{item.sellingPrice}</td>

                    {/* Status */}
                    <td className="px-4 py-3">
                      <StatusBadge status={item.reorderStatus} />
                    </td>

                    {/* Action */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button onClick={() => openEdit(item)} className="p-1.5 rounded-lg transition"
                          style={{ background: 'var(--hover)' }}>
                          <Edit2 size={14} style={{ color: 'var(--text-secondary)' }} />
                        </button>
                        <button onClick={() => handleRemove(item.id)}
                          className="p-1.5 rounded-lg transition hover:bg-danger-bg dark:hover:bg-red-900/20">
                          <Trash2 size={14} className="text-danger" />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}

              {reorderItems.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-4 py-14 text-center text-sm" style={{ color: 'var(--text-secondary)' }}>
                    No reorder items for {activeBranch.short}. Use the <strong>Order</strong> button on low-stock items in the Inventory page.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
