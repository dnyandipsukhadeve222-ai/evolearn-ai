import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  BarChart3,
  Bell,
  Brain,
  ChevronLeft,
  ChevronRight,
  Cpu,
  History,
  Home,
  LayoutDashboard,
  Menu,
  Moon,
  Play,
  Plus,
  Search,
  Sparkles,
  Sun,
  Trash2,
  UploadCloud,
  User,
  X,
} from 'lucide-react';
import { api, formatRelativeTime } from './api';
import { BrandLogo } from './components/BrandLogo';
import { DemoTour, type DemoTourStep } from './components/DemoTour';
import { Modal, ToastProvider, useToast } from './components/UiPrimitives';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExperienceMemoryPage } from './pages/ExperienceMemoryPage';
import { LearningInsightsPage } from './pages/LearningInsightsPage';
import { LiveAgentPage } from './pages/LiveAgentPage';
import { NewAnalysisPage } from './pages/NewAnalysisPage';
import { TaskHistoryPage } from './pages/TaskHistoryPage';
import { WelcomePage } from './pages/WelcomePage';
import { CATEGORY_LABELS } from './types';
import type { AnalysisCategory, HealthInfo, NotificationItem, PageId } from './types';

const NAV_ITEMS: Array<{ id: PageId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'new_analysis', label: 'New Analysis', icon: UploadCloud },
  { id: 'live_agent', label: 'Live Agent', icon: Cpu },
  { id: 'experience_memory', label: 'Experience Memory', icon: Brain },
  { id: 'learning_insights', label: 'Learning Insights', icon: Sparkles },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'task_history', label: 'Task History', icon: History },
];

function AppShell() {
  const toast = useToast();
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('evolearn-theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [showWelcome, setShowWelcome] = useState(true);
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [tourOpen, setTourOpen] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('light', theme === 'light');
    root.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('evolearn-theme', theme);
    } catch {
      // Ignore storage restrictions
    }
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const [liveTaskId, setLiveTaskId] = useState<string | null>(null);
  const [historyTaskId, setHistoryTaskId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  // Global search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{
    tasks: Array<{ id: string; task_name: string; category: string; status: string; file_name: string }>;
    experiences: Array<{ id: string; category: string; learned_lesson: string; problem_detected: string; validation_status: string }>;
  } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement | null>(null);

  const refreshSystem = () => {
    api.health().then(setHealth).catch(() => {});
    api.notifications().then((r) => setNotifications(r.notifications)).catch(() => {});
  };

  useEffect(() => {
    refreshSystem();
  }, [refreshKey]);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults(null);
      return;
    }
    const timer = window.setTimeout(() => {
      api
        .search(searchQuery)
        .then((res) => {
          setSearchResults(res);
          setSearchOpen(true);
        })
        .catch(() => {});
    }, 200);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const navigate = (page: PageId) => {
    setActivePage(page);
    setMobileOpen(false);
    if (page === 'task_history') setHistoryTaskId(null);
  };

  const openTask = (taskId: string, live = false) => {
    setSearchOpen(false);
    setNotifOpen(false);
    if (live) {
      setLiveTaskId(taskId);
      setActivePage('live_agent');
    } else {
      setHistoryTaskId(taskId);
      setActivePage('task_history');
    }
  };

  const handleTaskStarted = (taskId: string) => {
    setLiveTaskId(taskId);
    setActivePage('live_agent');
    setRefreshKey((k) => k + 1);
  };

  const handleApplyTourStep = useCallback((step: DemoTourStep) => {
    setSearchOpen(false);
    setNotifOpen(false);
    setProfileOpen(false);
    setMobileOpen(false);

    if (step.screen === 'welcome') {
      setShowWelcome(true);
      return;
    }

    setShowWelcome(false);
    const targetPage: PageId = step.page ?? 'dashboard';
    setActivePage(targetPage);

    if (targetPage === 'task_history' && step.openLatestTask) {
      api
        .listTasks({ page: 1, limit: 1 })
        .then((res) => {
          if (res.tasks.length > 0) {
            setHistoryTaskId(res.tasks[0].id);
          } else {
            setHistoryTaskId(null);
          }
        })
        .catch(() => {
          setHistoryTaskId(null);
        });
    } else if (targetPage === 'task_history') {
      setHistoryTaskId(null);
    }
  }, []);

  const handleClearWorkspace = async () => {
    try {
      await api.clearWorkspace();
      setConfirmClearOpen(false);
      setProfileOpen(false);
      setLiveTaskId(null);
      setHistoryTaskId(null);
      setRefreshKey((k) => k + 1);
      toast.push({
        title: 'Workspace reset',
        description: 'All tasks, datasets, and stored experiences have been cleared.',
        variant: 'info',
      });
    } catch (err) {
      toast.push({
        title: 'Could not reset workspace',
        description: err instanceof Error ? err.message : 'Server error',
        variant: 'error',
      });
    }
  };


  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#111318] border-r border-[#242830]">
      {/* Logo */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-[#242830]/80">
        <button onClick={() => navigate('dashboard')} className="cursor-pointer">
          <BrandLogo compact={sidebarCollapsed} />
        </button>
        <button
          onClick={() => setSidebarCollapsed((c) => !c)}
          className="hidden lg:inline-flex p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#191C22] transition-colors cursor-pointer"
          aria-label="Toggle sidebar"
        >
          {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F8FAFC]"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tagline block */}
      {!sidebarCollapsed && (
        <div className="px-4 pt-4 pb-2">
          <div className="rounded-xl bg-[#191C22] border border-[#30343D]/70 px-3 py-2.5">
            <p className="text-[11px] font-medium text-[#F8FAFC]">Self-Learning Workspace</p>
            <p className="text-[10px] text-[#94A3B8] mt-0.5">Analyze · Reflect · Learn · Improve</p>
          </div>
        </div>
      )}

      {/* Exactly 7 primary nav items */}
      <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => navigate(item.id)}
              title={sidebarCollapsed ? item.label : undefined}
              className={`relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'text-[#F8FAFC]'
                  : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#191C22]/70'
              }`}
            >
              {active && (
                <motion.div
                  layoutId="sidebarActiveBg"
                  transition={{ duration: 0.18 }}
                  className="absolute inset-0 rounded-xl bg-[#22262E] border border-[#30343D]"
                />
              )}
              <Icon
                className={`relative w-4 h-4 shrink-0 ${
                  active ? 'text-[#FF6B35]' : 'text-[#94A3B8]'
                }`}
              />
              {!sidebarCollapsed && (
                <span className="relative whitespace-nowrap truncate">{item.label}</span>
              )}
              {!sidebarCollapsed && item.id === 'experience_memory' && (health?.counts.experiences ?? 0) > 0 && (
                <span className="relative ml-auto font-mono text-[11px] text-[#8B5CF6] tabular-nums">
                  {health?.counts.experiences}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Agent status footer */}
      <div className="p-3 border-t border-[#242830] space-y-2">
        <button
          onClick={() => {
            setMobileOpen(false);
            setShowWelcome(true);
            window.scrollTo({ top: 0 });
          }}
          title={sidebarCollapsed ? 'Welcome Page' : undefined}
          className="w-full flex items-center justify-center lg:justify-start gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#191C22] border border-transparent hover:border-[#30343D]/70 transition-colors cursor-pointer"
        >
          <Home className="w-3.5 h-3.5 shrink-0" />
          {!sidebarCollapsed && <span>Welcome Page</span>}
        </button>
        <div className="rounded-xl bg-[#191C22] border border-[#30343D]/70 px-3 py-2.5 flex items-center gap-2.5">
          <Activity className={`w-4 h-4 shrink-0 ${health?.ok ? 'text-[#22C55E]' : 'text-[#F59E0B]'}`} />
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[#F8FAFC] truncate">
                {health?.ok ? 'Agent Ready' : 'Connecting...'}
              </p>
              <p className="text-[10px] text-[#94A3B8] truncate">
                {health?.aiConfigured ? `Gemini · ${health.model}` : 'Deterministic mode'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {showWelcome ? (
        <WelcomePage
          theme={theme}
          onToggleTheme={toggleTheme}
          onStartDemo={() => setTourOpen(true)}
          onEnterDashboard={() => {
            setShowWelcome(false);
            setActivePage('dashboard');
            window.scrollTo({ top: 0 });
          }}
          onStartUpload={() => {
            setShowWelcome(false);
            setActivePage('new_analysis');
            window.scrollTo({ top: 0 });
          }}
        />
      ) : (
        <div className="min-h-screen flex bg-[#0B0D10] text-[#F8FAFC]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[74px]' : 'w-[248px]'
        } sticky top-0 h-screen`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/70"
              onClick={() => setMobileOpen(false)}
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.2 }}
              className="relative w-[248px] max-w-[82vw] h-full z-10"
            >
              {sidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-[#0B0D10]/90 backdrop-blur-md border-b border-[#242830] px-4 lg:px-7 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-xl" ref={searchRef}>
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#191C22]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => searchResults && setSearchOpen(true)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks, datasets, or learned lessons..."
                className="w-full pl-10 pr-4 py-2 rounded-full bg-[#191C22] border border-[#30343D] text-xs text-[#F8FAFC] placeholder:text-[#94A3B8]/70 focus:outline-none focus:border-[#FF6B35]"
              />
              {searchOpen && searchResults && (
                <div className="absolute top-full mt-2 left-0 right-0 rounded-xl bg-[#191C22] border border-[#30343D] shadow-2xl shadow-black/60 p-3 z-40 space-y-3">
                  <div>
                    <p className="text-[10px] font-medium text-[#94A3B8] mb-1.5">Tasks</p>
                    {searchResults.tasks.length === 0 ? (
                      <p className="text-xs text-[#94A3B8]/70 px-1">No matching tasks.</p>
                    ) : (
                      searchResults.tasks.map((t) => (
                        <button
                          key={t.id}
                          onClick={() => openTask(t.id, false)}
                          className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-[#22262E] text-xs flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="text-[#F8FAFC] truncate">{t.task_name}</span>
                          <span className="text-[10px] text-[#94A3B8] shrink-0">
                            {CATEGORY_LABELS[t.category as AnalysisCategory] ?? t.category}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                  <div className="border-t border-[#30343D]/60 pt-2">
                    <p className="text-[10px] font-medium text-[#8B5CF6] mb-1.5">Experience Memory</p>
                    {searchResults.experiences.length === 0 ? (
                      <p className="text-xs text-[#94A3B8]/70 px-1">No matching lessons.</p>
                    ) : (
                      searchResults.experiences.map((e) => (
                        <button
                          key={e.id}
                          onClick={() => {
                            setSearchOpen(false);
                            navigate('experience_memory');
                          }}
                          className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-[#22262E] text-xs text-[#F8FAFC] truncate cursor-pointer"
                        >
                          {e.learned_lesson}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setTourOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#191C22] hover:bg-[#22262E] border border-[#30343D] hover:border-[#FF6B35] text-xs font-medium text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Start 2-minute interactive demo tour"
              aria-label="Start 2-minute demo tour"
            >
              <Play className="w-3.5 h-3.5 text-[#FF6B35]" />
              <span className="hidden md:inline">Demo Tour</span>
            </button>
            <button
              onClick={toggleTheme}
              className="p-2 rounded-full bg-[#191C22] border border-[#30343D] text-[#94A3B8] hover:text-[#F8FAFC] hover:border-[#FF6B35] transition-colors cursor-pointer"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-[#FF6B35]" />
              ) : (
                <Moon className="w-4 h-4 text-[#8B5CF6]" />
              )}
            </button>
            <button
              onClick={() => navigate('new_analysis')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FF6B35] hover:bg-[#ff7a49] text-xs font-semibold text-[#0B0D10] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Data
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                className="relative p-2 rounded-full bg-[#191C22] border border-[#30343D] text-[#94A3B8] hover:text-[#F8FAFC] cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#FF6B35] text-[10px] font-bold text-[#0B0D10] flex items-center justify-center tabular-nums">
                    {notifications.length > 9 ? '9+' : notifications.length}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl bg-[#191C22] border border-[#30343D] shadow-2xl shadow-black/60 p-3 z-40">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#30343D]/70">
                    <span className="text-xs font-semibold text-[#F8FAFC]">Recent Agent Events</span>
                    <button
                      onClick={() => setNotifOpen(false)}
                      className="text-[11px] text-[#94A3B8] hover:text-[#F8FAFC] cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <div className="max-h-64 overflow-y-auto space-y-2">
                    {notifications.length === 0 ? (
                      <p className="text-xs text-[#94A3B8] py-4 text-center">No events recorded yet.</p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => openTask(n.taskId, false)}
                          className="w-full text-left p-2 rounded-lg hover:bg-[#22262E] transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="font-mono text-[#8B5CF6]">{n.level}</span>
                            <span className="text-[#94A3B8]">{formatRelativeTime(n.createdAt)}</span>
                          </div>
                          <p className="text-xs text-[#F8FAFC] mt-0.5 line-clamp-2">{n.message}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile menu */}
            <div className="relative">
              <button
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="w-9 h-9 rounded-full flex items-center justify-center bg-[#191C22] border border-[#30343D] text-[#94A3B8] hover:text-[#F8FAFC] hover:border-[#FF6B35] transition-colors shrink-0 cursor-pointer"
                aria-label="User menu"
              >
                <User className="w-4 h-4" />
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-xl bg-[#191C22] border border-[#30343D] shadow-2xl shadow-black/60 p-3 z-40 space-y-2">
                  <div className="pb-2 border-b border-[#30343D]/70">
                    <p className="text-xs font-semibold text-[#F8FAFC]">Lead Data Analyst</p>
                    <p className="text-[11px] text-[#94A3B8]">EVOLearn AI · PS07 Workspace</p>
                  </div>
                  <div className="text-[11px] text-[#94A3B8] space-y-1 py-1">
                    <p>Database: {health?.database === 'sqlite' ? 'SQLite persistent' : 'Unknown'}</p>
                    <p>AI Narrative: {health?.aiConfigured ? 'Connected' : 'Deterministic fallback'}</p>
                  </div>
                  <button
                    onClick={() => {
                      setProfileOpen(false);
                      setShowWelcome(true);
                      window.scrollTo({ top: 0 });
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-[#22262E] text-xs font-medium text-[#F8FAFC] cursor-pointer"
                  >
                    <Home className="w-3.5 h-3.5 text-[#FF6B35]" /> Welcome Page
                  </button>
                  <button
                    onClick={() => setConfirmClearOpen(true)}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-[#EF4444]/15 text-xs font-medium text-[#EF4444] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Reset Workspace Data
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={activePage}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
            >
              {activePage === 'dashboard' && (
                <DashboardPage
                  onNavigate={navigate}
                  onOpenTask={openTask}
                  refreshKey={refreshKey}
                />
              )}
              {activePage === 'new_analysis' && (
                <NewAnalysisPage onTaskStarted={handleTaskStarted} />
              )}
              {activePage === 'live_agent' && (
                <LiveAgentPage
                  activeTaskId={liveTaskId}
                  onSelectTask={(tid) => setLiveTaskId(tid)}
                  onOpenTaskDetail={(tid) => openTask(tid, false)}
                  onNavigate={navigate}
                  onTaskComplete={() => setRefreshKey((k) => k + 1)}
                />
              )}
              {activePage === 'experience_memory' && (
                <ExperienceMemoryPage
                  onNavigate={navigate}
                  onOpenTask={(tid) => openTask(tid, false)}
                  refreshKey={refreshKey}
                />
              )}
              {activePage === 'learning_insights' && (
                <LearningInsightsPage
                  onNavigate={navigate}
                  onOpenTask={(tid) => openTask(tid, false)}
                  refreshKey={refreshKey}
                />
              )}
              {activePage === 'analytics' && (
                <AnalyticsPage onNavigate={navigate} refreshKey={refreshKey} />
              )}
              {activePage === 'task_history' && (
                <TaskHistoryPage
                  selectedTaskId={historyTaskId}
                  onSelectTask={setHistoryTaskId}
                  onNavigate={navigate}
                  onOpenLive={(tid) => openTask(tid, true)}
                  onTaskDeleted={(tid) => {
                    if (liveTaskId === tid) setLiveTaskId(null);
                    setRefreshKey((k) => k + 1);
                  }}
                  refreshKey={refreshKey}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Confirm clear modal */}
      <Modal
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        title="Reset Workspace Data?"
        maxWidth="max-w-md"
      >
        <p className="text-xs text-[#94A3B8] leading-relaxed">
          This clears all uploaded datasets, tasks, evaluations, events, and Experience Memory records so you can start a clean hackathon demonstration from scratch.
        </p>
        <div className="flex justify-end gap-2 mt-5">
          <button
            onClick={() => setConfirmClearOpen(false)}
            className="px-4 py-2 rounded-lg bg-[#22262E] text-xs font-medium text-[#F8FAFC] cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={() => void handleClearWorkspace()}
            className="px-4 py-2 rounded-lg bg-[#EF4444] text-xs font-semibold text-white cursor-pointer"
          >
            Reset Everything
          </button>
        </div>
      </Modal>

        </div>
      )}

      <DemoTour
        open={tourOpen}
        onClose={() => setTourOpen(false)}
        onApplyStep={handleApplyTourStep}
      />
    </>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
}
