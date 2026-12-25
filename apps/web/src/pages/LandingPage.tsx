import '@/components/forge-landing/ForgeLanding.css';

import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { trackPageView } from '@/lib/analytics';
import { gsap, MOTION_QUERIES, PUBLIC_EASE, PUBLIC_SOFT_EASE, ScrollTrigger, SplitText, useGSAP } from '@/lib/gsap';
import { useMagnetic, usePointerGlow } from '@/components/forge-motion/KineticControls';

const SPARK_COLORS = ['#F2C14E', '#E8954A', '#6B3FA0', '#2A63BC', '#A9D3EF'] as const;
const GOALS = [
  'learn arrays',
  'build a Calculator CLI',
  'crack a mock test',
  'land an internship',
] as const;
const REPLY_LABELS = [
  'Ask for a hint',
  'Answer the Mentor',
  'See the reply',
  'Start over',
] as const;

export default function LandingPage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const pageRef = useRef<HTMLDivElement | null>(null);
  const glowRef = useRef<HTMLDivElement | null>(null);
  const heroTitleRef = useRef<HTMLHeadingElement | null>(null);
  const piecesGridRef = useRef<HTMLDivElement | null>(null);
  const mentorSectionRef = useRef<HTMLDivElement | null>(null);
  const sparkTimersRef = useRef<number[]>([]);
  const heroCtaRef = useMagnetic<HTMLButtonElement>(0.24, 7);
  const closeCtaRef = useMagnetic<HTMLButtonElement>(0.24, 7);

  usePointerGlow(pageRef, glowRef);

  const [goalIdx, setGoalIdx] = useState(0);
  const [ran, setRan] = useState(false);
  const [stored, setStored] = useState(false);
  const [chat, setChat] = useState(0);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      // Kinetic SplitText hero entrance (starts readable — never traps headline invisible).
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const heading = heroTitleRef.current;
        let split: SplitText | null = null;
        if (heading) {
          split = SplitText.create(heading, { type: 'words' });
          gsap.from(split.words, {
            yPercent: 26,
            autoAlpha: 0.72,
            duration: 0.56,
            stagger: 0.045,
            ease: PUBLIC_EASE,
            clearProps: 'transform,opacity,visibility',
          });
        }

        gsap.from('[data-fl-hero-sub]', {
          y: 12,
          autoAlpha: 0.78,
          duration: 0.44,
          stagger: 0.06,
          delay: 0.08,
          ease: PUBLIC_SOFT_EASE,
          clearProps: 'transform,opacity,visibility',
        });

        // Mentor & close section clean scroll arrivals
        const mentorEl = mentorSectionRef.current;
        if (mentorEl) {
          gsap.from(mentorEl.querySelectorAll('[data-fl-reveal]'), {
            y: 18,
            autoAlpha: 0.72,
            duration: 0.46,
            stagger: 0.07,
            ease: PUBLIC_EASE,
            clearProps: 'transform,opacity,visibility',
            scrollTrigger: {
              trigger: mentorEl,
              start: 'top 84%',
              once: true,
            },
          });
        }

        gsap.from('[data-fl-close]', {
          y: 18,
          autoAlpha: 0.78,
          duration: 0.48,
          ease: PUBLIC_EASE,
          clearProps: 'transform,opacity,visibility',
          scrollTrigger: {
            trigger: '[data-fl-close]',
            start: 'top 88%',
            once: true,
          },
        });

        return () => {
          split?.revert();
        };
      });

      // Desktop-only scroll velocity pendulum + pointer cord physics on hanging pieces.
      mm.add(MOTION_QUERIES.desktop, () => {
        const grid = piecesGridRef.current;
        if (!grid) return;

        const pieces = Array.from(grid.querySelectorAll<HTMLElement>('.fl-piece'));
        const drops = Array.from(grid.querySelectorAll<HTMLElement>('.fl-drop'));
        const rotQuick = pieces.map((el) => gsap.quickTo(el, 'rotation', { duration: 0.55, ease: 'elastic.out(0.9, 0.45)' }));
        const yQuick = pieces.map((el) => gsap.quickTo(el, 'y', { duration: 0.35, ease: PUBLIC_SOFT_EASE }));

        let resetTimer: number | null = null;
        const st = ScrollTrigger.create({
          trigger: grid,
          start: 'top bottom',
          end: 'bottom top',
          onUpdate: (self) => {
            const v = self.getVelocity();
            const tilt = Math.max(-3.6, Math.min(3.6, v * 0.0014));
            rotQuick.forEach((fn, i) => fn(tilt * (i % 2 === 0 ? 1 : -0.85)));
            if (resetTimer) window.clearTimeout(resetTimer);
            resetTimer = window.setTimeout(() => {
              rotQuick.forEach((fn) => fn(0));
            }, 90);
          },
        });

        const cleanups: Array<() => void> = [];
        drops.forEach((drop, idx) => {
          const onMove = (e: PointerEvent) => {
            const rect = drop.getBoundingClientRect();
            const relX = (e.clientX - (rect.left + rect.width / 2)) / Math.max(1, rect.width / 2);
            const angle = Math.max(-4.5, Math.min(4.5, relX * -3.8));
            rotQuick[idx](angle);
            yQuick[idx](7);
          };
          const onLeave = () => {
            rotQuick[idx](0);
            yQuick[idx](0);
          };
          drop.addEventListener('pointermove', onMove, { passive: true });
          drop.addEventListener('pointerleave', onLeave, { passive: true });
          cleanups.push(() => {
            drop.removeEventListener('pointermove', onMove);
            drop.removeEventListener('pointerleave', onLeave);
          });
        });

        return () => {
          if (resetTimer) window.clearTimeout(resetTimer);
          st.kill();
          cleanups.forEach((fn) => fn());
        };
      });

      return () => mm.revert();
    },
    { scope: pageRef },
  );

  useEffect(() => {
    trackPageView('/');
    if (isAuthenticated) {
      navigate('/dashboard', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const interval = window.setInterval(() => {
      if (calm.matches) return;
      setGoalIdx((prev) => (prev + 1) % GOALS.length);
    }, 2400);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const timers = sparkTimersRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers.length = 0;
    };
  }, []);

  const getCoords = (e: React.MouseEvent<HTMLDivElement> | React.PointerEvent<HTMLDivElement>) => {
    const page = pageRef.current;
    if (!page) return [0, 0] as const;
    const r = page.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };

  const handlePageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const page = pageRef.current;
    if (!page || !e.clientX || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const [x, y] = getCoords(e);
    SPARK_COLORS.forEach((color, i) => {
      const spark = document.createElement('i');
      spark.className = 'fl-spark';
      spark.style.cssText = `left:${x}px;top:${y}px;background:${color};z-index:6;--dx:${46 * Math.cos(i * 1.26)}px;--dy:${46 * Math.sin(i * 1.26)}px`;
      page.append(spark);
      const timer = window.setTimeout(() => {
        spark.remove();
      }, 700);
      sparkTimersRef.current.push(timer);
    });
  };

  return (
    <div
      ref={pageRef}
      id="page"
      className="fl-spec-root"
      onClick={handlePageClick}
    >
      <div aria-hidden="true" className="fl-scroll-rail" />
      <div
        ref={glowRef}
        id="glow"
        className="fl-glow"
        aria-hidden="true"
      />

      <div
        style={{
          maxWidth: 1184,
          margin: '0 auto',
          padding: '24px 32px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <b style={{ font: "800 28px 'Bricolage Grotesque', sans-serif" }}>Forge</b>
        <Link to="/signin" style={{ fontWeight: 600, padding: 12 }}>
          Sign in
        </Link>
      </div>

      <div
        style={{
          maxWidth: 1184,
          margin: '0 auto',
          padding: '16px 32px 40px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 32,
          alignItems: 'flex-end',
        }}
      >
        <h1
          ref={heroTitleRef}
          style={{
            flex: '2 1 560px',
            fontSize: 'clamp(44px, 7vw, 88px)',
            lineHeight: 0.92,
            fontWeight: 800,
          }}
        >
          Come in raw.
          <br />
          Leave job&#8209;ready.
        </h1>

        <p
          data-fl-hero-sub
          style={{
            flexBasis: '100%',
            order: 3,
            font: "500 28px 'Bricolage Grotesque', sans-serif",
          }}
        >
          Today I want to{' '}
          <span
            id="goalLine"
            aria-live="off"
            style={{
              display: 'inline-block',
              borderBottom: `5px solid ${SPARK_COLORS[goalIdx]}`,
            }}
          >
            <span key={goalIdx} id="goal" className="fl-word" style={{ display: 'inline-block' }}>
              {GOALS[goalIdx]}
            </span>
          </span>
        </p>

        <div
          data-fl-hero-sub
          style={{
            flex: '1 1 300px',
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
          }}
        >
          <p style={{ fontSize: 19, lineHeight: 1.5 }}>
            Courses, coding practice, real projects, mock tests and job tools in one place, with an
            AI Mentor beside you.
          </p>
          <button
            ref={heroCtaRef}
            type="button"
            className="fl-cta-magnetic"
            style={{
              background: '#171A35',
              color: '#fff',
              border: 0,
              borderRadius: 99,
              padding: '0 32px',
              alignSelf: 'flex-start',
            }}
            onClick={() => navigate('/signup')}
          >
            Start free
          </button>
          <p style={{ fontSize: 14 }}>Chapter 1 of every course is free to try.</p>
        </div>
      </div>

      <div className="fl-heat" style={{ height: 16 }} />

      <p style={{ textAlign: 'center', padding: '4px 32px 0', fontSize: 15 }}>
        Take a closer look. Some of these pieces work.
      </p>

      <div ref={piecesGridRef} className="fl-pieces-grid">
        {/* Learn */}
        <div className="fl-drop fl-drop-1">
          <div className="fl-cord" style={{ background: '#F2C14E' }} />
          <div
            className="fl-piece"
            style={{
              background: '#F2C14E',
              color: '#171A35',
              borderRadius: '4px 4px 28px 28px',
              padding: '22px 16px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              minHeight: 330,
              boxSizing: 'border-box',
            }}
          >
            <h3 style={{ fontSize: 30 }}>Learn</h3>
            <p style={{ fontSize: 15, lineHeight: 1.45 }}>Story-led chapters with quizzes.</p>
            <div
              style={{
                marginTop: 'auto',
                background: '#fff',
                color: '#171A35',
                borderRadius: '4px 4px 18px 18px',
                padding: 14,
                fontSize: 13,
                lineHeight: 2,
              }}
            >
              ✓ Variables
              <br />
              ✓ Loops
              <br />
              <b>● Arrays</b>
              <br />○ Strings
            </div>
          </div>
        </div>

        {/* Practise */}
        <div className="fl-drop fl-drop-2">
          <div className="fl-cord" style={{ background: '#E8954A' }} />
          <div
            className="fl-piece"
            style={{
              background: '#E8954A',
              color: '#171A35',
              borderRadius: '4px 4px 28px 28px',
              padding: '22px 16px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              minHeight: 330,
              boxSizing: 'border-box',
            }}
          >
            <h3 style={{ fontSize: 30 }}>Practise</h3>
            <p style={{ fontSize: 15, lineHeight: 1.45 }}>
              Write code. The judge runs it right here.
            </p>
            <div
              style={{
                marginTop: 'auto',
                background: '#fff',
                color: '#171A35',
                borderRadius: '4px 4px 18px 18px',
                padding: 14,
                fontSize: 13,
                lineHeight: 2,
              }}
            >
              <span style={{ fontFamily: 'monospace' }}>twoSum(nums, 9)</span>
              <br />
              ✓ Case 1 passed
              <br />
              ✓ Case 2 passed
              <br />
              <span key={ran ? 'p' : 'w'} id="case3" className={ran ? 'fl-pop' : undefined} style={{ display: 'inline-block', fontWeight: ran ? 600 : 400, color: ran ? '#1F7A55' : 'inherit' }}>
                {ran ? '✓ Case 3 passed' : '○ Case 3 waiting'}
              </span>
              <br />
              <button
                id="run"
                type="button"
                style={{
                  background: '#171A35',
                  color: '#fff',
                  border: 0,
                  borderRadius: 99,
                  padding: '0 18px',
                  minHeight: 44,
                  fontSize: 13,
                }}
                onClick={() => setRan((prev) => !prev)}
              >
                {ran ? 'Run again' : 'Run tests'}
              </button>
            </div>
          </div>
        </div>

        {/* Build */}
        <div className="fl-drop fl-drop-3">
          <div className="fl-cord" style={{ background: '#6B3FA0' }} />
          <div
            className="fl-piece"
            style={{
              background: '#6B3FA0',
              color: '#fff',
              borderRadius: '4px 4px 28px 28px',
              padding: '22px 16px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              minHeight: 330,
              boxSizing: 'border-box',
            }}
          >
            <h3 style={{ fontSize: 30 }}>Build</h3>
            <p style={{ fontSize: 15, lineHeight: 1.45 }}>
              Build a Calculator CLI or Habit Tracker App.
            </p>
            <div
              style={{
                marginTop: 'auto',
                background: '#fff',
                color: '#171A35',
                borderRadius: '4px 4px 18px 18px',
                padding: 14,
                fontSize: 13,
                lineHeight: 2,
              }}
            >
              <b>Your Calculator CLI</b>
              <br />
              ✓ Parse arithmetic
              <br />
              ✓ Handle precedence
              <br />
              <button
                id="store"
                type="button"
                aria-pressed={stored}
                className={stored ? 'fl-pop' : undefined}
                style={{
                  background: 'none',
                  border: 0,
                  padding: 0,
                  minHeight: 44,
                  fontSize: 13,
                  color: stored ? '#1F7A55' : '#171A35',
                  fontWeight: stored ? 600 : 400,
                }}
                onClick={() => setStored((prev) => !prev)}
              >
                {stored ? '✓ Handle edge cases' : '○ Edge cases (tap)'}
              </button>
            </div>
          </div>
        </div>

        {/* Test */}
        <div className="fl-drop fl-drop-4">
          <div className="fl-cord" style={{ background: '#2A63BC' }} />
          <div
            className="fl-piece"
            style={{
              background: '#2A63BC',
              color: '#fff',
              borderRadius: '4px 4px 28px 28px',
              padding: '22px 16px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              minHeight: 330,
              boxSizing: 'border-box',
            }}
          >
            <h3 style={{ fontSize: 30 }}>Test</h3>
            <p style={{ fontSize: 15, lineHeight: 1.45 }}>
              Timed test series, like the real exam.
            </p>
            <div
              style={{
                marginTop: 'auto',
                background: '#fff',
                color: '#171A35',
                borderRadius: '4px 4px 18px 18px',
                padding: 14,
                fontSize: 13,
                lineHeight: 2,
              }}
            >
              <b>Question palette</b>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(5, 1fr)',
                  gap: 4,
                  textAlign: 'center',
                }}
              >
                <span style={{ background: '#BDE8D0' }}>1</span>
                <span style={{ background: '#BDE8D0' }}>2</span>
                <span style={{ background: '#F2C14E' }}>3</span>
                <span style={{ background: '#E6E9F0' }}>4</span>
                <span style={{ background: '#E6E9F0' }}>5</span>
              </div>
            </div>
          </div>
        </div>

        {/* Get hired */}
        <div className="fl-drop fl-drop-5">
          <div className="fl-cord" style={{ background: '#A9D3EF' }} />
          <div
            className="fl-piece"
            style={{
              background: '#A9D3EF',
              color: '#171A35',
              borderRadius: '4px 4px 28px 28px',
              padding: '22px 16px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              minHeight: 330,
              boxSizing: 'border-box',
            }}
          >
            <h3 style={{ fontSize: 30 }}>Get hired</h3>
            <p style={{ fontSize: 15, lineHeight: 1.45 }}>
              Certificates, portfolio, resume and jobs.
            </p>
            <div
              style={{
                marginTop: 'auto',
                background: '#fff',
                color: '#171A35',
                borderRadius: '4px 4px 18px 18px',
                padding: 14,
                fontSize: 13,
                lineHeight: 2,
              }}
            >
              <b>Your profile</b>
              <br />
              ✓ Certificate
              <br />
              ✓ Portfolio link
              <br />✓ ATS resume builder
            </div>
          </div>
        </div>
      </div>

      {/* Mentor */}
      <div ref={mentorSectionRef} style={{ background: '#171A35', color: '#fff', padding: '88px 32px' }}>
        <div
          style={{
            maxWidth: 1120,
            margin: '0 auto',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 48,
            alignItems: 'center',
          }}
        >
          <div data-fl-reveal style={{ flex: '1 1 380px' }}>
            <h2 style={{ fontSize: 52, lineHeight: 1 }}>Stuck at 2 AM? Ask the Mentor.</h2>
            <p style={{ marginTop: 20, fontSize: 18, lineHeight: 1.6, color: '#C9CDE4' }}>
              It nudges you to the next step, so the solution is still yours.
            </p>
          </div>
          <div
            data-fl-reveal
            style={{
              flex: '1 1 440px',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              fontSize: 17,
              lineHeight: 1.5,
            }}
          >
            <p
              style={{
                alignSelf: 'flex-end',
                background: '#2A63BC',
                padding: '14px 20px',
                borderRadius: '22px 22px 4px 22px',
              }}
            >
              My two sum is too slow.
            </p>
            <p
              hidden={chat < 1}
              className="fl-msg"
              style={{
                background: '#fff',
                color: '#171A35',
                padding: '14px 20px',
                borderRadius: '22px 22px 22px 4px',
                maxWidth: 420,
              }}
            >
              You check every pair. What could you remember while passing through once?
            </p>
            <p
              hidden={chat < 2}
              className="fl-msg"
              style={{
                alignSelf: 'flex-end',
                background: '#2A63BC',
                padding: '14px 20px',
                borderRadius: '22px 22px 4px 22px',
              }}
            >
              The numbers I’ve seen… a hash map?
            </p>
            <p
              hidden={chat < 3}
              className="fl-msg"
              style={{
                background: '#F2C14E',
                color: '#171A35',
                padding: '14px 20px',
                borderRadius: '22px 22px 22px 4px',
                alignSelf: 'flex-start',
              }}
            >
              Exactly. Try it and run the tests.
            </p>
            <button
              id="reply"
              type="button"
              style={{
                alignSelf: 'center',
                background: 'none',
                color: '#fff',
                border: '2px solid #5C6390',
                borderRadius: 99,
                padding: '0 24px',
              }}
              onClick={() => setChat((prev) => (prev + 1) % 4)}
            >
              {REPLY_LABELS[chat]}
            </button>
          </div>
        </div>
      </div>

      {/* Close */}
      <div data-fl-close style={{ textAlign: 'center', padding: '96px 32px' }}>
        <h2 style={{ fontSize: 64, lineHeight: 1 }}>Your first chapter is waiting.</h2>
        <button
          ref={closeCtaRef}
          type="button"
          className="fl-cta-magnetic"
          style={{
            marginTop: 32,
            background: '#6B3FA0',
            color: '#fff',
            border: 0,
            borderRadius: 99,
            padding: '0 40px',
          }}
          onClick={() => navigate('/signup')}
        >
          Start free
        </button>
      </div>
    </div>
  );
}
