'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import {
  Save, Building, Clock, Gift, Bell, User, Lock, ChevronRight, MessageCircle,
  RotateCcw, ShieldCheck, Check, type LucideIcon,
} from 'lucide-react'
import { useAuthStore } from '@/store/authStore'
import ProfileSettingsPage from '@/app/settings/profile/page'
import SecuritySettingsPage from '@/app/settings/security/page'
import NotificationSettingsPage from '@/app/settings/notifications/page'

// ─── Section list (drives the quick-jump bar and the section headers) ─────────

const SECTIONS: { id: string; label: string; description: string; icon: LucideIcon; tone: string }[] = [
  { id: 'profile',       label: 'Profile',          description: 'Your photo and personal details',          icon: User,     tone: '#6F5AA3' },
  { id: 'security',      label: 'Security',         description: 'Change your login password',               icon: Lock,     tone: '#C7923E' },
  { id: 'salon',         label: 'Salon',            description: 'Name, address and contact details',        icon: Building, tone: '#6D91BF' },
  { id: 'hours',         label: 'Hours & Pricing',  description: 'Opening hours, slots, tax and currency',   icon: Clock,    tone: '#6F9F8F' },
  { id: 'loyalty',       label: 'Loyalty',          description: 'Points earned and redeemed by clients',    icon: Gift,     tone: '#D88385' },
  { id: 'notifications', label: 'Notifications',    description: 'WhatsApp, email and push alerts',          icon: Bell,     tone: '#6F5AA3' },
]

const INITIAL_SETTINGS = {
  salon: {
    name: 'Hair Ahmedabad',
    address: '123 MG Road, Ahmedabad, Gujarat 380001',
    phone: '+91 79 1234 5678',
    email: 'info@hairahmedabad.com',
    gst: '24XXXXX1234X1ZX',
    logo: '',
  },
  business: {
    openTime: '09:00',
    closeTime: '20:00',
    slotDuration: 30,
    currency: 'INR',
    taxRate: 18,
    timezone: 'Asia/Kolkata',
  },
  loyalty: {
    enabled: true,
    pointsPerRupee: 1,
    pointsValue: 1,
    minRedemption: 100,
  },
  notifications: {
    whatsappEnabled: true,
    emailEnabled: false,
    smsEnabled: false,
    reminderHours: 24,
  },
  booking: {
    advanceBookingDays: 30,
    cancellationHours: 24,
    allowOnlineBooking: true,
    requireDeposit: false,
    depositAmount: 0,
  },
}

type SalonSettings = typeof INITIAL_SETTINGS

const SECURITY_TIPS = [
  'Use at least 6 characters',
  'Mix upper and lower case letters',
  'Add numbers or special symbols',
  'Do not reuse a password from another website',
]

const inputClass = 'w-full px-4 py-2.5 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-accent'
const inputStyle = { border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text-primary)' }

// ─── Small building blocks ────────────────────────────────────────────────────

function Section({ id, children }: { id: string; children: ReactNode }) {
  const meta = SECTIONS.find(s => s.id === id)
  if (!meta) return null
  return (
    <section id={id} className="scroll-mt-36 space-y-4">
      <div className="flex items-center gap-3">
        <div
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
          style={{ background: `${meta.tone}18` }}
        >
          <meta.icon size={20} style={{ color: meta.tone }} />
        </div>
        <div className="min-w-0">
          <h2 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>{meta.label}</h2>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>{meta.description}</p>
        </div>
      </div>
      {children}
    </section>
  )
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl p-4 sm:p-6" style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}>
      {children}
    </div>
  )
}

function Field({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={className}>
      <span className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>{label}</span>
      {children}
    </label>
  )
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="relative h-6 w-12 shrink-0 rounded-full transition-colors"
      style={{ background: checked ? 'var(--accent)' : 'var(--border)' }}
    >
      <span
        className="absolute top-0.5 h-5 w-5 rounded-full bg-background-secondary transition-all"
        style={{ left: checked ? '26px' : '2px' }}
      />
    </button>
  )
}

function LinkCard({ href, icon: Icon, tone, title, description }: {
  href: string; icon: LucideIcon; tone: string; title: string; description: string
}) {
  return (
    <Link
      href={href}
      className="flex items-center justify-between gap-3 rounded-2xl border p-4 transition-all hover:-translate-y-0.5 hover:shadow-md"
      style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: `${tone}18` }}>
          <Icon size={18} style={{ color: tone }} />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{title}</div>
          <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>{description}</div>
        </div>
      </div>
      <ChevronRight size={16} className="shrink-0" style={{ color: 'var(--text-secondary)' }} />
    </Link>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function SettingsPage() {
  const { user } = useAuthStore()
  const [settings, setSettings] = useState<SalonSettings>(INITIAL_SETTINGS)
  const [savedSettings, setSavedSettings] = useState<SalonSettings>(INITIAL_SETTINGS)
  const [activeSection, setActiveSection] = useState(SECTIONS[0].id)

  const isDirty = JSON.stringify(settings) !== JSON.stringify(savedSettings)

  const setField = <S extends keyof SalonSettings, F extends keyof SalonSettings[S]>(
    section: S, field: F, value: SalonSettings[S][F],
  ) => setSettings(prev => ({ ...prev, [section]: { ...prev[section], [field]: value } }))

  const handleSave = () => {
    setSavedSettings(settings)
    toast.success('Settings saved successfully.')
  }

  const handleDiscard = () => setSettings(savedSettings)

  const jumpTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // Highlight the quick-jump chip of the section that is currently in view
  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      const topMost = entries
        .filter(entry => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
      if (topMost) setActiveSection(topMost.target.id)
    }, { rootMargin: '-140px 0px -60% 0px' })

    SECTIONS.forEach(({ id }) => {
      const el = document.getElementById(id)
      if (el) observer.observe(el)
    })
    return () => observer.disconnect()
  }, [])

  const firstName = user?.name?.split(' ')[0] || 'there'
  const avatarUrl = user?.avatar && !user.avatar.startsWith('from-') ? user.avatar : ''
  const { salon, business, loyalty } = settings

  return (
    <div className="space-y-8 pb-24">
      {/* Hero banner */}
      <div
        className="relative overflow-hidden rounded-3xl p-5 text-white sm:p-8"
        style={{ background: 'linear-gradient(135deg, var(--accent), var(--accent-dark))', boxShadow: 'var(--shadow-lg)' }}
      >
        <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10" />
        <div className="absolute -bottom-20 right-24 h-40 w-40 rounded-full bg-white/5" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
          <div
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-white/20 text-2xl font-extrabold ring-4 ring-white/30 sm:h-20 sm:w-20 sm:text-3xl"
            style={avatarUrl ? { backgroundImage: `url(${avatarUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
          >
            {!avatarUrl && firstName.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-white/80">Settings</p>
            <h1 className="truncate text-2xl font-extrabold tracking-tight sm:text-3xl">Hello, {firstName}</h1>
            <p className="mt-1 truncate text-sm text-white/80">
              {salon.name}{user?.role ? ` · ${user.role}` : ''}
            </p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
              <span className="rounded-full bg-white/15 px-3 py-1">Open {business.openTime} – {business.closeTime}</span>
              <span className="rounded-full bg-white/15 px-3 py-1">Tax {business.taxRate}%</span>
              <span className="rounded-full bg-white/15 px-3 py-1">Loyalty {loyalty.enabled ? 'On' : 'Off'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Quick-jump bar */}
      <nav
        className="sticky top-[72px] z-30 flex gap-2 overflow-x-auto rounded-2xl border p-2 shadow-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
        aria-label="Settings sections"
      >
        {SECTIONS.map(({ id, label, icon: Icon }) => {
          const isActive = activeSection === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => jumpTo(id)}
              className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold transition-all"
              style={{
                background: isActive ? 'var(--accent)' : 'transparent',
                color: isActive ? '#fff' : 'var(--text-secondary)',
              }}
            >
              <Icon size={14} />
              {label}
            </button>
          )
        })}
      </nav>

      <Section id="profile">
        <ProfileSettingsPage />
      </Section>

      <Section id="security">
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3 xl:items-start">
          <div className="order-2 xl:order-1">
            <Panel>
              <div className="mb-4 flex items-center gap-2">
                <ShieldCheck size={18} style={{ color: 'var(--accent)' }} />
                <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>Keep your account safe</h3>
              </div>
              <ul className="space-y-3 text-sm" style={{ color: 'var(--text-secondary)' }}>
                {SECURITY_TIPS.map(tip => (
                  <li key={tip} className="flex items-start gap-2.5">
                    <Check size={16} className="mt-0.5 shrink-0 text-success" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
          <div className="order-1 xl:order-2 xl:col-span-2">
            <SecuritySettingsPage />
          </div>
        </div>
      </Section>

      <Section id="salon">
        <Panel>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Salon Name">
              <input type="text" value={salon.name} onChange={e => setField('salon', 'name', e.target.value)} className={inputClass} style={inputStyle} />
            </Field>
            <Field label="GST Number">
              <input type="text" value={salon.gst} onChange={e => setField('salon', 'gst', e.target.value)} className={inputClass} style={inputStyle} />
            </Field>
            <Field label="Address" className="sm:col-span-2">
              <textarea value={salon.address} onChange={e => setField('salon', 'address', e.target.value)} rows={2} className={inputClass} style={inputStyle} />
            </Field>
            <Field label="Phone">
              <input type="tel" value={salon.phone} onChange={e => setField('salon', 'phone', e.target.value)} className={inputClass} style={inputStyle} />
            </Field>
            <Field label="Email">
              <input type="email" value={salon.email} onChange={e => setField('salon', 'email', e.target.value)} className={inputClass} style={inputStyle} />
            </Field>
          </div>
        </Panel>
      </Section>

      <Section id="hours">
        <Panel>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Opening Time">
              <input type="time" value={business.openTime} onChange={e => setField('business', 'openTime', e.target.value)} className={inputClass} style={inputStyle} />
            </Field>
            <Field label="Closing Time">
              <input type="time" value={business.closeTime} onChange={e => setField('business', 'closeTime', e.target.value)} className={inputClass} style={inputStyle} />
            </Field>
            <Field label="Slot Duration (min)">
              <input type="number" value={business.slotDuration} onChange={e => setField('business', 'slotDuration', Number(e.target.value))} className={inputClass} style={inputStyle} />
            </Field>
            <Field label="Tax Rate (%)">
              <input type="number" value={business.taxRate} onChange={e => setField('business', 'taxRate', Number(e.target.value))} className={inputClass} style={inputStyle} />
            </Field>
            <Field label="Currency">
              <select value={business.currency} onChange={e => setField('business', 'currency', e.target.value)} className={inputClass} style={inputStyle}>
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
              </select>
            </Field>
          </div>
        </Panel>
      </Section>

      <Section id="loyalty">
        <Panel>
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3 rounded-xl p-3" style={{ background: 'var(--hover)' }}>
              <div className="min-w-0">
                <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Enable Loyalty Program</div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>Clients earn points on every bill</div>
              </div>
              <Toggle checked={loyalty.enabled} onChange={value => setField('loyalty', 'enabled', value)} label="Enable Loyalty Program" />
            </div>
            {loyalty.enabled && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field label="Points per ₹100">
                  <input type="number" value={loyalty.pointsPerRupee} onChange={e => setField('loyalty', 'pointsPerRupee', Number(e.target.value))} className={inputClass} style={inputStyle} />
                </Field>
                <Field label="Point Value (₹)">
                  <input type="number" value={loyalty.pointsValue} onChange={e => setField('loyalty', 'pointsValue', Number(e.target.value))} className={inputClass} style={inputStyle} />
                </Field>
                <Field label="Min Redemption">
                  <input type="number" value={loyalty.minRedemption} onChange={e => setField('loyalty', 'minRedemption', Number(e.target.value))} className={inputClass} style={inputStyle} />
                </Field>
              </div>
            )}
          </div>
        </Panel>
      </Section>

      <Section id="notifications">
        <NotificationSettingsPage />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <LinkCard href="/notifications" icon={Bell} tone="#6D91BF" title="All Notifications" description="View recent system alerts and updates" />
          <LinkCard href="/notifications/whatsapp-logs" icon={MessageCircle} tone="#6F9F8F" title="WhatsApp Logs" description="History of automated WhatsApp messages" />
        </div>
      </Section>

      {/* Unsaved-changes bar for the salon, hours and loyalty sections */}
      {isDirty && (
        <div className="fixed inset-x-0 bottom-4 z-30 flex justify-center px-4 lg:left-64">
          <div
            className="flex w-full max-w-xl items-center justify-between gap-3 rounded-2xl border px-4 py-3 shadow-xl"
            style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
          >
            <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>You have unsaved changes</p>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={handleDiscard}
                className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold"
                style={{ color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
              >
                <RotateCcw size={13} /> Discard
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white"
                style={{ background: 'var(--accent)' }}
              >
                <Save size={13} /> Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
