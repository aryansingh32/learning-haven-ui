import { Link, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { GraduationCap, ChevronRight, Clock, CalendarClock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MOTION_DURATION, MOTION_EASE } from '@/lib/motion';
import { useCampusMe, useMyAssignments } from '@/hooks/useCampus';
import { assignmentStatus, sortTodo, timeUntil } from './assignmentStatus';
import { DueCourses } from './CollegeCourses';

/** Dashboard card with the student's next college tests. Renders nothing for Forge-only learners. */
export function CollegeTestsWidget() {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const { isStudent, colleges } = useCampusMe();
  const { data } = useMyAssignments(isStudent);
  if (!isStudent) return null;

  const all = data ?? [];
  const todo = sortTodo(all.filter((a) => assignmentStatus(a).bucket === 'todo'));
  const upcoming = all.filter((a) => a.state === 'upcoming').sort((a, b) => +new Date(a.opensAt) - +new Date(b.opensAt));
  const items = [...todo, ...upcoming].slice(0, 3);

  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-2 border-b border-border pb-3">
        <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground flex items-center gap-2">
          <GraduationCap className="w-5 h-5 text-primary shrink-0" aria-hidden="true" /> {colleges[0]?.orgName ?? 'My college'}
        </h2>
        <Link to="/college" className="min-h-11 inline-flex items-center text-sm font-semibold text-primary hover:underline underline-offset-4">
          View all
        </Link>
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No college tests due. You are all caught up.</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((a, i) => {
            const s = assignmentStatus(a);
            return (
              <motion.li
                key={a.id}
                initial={reduce ? false : { opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: MOTION_DURATION.ui, delay: reduce ? 0 : Math.min(i * 0.03, 0.1), ease: MOTION_EASE.out }}
              >
                <button
                  type="button"
                  onClick={() => navigate(a.state === 'open' ? `/college/tests/${a.id}` : '/college')}
                  className="forge-press group w-full min-h-14 flex items-center gap-3 py-3 text-left hover:text-primary transition-colors motion-reduce:transition-none"
                >
                  <span className={cn(
                    'w-8 h-8 rounded-lg flex items-center justify-center shrink-0',
                    a.state === 'open' ? 'bg-primary/10 text-primary' : 'bg-secondary text-muted-foreground',
                  )}>
                    {a.state === 'open' ? <Clock className="w-4 h-4" aria-hidden="true" /> : <CalendarClock className="w-4 h-4" aria-hidden="true" />}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-base leading-6 font-semibold text-foreground">{a.title}</span>
                    <span className="block text-sm text-muted-foreground tabular-nums">
                      {s.action.kind === 'resume' ? 'In progress · ' : ''}
                      {a.state === 'open' ? `Closes in ${timeUntil(a.closesAt)}` : `Opens in ${timeUntil(a.opensAt)}`}
                    </span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-primary shrink-0 transition-transform duration-150 ease-out [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
                </button>
              </motion.li>
            );
          })}
        </ul>
      )}
      <DueCourses />
    </section>
  );
}
