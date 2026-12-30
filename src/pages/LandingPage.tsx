import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, ShieldCheck, ScanFace, Smartphone, Lock, CheckCircle2, Grid3X3 } from 'lucide-react';
import { apiFetch } from '../lib/api';

interface LandingPageProps {
  onEnterLogin: () => void;
}

const HERO_IMG = '/src/assets/images/hero_smart_lockers_1798264865997.jpg';
const KIOSK_IMG = '/src/assets/images/biometric_kiosk_terminal_1798264865619.jpg';
const RAIL_IMG = '/src/assets/images/venue_railway_station_1798264865558.jpg';
const TEMPLE_IMG = '/src/assets/images/venue_temple_complex_1798264867244.jpg';

export function LandingPage({ onEnterLogin }: LandingPageProps) {
  const [metrics, setMetrics] = useState({
    totalLockers: 100,
    availableLockers: 100,
    locationCount: 3,
    totalBookings: 0,
  });

  useEffect(() => {
    apiFetch<{ totalLockers: number; availableLockers: number; locationCount: number; totalBookings: number }>(
      '/api/public/overview'
    )
      .then((res) => setMetrics(res))
      .catch(() => undefined);
  }, []);

  return (
    <div className="min-h-screen bg-[#060B16] text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#060B16]/92 backdrop-blur-md">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            VaultFlow
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a href="#platform" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Platform
            </a>
            <a href="#security" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Security
            </a>
            <a href="#deployments" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Deployments
            </a>
            <a href="#workflow" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Workflow
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onEnterLogin}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="max-w-[1280px] mx-auto px-6 pt-14 pb-12 lg:pt-20 lg:pb-16">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 1, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-5 flex flex-col justify-center space-y-6"
            >
              <p className="text-xs font-medium text-blue-400 tracking-wide">
                Automated Baggage Custody · Multi-Site Platform
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white leading-[1.1] [text-wrap:balance]">
                High-security luggage custody built for public scale.
              </h1>
              <p className="text-base text-slate-300 leading-relaxed max-w-xl">
                VaultFlow pairs automated 100-locker allocation with live face verification, liveness checks, and mobile confirmation across airports, railway concourses, malls, and pilgrim complexes.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={onEnterLogin}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap"
                >
                  Open Operations Console
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#workflow"
                  className="text-sm font-medium text-slate-300 hover:text-white underline underline-offset-4 decoration-slate-700 hover:decoration-slate-400 transition-colors whitespace-nowrap"
                >
                  Review retrieval protocol
                </a>
              </div>
              <p className="text-xs text-slate-500 pt-1">
                Role-based Admin & Staff console · Immutable audit ledger · Zero blind releases
              </p>
            </motion.div>

            <motion.div
              initial={{ opacity: 1, scale: 0.99 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-7 relative rounded-2xl overflow-hidden border border-slate-800 bg-[#0B1325] min-h-[300px]"
            >
              <img
                src={HERO_IMG}
                alt="VaultFlow automated smart luggage locker concourse inside an international airport"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#060B16]/85 via-[#060B16]/15 to-transparent" />
              <div className="absolute bottom-5 left-6 right-6 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-300">Terminal 2 Concourse · Active Installation</p>
                  <p className="text-sm font-semibold text-white mt-0.5">
                    Anodized bay arrays with real-time occupancy synchronization
                  </p>
                </div>
              </div>
            </motion.div>
          </div>

          {/* 4-Column Live Metrics Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-800/80 border border-slate-800/80 rounded-xl overflow-hidden mt-12">
            {[
              { label: 'Managed Lockers', value: String(metrics.totalLockers), sub: 'Small · Medium · Large' },
              { label: 'Currently Available', value: String(metrics.availableLockers), sub: 'Ready for allocation' },
              { label: 'Active Counters', value: String(metrics.locationCount), sub: 'Centralized database' },
              { label: 'Release Gates', value: '2 of 2', sub: 'Face liveness + Mobile' },
            ].map((stat) => (
              <div key={stat.label} className="bg-[#0B1325] px-6 py-5">
                <p className="text-xs text-slate-400">{stat.label}</p>
                <p className="font-mono text-2xl sm:text-3xl font-semibold text-white tabular-nums mt-1.5">
                  {stat.value}
                </p>
                <p className="text-xs text-slate-500 mt-1">{stat.sub}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Platform & Security Section */}
        <section id="platform" className="max-w-[1280px] mx-auto px-6 py-16 border-t border-slate-800/70">
          <div className="grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-slate-800 bg-[#0B1325]">
              <img
                src={KIOSK_IMG}
                alt="Biometric self-service luggage check-in terminal"
                referrerPolicy="no-referrer"
                className="w-full h-full aspect-[4/3] object-cover"
              />
            </div>

            <div className="lg:col-span-7 space-y-6" id="security">
              <p className="text-xs font-medium text-blue-400">01. Dual-Gate Biometric Enforcement</p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
                Zero luggage leaves the bay without verified identity and liveness.
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Paper tokens alone can be photographed, traded, or dropped in crowded terminals. VaultFlow binds every locker assignment to an enrolled visitor photograph, luggage image, masked mobile hash, and server-verified dual release gate.
              </p>

              <div className="grid sm:grid-cols-2 gap-5 pt-2">
                {[
                  {
                    icon: ScanFace,
                    title: 'Live Face & Spoof Detection',
                    desc: 'Server-side comparison evaluates facial geometry and screens for printed photos or screen replays before unlocking Step 2.',
                  },
                  {
                    icon: Smartphone,
                    title: 'Mobile & Optional SMS OTP',
                    desc: 'Validates hashed last-4 digits without exposing phone numbers, with optional 6-digit SMS OTP and WebOTP autofill.',
                  },
                  {
                    icon: Lock,
                    title: 'Lockout & Rate Protection',
                    desc: 'Repeated failed attempts lock the booking automatically and flag a critical alert inside the Admin Audit Ledger.',
                  },
                  {
                    icon: Grid3X3,
                    title: 'Atomic Size Allocation',
                    desc: 'Database transactions assign Small, Medium, or Large bays strictly once to prevent double allocation during festival surges.',
                  },
                ].map((feature) => {
                  const Icon = feature.icon;
                  return (
                    <div key={feature.title} className="p-5 rounded-xl bg-[#0B1325] border border-slate-800/80 space-y-2">
                      <Icon className="w-5 h-5 text-blue-400" />
                      <h3 className="text-sm font-semibold text-white">{feature.title}</h3>
                      <p className="text-xs text-slate-400 leading-relaxed">{feature.desc}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Workflow Section */}
        <section id="workflow" className="max-w-[1280px] mx-auto px-6 py-16 border-t border-slate-800/70">
          <div className="max-w-2xl space-y-3 mb-10">
            <p className="text-xs font-medium text-blue-400">02. Deposit to Retrieval Sequence</p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-white">
              Structured custody from intake to release receipt.
            </h2>
          </div>

          <div className="grid md:grid-cols-4 gap-5">
            {[
              {
                step: '01',
                title: 'Visitor & Media Intake',
                text: 'Staff captures visitor details, live face portrait, and luggage photograph at the counter.',
              },
              {
                step: '02',
                title: 'Locker & QR Token',
                text: 'System atomically allocates an available size-matched locker and prints a masked QR receipt.',
              },
              {
                step: '03',
                title: 'Dual Verification',
                text: 'On return, live face matching with liveness detection and mobile verification must both pass.',
              },
              {
                step: '04',
                title: 'Release & Audit Log',
                text: 'Locker returns to inventory immediately, retrieval timestamp saves, and receipt is issued.',
              },
            ].map((item) => (
              <div key={item.step} className="p-6 rounded-xl bg-[#0B1325] border border-slate-800/80 space-y-3">
                <span className="font-mono text-xs text-blue-400 tabular-nums">{item.step}</span>
                <h3 className="text-base font-semibold text-white">{item.title}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{item.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Deployments Section */}
        <section id="deployments" className="max-w-[1280px] mx-auto px-6 py-16 border-t border-slate-800/70">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-medium text-blue-400">03. High-Footfall Environments</p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-white">
                Engineered for continuous public turnover.
              </h2>
            </div>
            <button
              type="button"
              onClick={onEnterLogin}
              className="inline-flex items-center gap-2 text-sm font-medium text-blue-400 hover:text-blue-300 transition-colors whitespace-nowrap"
            >
              Launch operator workspace <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <article className="rounded-2xl overflow-hidden bg-[#0B1325] border border-slate-800/80">
              <img
                src={RAIL_IMG}
                alt="High-speed railway station smart luggage storage hall"
                referrerPolicy="no-referrer"
                className="w-full h-64 object-cover"
              />
              <div className="p-6 space-y-2">
                <p className="text-xs text-slate-400">Rail & Transit Terminals · 24/7 Operations</p>
                <h3 className="text-lg font-semibold text-white">Express Rail & Airport Concourses</h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Handle overlapping departures with automated overdue tracking, CSV/PDF shift handovers, and centralized multi-wing locker oversight.
                </p>
              </div>
            </article>

            <article className="rounded-2xl overflow-hidden bg-[#0B1325] border border-slate-800/80">
              <img
                src={TEMPLE_IMG}
                alt="Visitor cloakroom pavilion near a grand stone temple courtyard"
                referrerPolicy="no-referrer"
                className="w-full h-64 object-cover"
              />
              <div className="p-6 space-y-2">
                <p className="text-xs text-slate-400">Heritage & Pilgrim Complexes · Festival Surge Mode</p>
                <h3 className="text-lg font-semibold text-white">Temples, Civic Sites & Shopping Malls</h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Activate Peak Day mode during festivals to tighten overdue alerts, speed counter intake, and eliminate mistaken bag handovers.
                </p>
              </div>
            </article>
          </div>

          <div className="mt-10 p-6 sm:p-8 rounded-2xl bg-[#0B1325] border border-slate-800 flex flex-wrap items-center justify-between gap-6">
            <div className="space-y-1.5 max-w-xl">
              <div className="flex items-center gap-2 text-emerald-400 text-xs font-medium">
                <CheckCircle2 className="w-4 h-4" />
                <span>Ready for Counter Operations</span>
              </div>
              <h3 className="text-xl font-semibold text-white">Manage every locker, visitor, and audit event from one console.</h3>
            </div>
            <button
              type="button"
              onClick={onEnterLogin}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" />
              Access Console
            </button>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800/80 mt-10">
        <div className="max-w-[1280px] mx-auto px-6 py-8 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <p className="font-medium text-slate-300">VaultFlow · Smart Luggage Management System</p>
          <p>Protected biometric storage · Parameterized SQLite datastore · Role-based access control</p>
        </div>
      </footer>
    </div>
  );
}
