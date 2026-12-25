import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import RiskBadge from '../components/RiskBadge'

const workflow = [
  { title: 'Collect', description: 'Record watch time, activity events, and subscription status.' },
  { title: 'Assess', description: 'See how engagement and plan signals contribute to an explainable risk score.' },
  { title: 'Prioritize', description: 'Use the retention queue to decide which active customers to review first.' },
]

function RetentionPreview() {
  return (
    <figure className="min-w-0 rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line px-4 py-3 sm:px-5">
        <span className="text-sm font-semibold text-plum">ChurnSight <span className="font-normal text-ink-soft">/ Retention</span></span>
        <span className="text-xs font-medium text-ink-soft">Illustrative preview</span>
      </div>
      <div className="space-y-4 p-4 sm:p-5 lg:p-6">
        <p className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">Who needs attention</p>
        <dl className="grid grid-cols-2 divide-x divide-line rounded-md border border-line">
          <div className="p-3 sm:p-4">
            <dt className="text-xs font-medium text-ink-soft">Active subscriptions</dt>
            <dd className="mt-1 text-xl text-plum" aria-label="No sample value">&mdash;</dd>
          </div>
          <div className="p-3 sm:p-4">
            <dt className="text-xs font-medium text-ink-soft">Cancellation share</dt>
            <dd className="mt-1 text-xl text-plum" aria-label="No sample value">&mdash;</dd>
          </div>
        </dl>
        <div className="rounded-md border border-line px-3 py-3 sm:px-4">
          <p className="text-sm font-semibold text-ink">Risk distribution</p>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-ink-soft">
            <li className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-danger" />High</li>
            <li className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-clay" />Medium</li>
            <li className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-ok" />Low</li>
            <li className="flex items-center gap-1.5"><span className="size-2 rounded-sm border border-line bg-canvas" />Unassessed</li>
          </ul>
        </div>
        <div className="overflow-hidden rounded-md border border-line">
          <p className="border-b border-line px-3 py-2.5 text-sm font-semibold text-ink sm:px-4">Retention priority</p>
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-canvas text-ink-soft">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium sm:px-4">Customer</th>
                <th scope="col" className="px-2 py-2 font-medium">Risk</th>
                <th scope="col" className="px-3 py-2 font-medium sm:px-4">Primary factor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              <tr>
                <td className="px-3 py-2.5 font-medium sm:px-4">Example A</td>
                <td className="px-2 py-2.5"><RiskBadge level="high" /></td>
                <td className="px-3 py-2.5 text-ink-soft sm:px-4">Low engagement</td>
              </tr>
              <tr>
                <td className="px-3 py-2.5 font-medium sm:px-4">Example B</td>
                <td className="px-2 py-2.5"><RiskBadge level="medium" /></td>
                <td className="px-3 py-2.5 text-ink-soft sm:px-4">Low watch time</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <figcaption className="border-t border-line bg-canvas px-4 py-3 text-xs leading-relaxed text-ink-soft sm:px-5">
        The retention workspace layout, shown with fictional account examples.
      </figcaption>
    </figure>
  )
}

function WorkspaceAction({ user, loading }) {
  if (loading) return null
  const label = user?.is_admin ? 'Open retention workspace' : user ? 'Open dashboard' : 'Get started'
  const destination = user?.is_admin ? '/admin/analytics' : user ? '/dashboard' : '/register'
  return (
    <Link to={destination} className="btn-primary">
      {label} <ArrowRight size={16} aria-hidden="true" />
    </Link>
  )
}

export default function Home() {
  const { user, loading } = useAuth()

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <header className="border-b border-line bg-surface">
        <div className="site-container flex min-h-16 items-center gap-3 py-2 sm:gap-8">
          <Link to="/" className="shrink-0 text-lg font-semibold tracking-tight text-plum sm:text-xl">ChurnSight</Link>
          <nav className="hidden items-center gap-6 text-sm font-medium text-ink-soft md:flex" aria-label="Site">
            <a href="#workflow" className="hover:text-plum hover:underline">How it works</a>
            <a href="#capabilities" className="hover:text-plum hover:underline">Capabilities</a>
          </nav>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-2 sm:gap-x-5">
            {!loading && !user && <Link to="/login" className="text-sm font-medium text-plum hover:underline">Sign in</Link>}
            <WorkspaceAction user={user} loading={loading} />
          </div>
        </div>
      </header>

      <main id="main" className="flex-1">
        <section className="site-container grid items-center gap-8 py-12 md:grid-cols-2 md:gap-6 md:py-16 lg:gap-12 lg:py-20">
          <div className="min-w-0">
            <p className="site-kicker">Subscription retention analytics</p>
            <h1 className="mt-4 max-w-xl text-[2.25rem] font-semibold leading-[1.1] tracking-tight text-ink sm:text-[2.625rem] lg:text-[3rem] xl:text-[3.125rem]">
              Understand your customers. Act before they leave.
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-ink-soft lg:text-lg">
              Connect streaming activity and subscription history to see which customers need attention and what is driving their risk.
            </p>
            <div className="mt-7 flex min-h-10 flex-wrap items-center gap-3">
              <WorkspaceAction user={user} loading={loading} />
              <a href="#workflow" className="btn-secondary">See how it works</a>
            </div>
          </div>
          <RetentionPreview />
        </section>

        <section id="workflow" className="scroll-mt-6 border-y border-line bg-surface">
          <div className="site-container py-12 sm:py-16">
            <h2 className="site-heading">From activity to a retention decision</h2>
            <ol className="mt-7 grid divide-y divide-line border-y border-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              {workflow.map((step, index) => (
                <li key={step.title} className="py-5 sm:px-5 sm:first:pl-0 lg:px-8 lg:py-7">
                  <p className="text-xs font-semibold text-plum">Step {index + 1}</p>
                  <h3 className="mt-2 text-lg font-semibold text-ink">{step.title}</h3>
                  <p className="mt-1 max-w-xs text-sm leading-relaxed text-ink-soft">{step.description}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="capabilities" className="site-container scroll-mt-6 py-12 sm:py-16">
          <h2 className="site-heading">What you can do in ChurnSight</h2>
          <div className="mt-7 grid gap-6 md:grid-cols-2">
            <div className="border-t-2 border-plum pt-4">
              <h3 className="text-lg font-semibold text-ink">For customers</h3>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink-soft marker:text-violet">
                <li>Log activity and review watch time and content preferences.</li>
                <li>See the factors behind your retention assessment when you have an active subscription.</li>
                <li>Choose or cancel a plan and review your subscription history.</li>
              </ul>
            </div>
            <div className="border-t-2 border-clay pt-4">
              <h3 className="text-lg font-semibold text-ink">For administrators</h3>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink-soft marker:text-violet">
                <li>Review cancellation share, risk distribution, and active subscription counts.</li>
                <li>Filter the retention queue and refresh eligible customer assessments.</li>
                <li>Explore genre engagement, plan distribution, and cancellation history.</li>
              </ul>
            </div>
          </div>
          <aside className="mt-8 border-l-2 border-violet bg-surface px-4 py-4 sm:px-5" aria-labelledby="methodology-title">
            <h3 id="methodology-title" className="text-base font-semibold text-ink">How scoring works</h3>
            <p className="mt-1 max-w-4xl text-sm leading-relaxed text-ink-soft">
              The score combines manually weighted rules for recency, event frequency, watch time, and plan type.
              Each assessment explains which signals contributed. Scores indicate relative risk and have no calibration against historical churn outcomes.
            </p>
          </aside>
        </section>

        <section className="border-y border-line bg-plum-soft">
          <div className="site-container flex flex-wrap items-center justify-between gap-5 py-9 sm:py-11">
            <div>
              <h2 className="site-heading">{user?.is_admin ? 'Review your retention priorities' : 'Start with your activity'}</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                {user?.is_admin ? 'Open the queue to review eligible customers and their risk factors.' : 'Log a watch or search and see how your engagement adds up.'}
              </p>
            </div>
            <WorkspaceAction user={user} loading={loading} />
          </div>
        </section>
      </main>

      <footer className="bg-surface">
        <div className="site-container flex flex-wrap items-center justify-between gap-4 py-7">
          <div>
            <Link to="/" className="text-base font-semibold tracking-tight text-plum hover:underline">ChurnSight</Link>
            <p className="mt-1 text-sm text-ink-soft">Subscription retention and engagement analytics</p>
          </div>
          <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-soft" aria-label="Footer">
            <a href="#workflow" className="hover:text-plum hover:underline">How it works</a>
            <a href="#methodology-title" className="hover:text-plum hover:underline">Scoring methodology</a>
            <a href="https://github.com/aashya-madhan/ChurnSight" className="hover:text-plum hover:underline">GitHub</a>
          </nav>
        </div>
      </footer>
    </div>
  )
}
