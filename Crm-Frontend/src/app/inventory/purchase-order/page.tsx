'use client'

import { useState } from 'react'
import { ShoppingCart, Plus, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { useInventoryStore, useLocationStore } from '@/store/locationStore'

export default function PurchaseOrderPage() {
  const { branchId }                 = useLocationStore()
  const { allProducts, setProducts } = useInventoryStore()

  // Derive unique suppliers and real product list from the live inventory store
  const products  = allProducts[branchId]
  const suppliers = Array.from(new Set(products.map(p => p.supplier).filter(Boolean)))

  const [supplier,  setSupplier]  = useState('')
  const [orderDate, setOrderDate] = useState(new Date().toISOString().split('T')[0])
  const [items, setItems] = useState([{ productId: '', quantity: '', price: '' }])

  const addItem    = () => setItems(prev => [...prev, { productId: '', quantity: '', price: '' }])
  const removeItem = (index: number) => setItems(prev => prev.filter((_, i) => i !== index))

  const updateItem = (index: number, field: string, value: string) =>
    setItems(prev => prev.map((item, i) => i === index ? { ...item, [field]: value } : item))

  // Auto-fill cost price when product is selected
  const handleProductSelect = (index: number, productId: string) => {
    const product = products.find(p => String(p.id) === productId)
    setItems(prev => prev.map((item, i) =>
      i === index
        ? { ...item, productId, price: product ? String(product.costPrice) : '' }
        : item
    ))
  }

  const calculateTotal = () =>
    items.reduce((sum, item) => {
      const qty   = parseFloat(item.quantity) || 0
      const price = parseFloat(item.price)    || 0
      return sum + qty * price
    }, 0)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    // Validate all items have a product selected
    const invalid = items.some(item => !item.productId || !item.quantity || !item.price)
    if (invalid) {
      toast.error('Please complete all item rows before submitting.')
      return
    }

    // Update the inventory store: add ordered quantity to current stock and
    // mark reorderRequested as false since the order has been placed.
    items.forEach(item => {
      const id  = Number(item.productId)
      const qty = parseInt(item.quantity) || 0
      setProducts(branchId, prev =>
        prev.map(p =>
          p.id === id
            ? { ...p, stock: p.stock + qty, reorderRequested: false, lastOrderDate: orderDate }
            : p
        )
      )
    })

    toast.success(`Purchase order placed with ${supplier} — stock updated.`)

    // Reset the form
    setSupplier('')
    setOrderDate(new Date().toISOString().split('T')[0])
    setItems([{ productId: '', quantity: '', price: '' }])
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>Create Purchase Order</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>Order new inventory items for this branch</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Order Details */}
        <div className="rounded-2xl p-6" style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}>
          <h2 className="text-lg font-semibold mb-4" style={{ color: 'var(--text-primary)' }}>Order Details</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold mb-2" style={{ color: 'var(--text-primary)' }}>Supplier *</label>
              <select
                required
                value={supplier}
                onChange={e => setSupplier(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl text-sm"
                style={{ background: 'var(--hover)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
              >
                <option value="">Select supplier</option>
                {suppliers.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold mb-2" style={{ color: 'var(--text-primary)' }}>Order Date *</label>
              <input
                required
                type="date"
                value={orderDate}
                onChange={e => setOrderDate(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl text-sm"
                style={{ background: 'var(--hover)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
              />
            </div>
          </div>
        </div>

        {/* Order Items */}
        <div className="rounded-2xl p-6" style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>Order Items</h2>
            <button
              type="button"
              onClick={addItem}
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold text-white transition"
              style={{ background: 'var(--accent)' }}
            >
              <Plus size={14} /> Add Item
            </button>
          </div>

          <div className="space-y-3">
            {items.map((item, index) => (
              <div key={index} className="grid grid-cols-12 gap-3 items-end">
                {/* Product */}
                <div className="col-span-12 sm:col-span-5">
                  <label className={`block text-xs font-semibold mb-1.5 ${index > 0 ? 'sm:hidden' : ''}`} style={{ color: 'var(--text-secondary)' }}>Product</label>
                  <select
                    required
                    value={item.productId}
                    onChange={e => handleProductSelect(index, e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm"
                    style={{ background: 'var(--hover)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
                  >
                    <option value="">Select product</option>
                    {products.map(p => (
                      <option key={p.id} value={String(p.id)}>
                        {p.name} ({p.stock} {p.unit} in stock)
                      </option>
                    ))}
                  </select>
                </div>

                {/* Quantity */}
                <div className="col-span-5 sm:col-span-3">
                  <label className={`block text-xs font-semibold mb-1.5 ${index > 0 ? 'sm:hidden' : ''}`} style={{ color: 'var(--text-secondary)' }}>Quantity</label>
                  <input
                    required
                    type="number"
                    min="1"
                    value={item.quantity}
                    onChange={e => updateItem(index, 'quantity', e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-lg text-sm"
                    style={{ background: 'var(--hover)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
                  />
                </div>

                {/* Unit Cost */}
                <div className="col-span-5 sm:col-span-3">
                  <label className={`block text-xs font-semibold mb-1.5 ${index > 0 ? 'sm:hidden' : ''}`} style={{ color: 'var(--text-secondary)' }}>Cost Price (₹)</label>
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={item.price}
                    onChange={e => updateItem(index, 'price', e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 rounded-lg text-sm"
                    style={{ background: 'var(--hover)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
                  />
                </div>

                {/* Remove */}
                <div className="col-span-2 sm:col-span-1">
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeItem(index)}
                      className="w-full flex items-center justify-center p-2 rounded-lg transition"
                      style={{ background: '#D8838518', color: '#D88385' }}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Total */}
          <div className="mt-6 pt-4" style={{ borderTop: '1px solid var(--border)' }}>
            <div className="flex justify-between items-center">
              <span className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>Total Amount:</span>
              <span className="text-2xl font-bold" style={{ color: 'var(--accent)' }}>₹{calculateTotal().toFixed(2)}</span>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-3">
          <button
            type="submit"
            className="flex items-center gap-2 px-6 py-3 rounded-xl text-white font-semibold transition"
            style={{ background: 'var(--accent)' }}
          >
            <ShoppingCart size={16} /> Create Order
          </button>
          <button
            type="button"
            onClick={() => window.history.back()}
            className="px-6 py-3 rounded-xl font-semibold transition"
            style={{ background: 'var(--hover)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  )
}
