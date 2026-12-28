import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from 'framer-motion';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  Cpu,
  Database,
  FileSpreadsheet,
  Moon,
  Play,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
  UploadCloud,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { LearningLoop3D } from '../components/LearningLoop3D';

const HERO_IMAGE_URL = '/src/assets/images/welcome_analytics_hero_1798440602385.jpg';
const MEMORY_IMAGE_URL = '/src/assets/images/welcome_memory_core_1798440601200.jpg';

const USE_CASES = [
  {
    title: 'Sales & Revenue Audits',
    detail: 'Catch repeated transaction IDs, calculation mismatches (Qty × Unit Price), negative refunds, and monthly revenue shifts.',
    icon: TrendingUp,
  },
  {
    title: 'E-Commerce Order Analysis',
    detail: 'Measure average order value, product demand, order status splits, and duplicate order records before reporting.',
    icon: FileSpreadsheet,
  },
  {
    title: 'Expense & Budget Tracking',
    detail: 'Break down category spending, monthly burn rates, and budget variance while preserving original ledger data.',
    icon: Database,
  },
  {
    title: 'Student Marks & Attendance',
    detail: 'Track subject averages, pass percentages, attendance rates, and weak areas automatically across cohorts.',
    icon: CheckCircle2,
  },
  {
    title: 'Inventory Valuation',
    detail: 'Monitor available stock, low-stock items below reorder points, and total warehouse valuation accurately.',
    icon: ShieldCheck,
  },
  {
    title: 'Customer Feedback Mining',
    detail: 'Run deterministic sentiment classification, extract complaint keywords, and pair findings with AI summaries.',
    icon: Sparkles,
  },
];

const HOW_TO_STEPS = [
  {
    step: '01',
    title: 'Upload Your Dataset',
    detail:
      'Drag and drop any CSV, XLSX, or XLS file (or load a clearly labeled Demo Dataset). Preview rows and pick Excel sheets cleanly.',
    icon: UploadCloud,
  },
  {
    step: '02',
    title: 'Watch the Live Agent',
    detail:
      'Follow real-time Server-Sent Events across 9 stages — validation, experience retrieval, deterministic analysis, evaluation, and reflection.',
    icon: Cpu,
  },
  {
    step: '03',
    title: 'Build Experience Memory',
    detail:
      'Detected issues become structured root-cause lessons saved persistently in SQLite with semantic and keyword matching.',
    icon: Brain,
  },
  {
    step: '04',
    title: 'Measure Real Improvement',
    detail:
      'Run future datasets and watch validated lessons prevent repeated errors with verified Before vs After comparisons and CSV/JSON exports.',
    icon: TrendingUp,
  },
];

export function WelcomePage({
  onEnterDashboard,
  onStartUpload,
  onStartDemo,
  theme,
  onToggleTheme,
}: {
  onEnterDashboard: () => void;
  onStartUpload: () => void;
  onStartDemo?: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}) {
  const prefersReducedMotion = useReducedMotion();

  const heroMediaRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress: heroScroll } = useScroll({
    target: heroMediaRef,
    offset: ['start end', 'end start'],
  });
  const smoothHeroScroll = useSpring(heroScroll, { stiffness: 120, damping: 24, mass: 0.25 });
  const heroImgY = useTransform(smoothHeroScroll, [0, 1], ['-6%', '6%']);
  const heroImgScale = useTransform(smoothHeroScroll, [0, 0.5, 1], [1.22, 1.16, 1.24]);
  const heroImgRotate = useTransform(smoothHeroScroll, [0, 1], [-1.2, 1.2]);
  const heroFrameY = useTransform(smoothHeroScroll, [0, 1], [18, -22]);
  const heroCaptionY = useTransform(smoothHeroScroll, [0, 1], [8, -8]);

  const memoryMediaRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress: memoryScroll } = useScroll({
    target: memoryMediaRef,
    offset: ['start end', 'end start'],
  });
  const smoothMemoryScroll = useSpring(memoryScroll, { stiffness: 120, damping: 24, mass: 0.25 });
  const memoryImgY = useTransform(smoothMemoryScroll, [0, 1], ['-7%', '7%']);
  const memoryImgScale = useTransform(smoothMemoryScroll, [0, 0.5, 1], [1.24, 1.17, 1.24]);
  const memoryImgRotate = useTransform(smoothMemoryScroll, [0, 1], [1.2, -1.2]);
  const memoryFrameY = useTransform(smoothMemoryScroll, [0, 1], [22, -18]);

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen bg-[#0B0D10] text-[#F8FAFC] flex flex-col overflow-x-clip">
      {/* Clean 3-zone Top Bar */}
      <header className="sticky top-0 z-40 h-16 bg-[#0B0D10]/90 backdrop-blur-md border-b border-[#242830]">
        <div className="max-w-[1280px] h-full mx-auto px-5 sm:px-8 flex items-center justify-between gap-8">
          <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="cursor-pointer whitespace-nowrap shrink-0">
            <BrandLogo />
          </button>
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#94A3B8]">
            <button onClick={() => scrollTo('overview')} className="hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              Overview
            </button>
            <button onClick={() => scrollTo('loop-3d')} className="hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              3D Loop
            </button>
            <button onClick={() => scrollTo('uses')} className="hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              Uses
            </button>
            <button onClick={() => scrollTo('how-to-use')} className="hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              How to Use
            </button>
          </nav>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#191C22] hover:bg-[#22262E] border border-[#30343D] text-xs font-medium text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-[#FF6B35]" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-[#8B5CF6]" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>
            <button
              onClick={onEnterDashboard}
              className="start-work-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FF6B35] hover:bg-[#ff7a49] text-xs font-semibold text-[#0B0D10] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Start for Work
              <ArrowRight className="start-work-arrow w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section id="overview" className="max-w-[1280px] mx-auto px-5 sm:px-8 pt-12 sm:pt-16 pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="lg:col-span-6 space-y-6"
            >
              <p className="text-xs font-medium text-[#FF6B35] tracking-wide">
                Analyze · Reflect · Learn · Improve
              </p>
              <h1
                className="font-display font-bold tracking-tight text-[#F8FAFC] leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4.2vw, 3.65rem)', textWrap: 'balance' }}
              >
                Welcome to <span className="text-[#FF6B35]">EVOLearn AI</span>
              </h1>
              <p className="text-base text-[#94A3B8] leading-relaxed max-w-xl">
                An autonomous, self-learning AI Data Analyst workspace that inspects your CSV and Excel datasets using verified deterministic math, catches real data quality errors, saves reusable lessons in persistent memory, and improves every future run.
              </p>
              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <button
                  onClick={onEnterDashboard}
                  className="start-work-btn inline-flex items-center gap-2.5 px-7 py-3.5 rounded-xl bg-[#FF6B35] hover:bg-[#ff7a49] text-sm font-semibold text-[#0B0D10] shadow-lg shadow-[#FF6B35]/20 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Start for Work
                  <ArrowRight className="start-work-arrow w-4 h-4" />
                </button>
                <button
                  onClick={() => scrollTo('loop-3d')}
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-[#191C22] hover:bg-[#22262E] border border-[#30343D] text-sm font-medium text-[#F8FAFC] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Explore 3D Diagram
                </button>
                {onStartDemo && (
                  <button
                    type="button"
                    onClick={onStartDemo}
                    className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-[#191C22] hover:bg-[#22262E] border border-[#FF6B35]/45 text-sm font-medium text-[#F8FAFC] hover:border-[#FF6B35] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Play className="w-4 h-4 text-[#FF6B35]" />
                    Watch 2-Min Demo
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-3 text-xs text-[#94A3B8] border-t border-[#242830]">
                <span>7 Dataset Categories</span>
                <span aria-hidden="true">·</span>
                <span>Real-Time SSE Execution</span>
                <span aria-hidden="true">·</span>
                <span>Persistent Experience Memory</span>
              </div>
            </motion.div>

            {/* Primary 16:9 Generated Visual */}
            <motion.div
              ref={heroMediaRef}
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.4, delay: 0.08 }}
              style={prefersReducedMotion ? undefined : { y: heroFrameY }}
              className="lg:col-span-6 will-change-transform"
            >
              <div className="relative rounded-2xl overflow-hidden border border-[#30343D]/80 bg-[#191C22]">
                <motion.img
                  src={HERO_IMAGE_URL}
                  alt="EVOLearn AI isometric dark analytics engine"
                  referrerPolicy="no-referrer"
                  style={
                    prefersReducedMotion
                      ? undefined
                      : { y: heroImgY, scale: heroImgScale, rotate: heroImgRotate }
                  }
                  className="w-full aspect-[16/10] object-cover block will-change-transform"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D10]/70 via-transparent to-transparent pointer-events-none" />
                <motion.div
                  style={prefersReducedMotion ? undefined : { y: heroCaptionY }}
                  className="absolute bottom-4 left-5 right-5 flex items-center justify-between text-xs will-change-transform"
                >
                  <span className="font-medium text-[#F8FAFC] hero-overlay-caption">Deterministic Core + Memory Layer</span>
                  <span className="font-mono text-[#CBD5E1] hero-overlay-caption">Zero Fake Data</span>
                </motion.div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Interactive 3D Motion Diagram Section */}
        <section id="loop-3d" className="max-w-[1280px] mx-auto px-5 sm:px-8 py-14 border-t border-[#242830]">
          <div className="max-w-2xl mb-8">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F8FAFC]">
              How the Self-Learning Loop Works in 3D
            </h2>
            <p className="text-sm text-[#94A3B8] mt-2 leading-relaxed">
              Every uploaded dataset travels through five connected stages. Click any node below to inspect how mistakes turn into validated, reusable lessons across future analyses.
            </p>
          </div>
          <LearningLoop3D />
        </section>

        {/* Middle Page Prominent "Start for Work" Conversion Block */}
        <section className="max-w-[1280px] mx-auto px-5 sm:px-8 py-12">
          <div className="rounded-2xl bg-[#191C22] border border-[#30343D] px-6 sm:px-12 py-12 text-center space-y-5">
            <h2
              className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#F8FAFC]"
              style={{ textWrap: 'balance' }}
            >
              Ready to analyze your real datasets?
            </h2>
            <p className="text-sm sm:text-base text-[#94A3B8] max-w-xl mx-auto leading-relaxed">
              Enter the EVOLearn AI Dashboard to monitor live agent tasks, explore saved lessons, compare Before vs After accuracy, and export clean CSV or JSON reports.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                onClick={onEnterDashboard}
                className="start-work-btn inline-flex items-center gap-2.5 px-9 py-4 rounded-xl bg-[#FF6B35] hover:bg-[#ff7a49] text-base font-semibold text-[#0B0D10] hover:scale-[1.02] active:scale-[0.99] shadow-xl shadow-[#FF6B35]/20 cursor-pointer whitespace-nowrap shrink-0"
              >
                Start for Work
                <ArrowRight className="start-work-arrow w-5 h-5" />
              </button>
              <button
                onClick={onStartUpload}
                className="inline-flex items-center gap-2 px-6 py-4 rounded-xl bg-[#22262E] hover:bg-[#2c313b] border border-[#30343D] text-sm font-medium text-[#F8FAFC] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <UploadCloud className="w-4 h-4 text-[#8B5CF6]" />
                Upload CSV / Excel
              </button>
            </div>
          </div>
        </section>

        {/* Uses & Memory Core 2-Column Split (with 2nd generated image) */}
        <section id="uses" className="max-w-[1280px] mx-auto px-5 sm:px-8 py-14 border-t border-[#242830]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-5 flex flex-col gap-5">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F8FAFC]">
                  Built for Real Data Mistakes
                </h2>
                <p className="text-sm text-[#94A3B8] mt-2 leading-relaxed">
                  Unlike standard chatbots that guess numbers, EVOLearn AI calculates everything deterministically on the backend while using memory-based learning to prevent recurring errors.
                </p>
              </div>
              <motion.div
                ref={memoryMediaRef}
                style={prefersReducedMotion ? undefined : { y: memoryFrameY }}
                className="relative rounded-2xl overflow-hidden border border-[#30343D]/80 bg-[#191C22] flex-1 min-h-[260px] will-change-transform"
              >
                <motion.img
                  src={MEMORY_IMAGE_URL}
                  alt="Stacked smoked-glass persistent experience memory architecture"
                  referrerPolicy="no-referrer"
                  style={
                    prefersReducedMotion
                      ? undefined
                      : { y: memoryImgY, scale: memoryImgScale, rotate: memoryImgRotate }
                  }
                  className="w-full h-full object-cover block will-change-transform"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D10]/45 via-transparent to-transparent pointer-events-none" />
              </motion.div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {USE_CASES.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-5 flex flex-col justify-between hover:border-[#4b5160] transition-colors"
                  >
                    <div>
                      <div className="w-9 h-9 rounded-xl bg-[#22262E] border border-[#30343D] flex items-center justify-center mb-4">
                        <Icon className="w-4 h-4 text-[#FF6B35]" />
                      </div>
                      <h3 className="font-display text-base font-semibold text-[#F8FAFC]">
                        {item.title}
                      </h3>
                      <p className="text-xs text-[#94A3B8] mt-1.5 leading-relaxed">
                        {item.detail}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* How to Use Steps */}
        <section id="how-to-use" className="max-w-[1280px] mx-auto px-5 sm:px-8 py-14 border-t border-[#242830]">
          <div className="max-w-2xl mb-8">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F8FAFC]">
              How to Use EVOLearn AI
            </h2>
            <p className="text-sm text-[#94A3B8] mt-2">
              Four straightforward steps from raw spreadsheet upload to verified, self-improving insights.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {HOW_TO_STEPS.map((st) => {
              const Icon = st.icon;
              return (
                <div
                  key={st.step}
                  className="rounded-2xl bg-[#191C22] border border-[#30343D]/70 p-6 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <span className="font-mono text-sm font-semibold text-[#FF6B35] tabular-nums">
                        {st.step}.
                      </span>
                      <Icon className="w-4 h-4 text-[#8B5CF6]" />
                    </div>
                    <h3 className="font-display text-base font-semibold text-[#F8FAFC]">
                      {st.title}
                    </h3>
                    <p className="text-xs text-[#94A3B8] mt-2 leading-relaxed">
                      {st.detail}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#242830] bg-[#111318]">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <BrandLogo />
            <span className="text-xs text-[#94A3B8]">Analyze. Reflect. Learn. Improve.</span>
          </div>
          <button
            onClick={onEnterDashboard}
            className="text-xs font-medium text-[#FF6B35] hover:underline cursor-pointer"
          >
            Enter Dashboard →
          </button>
        </div>
      </footer>
    </div>
  );
}
