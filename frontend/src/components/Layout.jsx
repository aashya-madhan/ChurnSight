import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import clsx from 'clsx'

const accountLinks = [
  { to: '/dashboard', label: 'Overview' },
  { to: '/engagement', label: 'Activity' },
  { to: '/subscription', label: 'Subscription' },
  { to: '/churn', label: 'Assessment' },
]

const adminLinks = [
  { to: '/admin/analytics', label: 'Retention' },
  { to: '/admin/users', label: 'Accounts' },
]

function NavItems({ items, onNavigate }) {
  return items.map(({ to, label }) => (
    <NavLink
      key={to}
      to={to}
      onClick={onNavigate}
      className={({ isActive }) =>
        clsx(
          'px-2.5 py-1.5 rounded-sm text-sm font-medium',
          isActive ? 'bg-plum text-white' : 'text-ink-soft hover:text-ink hover:bg-canvas',
        )
      }
    >
      {label}
    </NavLink>
  ))
}

export default function Layout({ children }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  function handleLogout() {
    logout()
    navigate('/', { replace: true })
  }

  const isAdmin = Boolean(user?.is_admin)
  const links = isAdmin ? [...accountLinks, ...adminLinks] : accountLinks
  const hideMobile = isAdmin ? 'lg:hidden' : 'md:hidden'

  return (
    <div className="min-h-screen bg-canvas">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:bg-surface focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <div className="min-w-0 shrink-0">
            <Link to="/" className="block text-base font-semibold leading-none tracking-tight text-plum hover:underline sm:text-lg">ChurnSight</Link>
            <p className="text-[11px] text-ink-soft leading-tight mt-0.5 hidden sm:block">
              Retention & engagement
            </p>
          </div>

          <nav className={clsx("hidden items-center gap-1 ml-4", isAdmin ? "lg:flex" : "md:flex")} aria-label="Primary">
            <NavItems items={accountLinks} />
            {user?.is_admin && (
              <>
                <span className="mx-2 h-4 w-px bg-line" aria-hidden="true" />
                <NavItems items={adminLinks} />
              </>
            )}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <div className="hidden sm:block text-right min-w-0">
              <p className="text-sm text-ink truncate max-w-[10rem]">{user?.username}</p>
              <p className="text-[11px] text-ink-soft">{user?.is_admin ? 'Administrator' : 'Customer'}</p>
            </div>
            <button type="button" className="btn-secondary" onClick={handleLogout}>
              Sign out
            </button>
            <button
              type="button"
              className={clsx("btn-secondary", hideMobile)}
              aria-expanded={menuOpen}
              aria-controls="mobile-nav"
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? 'Close' : 'Menu'}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav
            id="mobile-nav"
            className={clsx("border-t border-line px-3 py-2 flex flex-col gap-1", hideMobile)}
            aria-label="Primary"
          >
            <NavItems items={links} onNavigate={() => setMenuOpen(false)} />
          </nav>
        )}
      </header>

      <main id="main" className="mx-auto w-full min-w-0 max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {children}
      </main>
    </div>
  )
}
