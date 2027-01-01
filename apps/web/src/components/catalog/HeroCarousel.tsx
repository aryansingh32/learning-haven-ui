import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Pause, Play } from 'lucide-react';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious, type CarouselApi } from '@/components/ui/carousel';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import Autoplay from 'embla-carousel-autoplay';
import type { HeroSlide } from './catalog-utils';

const VARIANT_STYLES: Record<HeroSlide['variant'], string> = {
  primary: 'from-[hsl(221_83%_44%)] via-primary to-[hsl(221_83%_38%)] dark:from-[hsl(221_83%_45%)] dark:via-primary/80 dark:to-slate-950',
  dark: 'from-slate-900 via-slate-800 to-[hsl(221_83%_40%)] dark:from-slate-950 dark:via-slate-900 dark:to-slate-800',
  accent: 'from-[hsl(221_83%_46%)] via-[hsl(221_83%_38%)] to-slate-900 dark:from-primary/90 dark:via-slate-900 dark:to-background',
};

type Props = { slides: HeroSlide[] };

export function HeroCarousel({ slides }: Props) {
  const navigate = useNavigate();
  const prefersReducedMotion = useMemo(
    () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
    []
  );
  const autoplay = useMemo(
    () => Autoplay({ delay: 6500, stopOnInteraction: true, playOnInit: !prefersReducedMotion }),
    [prefersReducedMotion]
  );
  const [api, setApi] = useState<CarouselApi>();
  const [paused, setPaused] = useState(prefersReducedMotion);
  const multiple = slides.length > 1;

  useEffect(() => {
    if (!api || !multiple) return;
    const onStop = () => setPaused(true);
    const onPlay = () => setPaused(false);
    api.on('autoplay:stop', onStop);
    api.on('autoplay:play', onPlay);
    return () => {
      api.off('autoplay:stop', onStop);
      api.off('autoplay:play', onPlay);
    };
  }, [api, multiple]);

  const toggleAutoplay = () => {
    if (paused) {
      autoplay.play();
      setPaused(false);
    } else {
      autoplay.stop();
      setPaused(true);
    }
  };

  return (
    <section className="w-full mb-6 md:mb-8">
      <Carousel
        setApi={setApi}
        plugins={multiple ? [autoplay] : []}
        className="w-full relative"
        opts={{ loop: multiple }}
        aria-label="Featured highlights"
      >
        <CarouselContent className="-ml-0">
          {slides.map((slide, index) => (
            <CarouselItem key={slide.id} className="pl-0">
              <div
                className={cn(
                  'relative w-full overflow-hidden rounded-2xl md:rounded-3xl',
                  'border border-border/40 shadow-[var(--shadow-card-hover)]',
                  !slide.backgroundImage && 'bg-gradient-to-br',
                  !slide.backgroundImage && (VARIANT_STYLES[slide.variant] || VARIANT_STYLES.primary)
                )}
              >
                {slide.backgroundImage && (
                  <>
                    {/* Use <img> instead of CSS background-image so crossOrigin can be set,
                        preventing OpaqueResponseBlocking (CORB) on external images */}
                    <img
                      src={slide.backgroundImage}
                      alt=""
                      aria-hidden
                      crossOrigin="anonymous"
                      onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      className="absolute inset-0 w-full h-full object-cover object-center z-0 pointer-events-none select-none"
                    />
                    <div className="absolute inset-0 bg-black/65 md:bg-gradient-to-r md:from-black/90 md:via-black/75 md:to-black/40 z-0" />
                  </>
                )}
                {!slide.backgroundImage && (
                  <div className="absolute inset-0 opacity-[0.14] [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:22px_22px] z-0" aria-hidden />
                )}
                <div className="relative z-10 px-5 md:px-10 py-8 md:py-12 pb-16 md:pb-12 grid md:grid-cols-[1fr_300px] gap-8 items-center min-h-[240px] md:min-h-[300px]">
                  <div className="text-white space-y-3.5 z-10">
                    {index === 0 ? (
                      <h1 className="font-display text-2xl md:text-4xl font-bold leading-tight max-w-2xl">{slide.title}</h1>
                    ) : (
                      <h2 className="font-display text-2xl md:text-4xl font-bold leading-tight max-w-2xl">{slide.title}</h2>
                    )}
                    <p className="text-body text-white/95 max-w-xl">{slide.subtitle}</p>
                    {slide.tags && slide.tags.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {slide.tags.map((tag) => (
                          <span key={tag} className="text-caption font-semibold px-2.5 py-1 rounded-full bg-black/30 border border-white/30">
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                    {slide.stat && <p className="text-meta font-semibold text-white">{slide.stat}</p>}
                    <Button
                      size="lg"
                      className="mt-2 bg-white text-slate-950 hover:bg-white/90 dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90 font-bold rounded-xl shadow-[0_4px_14px_0_rgba(0,0,0,0.25)] dark:shadow-[0_4px_14px_0_hsl(var(--primary)/0.3)] transition-colors"
                      onClick={() => {
                        const target = (slide.buttonLink || '').trim();
                        if (!target) {
                          navigate('/courses/all');
                          return;
                        }
                        if (/^https?:\/\//i.test(target)) {
                          window.open(target, '_blank', 'noopener,noreferrer');
                          return;
                        }
                        if (typeof window !== 'undefined' && target === window.location.pathname) {
                          const el = document.getElementById('browse-courses') || document.getElementById('recommended-paths');
                          if (el) {
                            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            return;
                          }
                          navigate('/courses/all');
                          return;
                        }
                        navigate(target);
                      }}
                    >
                      {slide.buttonText || 'Explore'} <ArrowRight className="ml-2 w-4 h-4" aria-hidden="true" />
                    </Button>
                  </div>
                  {slide.image && (
                    <div className="hidden md:block relative h-[220px] rounded-2xl overflow-hidden shadow-2xl border border-white/20 dark:border-white/10 z-10">
                      <img
                        src={slide.image}
                        alt=""
                        aria-hidden
                        crossOrigin="anonymous"
                        width={300}
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                        height={220}
                        loading={index === 0 ? 'eager' : 'lazy'}
                        {...{ fetchpriority: index === 0 ? 'high' : 'auto' }}
                        decoding="async"
                        className="w-full h-full object-cover object-top"
                      />
                    </div>
                  )}
                </div>
              </div>
            </CarouselItem>
          ))}
        </CarouselContent>
        {multiple && (
          <div className="absolute bottom-4 right-5 md:right-12 flex items-center gap-2 z-20">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggleAutoplay}
              aria-label={paused ? 'Play slideshow' : 'Pause slideshow'}
              aria-pressed={paused}
              className="h-10 w-10 bg-black/45 hover:bg-black/65 dark:bg-white/15 dark:hover:bg-white/25 border-0 text-white rounded-full transition-colors"
            >
              {paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
            </Button>
            <CarouselPrevious className="static translate-y-0 h-10 w-10 bg-black/45 hover:bg-black/65 dark:bg-white/15 dark:hover:bg-white/25 border-0 text-white rounded-full transition-colors" />
            <CarouselNext className="static translate-y-0 h-10 w-10 bg-black/45 hover:bg-black/65 dark:bg-white/15 dark:hover:bg-white/25 border-0 text-white rounded-full transition-colors" />
          </div>
        )}
      </Carousel>
    </section>
  );
}
