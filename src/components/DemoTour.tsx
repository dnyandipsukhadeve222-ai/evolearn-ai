import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Pause, Play, RotateCcw, X } from 'lucide-react';
import type { PageId } from '../types';

export interface DemoTourStep {
  id: string;
  durationSec: number;
  screen: 'welcome' | 'app';
  page?: PageId;
  scrollTargetId?: string;
  openLatestTask?: boolean;
}

export const DEMO_TOUR_STEPS: DemoTourStep[] = [
  { id: 'welcome', durationSec: 15, screen: 'welcome', scrollTargetId: 'overview' },
  { id: 'loop-3d', durationSec: 10, screen: 'welcome', scrollTargetId: 'loop-3d' },
  { id: 'dashboard', durationSec: 13, screen: 'app', page: 'dashboard' },
  { id: 'new-analysis', durationSec: 12, screen: 'app', page: 'new_analysis' },
  { id: 'live-agent', durationSec: 12, screen: 'app', page: 'live_agent' },
  { id: 'experience-memory', durationSec: 12, screen: 'app', page: 'experience_memory' },
  { id: 'learning-insights', durationSec: 11, screen: 'app', page: 'learning_insights' },
  { id: 'analytics', durationSec: 10, screen: 'app', page: 'analytics' },
  { id: 'task-history-diff', durationSec: 13, screen: 'app', page: 'task_history', openLatestTask: true },
  { id: 'wrap-up', durationSec: 12, screen: 'app', page: 'dashboard' },
];

export function DemoTour({
  open,
  onClose,
  onApplyStep,
}: {
  open: boolean;
  onClose: () => void;
  onApplyStep: (step: DemoTourStep) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [completed, setCompleted] = useState(false);
  const stepElapsedMsRef = useRef(0);

  const currentStep = DEMO_TOUR_STEPS[stepIndex] ?? DEMO_TOUR_STEPS[0];
  const onApplyStepRef = useRef(onApplyStep);
  onApplyStepRef.current = onApplyStep;

  useEffect(() => {
    if (!open) return;
    setStepIndex(0);
    stepElapsedMsRef.current = 0;
    setPlaying(true);
    setCompleted(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    onApplyStepRef.current(currentStep);

    const scrollTimer = window.setTimeout(() => {
      if (currentStep.screen === 'welcome' && currentStep.scrollTargetId) {
        const el = document.getElementById(currentStep.scrollTargetId);
        if (el) {
          el.scrollIntoView({
            behavior: prefersReducedMotion ? 'auto' : 'smooth',
            block: currentStep.scrollTargetId === 'overview' ? 'start' : 'center',
          });
          return;
        }
      }
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    }, 120);

    return () => window.clearTimeout(scrollTimer);
  }, [open, stepIndex, currentStep, prefersReducedMotion]);

  useEffect(() => {
    if (!open || !playing || completed) return;

    let lastTick = performance.now();
    const interval = window.setInterval(() => {
      const now = performance.now();
      const delta = now - lastTick;
      lastTick = now;

      const targetMs = currentStep.durationSec * 1000;
      const next = stepElapsedMsRef.current + delta;
      if (next >= targetMs) {
        if (stepIndex < DEMO_TOUR_STEPS.length - 1) {
          stepElapsedMsRef.current = 0;
          setStepIndex((i) => i + 1);
        } else {
          stepElapsedMsRef.current = targetMs;
          setPlaying(false);
          setCompleted(true);
        }
      } else {
        stepElapsedMsRef.current = next;
      }
    }, 100);

    return () => window.clearInterval(interval);
  }, [open, playing, completed, stepIndex, currentStep.durationSec]);

  const handleReplay = useCallback(() => {
    stepElapsedMsRef.current = 0;
    setStepIndex(0);
    setCompleted(false);
    setPlaying(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === ' ') {
        e.preventDefault();
        if (completed) handleReplay();
        else setPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, completed, handleReplay, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.96 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          className="fixed bottom-4 right-4 z-50 inline-flex items-center gap-1 p-1.5 rounded-xl bg-[#191C22]/95 backdrop-blur-md border border-[#30343D] shadow-xl shadow-black/50"
          role="region"
          aria-label="Demo controls"
        >
          {completed ? (
            <button
              type="button"
              onClick={handleReplay}
              aria-label="Replay demo"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FF6B35] hover:bg-[#ff7a49] text-xs font-semibold text-[#0B0D10] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Play</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? 'Pause demo' : 'Play demo'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FF6B35] hover:bg-[#ff7a49] text-xs font-semibold text-[#0B0D10] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {playing ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>Play</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cancel demo"
            title="Cancel"
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#EF4444] hover:bg-[#EF4444]/10 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
