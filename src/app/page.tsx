import React from 'react';
import {
  ArrowLeft,
  CheckCheck,
  Heart,
  Lock,
  MoreVertical,
  Phone,
  Video,
  Zap,
} from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import {
  LandingDesktopNavTopics,
  LandingFooterLinks,
  LandingHeaderActions,
  LandingHeroActions,
  LandingMenuButton,
  LandingNavDrawer,
  LandingProvider,
} from '@/components/landing/LandingInteractive';

export default function LandingPage() {
  const features = [
    {
      title: 'Private & Secure',
      description: 'Your chats stay between you two.',
      icon: Lock,
    },
    {
      title: 'Real-time Messaging',
      description: 'Send and receive messages instantly.',
      icon: Zap,
    },
    {
      title: 'Couple Space',
      description: 'Share memories, notes and special moments.',
      icon: Heart,
    },
  ];

  return (
    <LandingProvider>
      <div
        className="min-h-[100dvh] w-full max-w-full overflow-x-clip text-[#FDF7F2] flex flex-col"
        style={{ background: 'linear-gradient(180deg, #471F2E 0%, #3E1B28 60%, #361622 100%)' }}
      >
        {/* Minimal Translucent Overlay Header matching reference */}
        <header className="fixed top-0 left-0 right-0 z-30 w-full bg-[#3A1926]/28 backdrop-blur-md border-b border-white/10 safe-top">
          <nav className="max-w-6xl mx-auto px-3.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <LandingMenuButton />
              <Logo size="sm" href="/" textClassName="!text-white drop-shadow-sm" />
            </div>

            <LandingDesktopNavTopics />

            <LandingHeaderActions />
          </nav>

          {/* Outside-touch Dismissible Hamburger Drawer */}
          <LandingNavDrawer />
        </header>

        {/* Full-Viewport Romantic Sunset Welcome Hero */}
        <section
          id="hero"
          className="relative w-full min-h-[100dvh] flex flex-col justify-between overflow-hidden"
        >
          <picture className="contents">
            <source
              type="image/avif"
              srcSet="/images/hero-sunset-640.avif 640w, /images/hero-sunset-1024.avif 1024w"
              sizes="100vw"
            />
            <source
              type="image/webp"
              srcSet="/images/hero-sunset-640.webp 640w, /images/hero-sunset-1024.webp 1024w"
              sizes="100vw"
            />
            <img
              src="/images/hero-sunset.jpg"
              alt="Couple sitting together watching golden sunset on ZONO"
              width={896}
              height={1200}
              fetchPriority="high"
              decoding="async"
              className="absolute inset-0 w-full h-full object-cover object-[50%_58%] sm:object-[50%_54%]"
            />
          </picture>

          {/* Warm sunset top tint & smooth rosewood blend into scroll section */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(180deg, rgba(64, 24, 39, 0.36) 0%, rgba(253, 247, 242, 0.06) 17%, rgba(253, 247, 242, 0.02) 48%, rgba(62, 24, 38, 0.45) 79%, #471F2E 100%)',
            }}
          />

          <div className="relative z-10 w-full max-w-md mx-auto flex-1 flex flex-col justify-between px-6 pt-[max(4.5rem,calc(env(safe-area-inset-top)+4rem))] pb-[max(2.1rem,calc(env(safe-area-inset-bottom)+1.5rem))]">
            {/* Sky Title Group */}
            <div className="text-center shrink-0 pt-1">
              <Heart className="w-7 h-7 sm:w-8 sm:h-8 mx-auto text-[#743B50] stroke-[1.85]" />
              <h1 className="mt-1 font-serif text-[42px] sm:text-[54px] font-bold tracking-[0.04em] text-[#351A25] leading-none drop-shadow-[0_1px_10px_rgba(255,244,240,0.45)]">
                ZONO
              </h1>
              <p className="mt-2 text-[17px] sm:text-[19px] font-medium leading-[1.3] text-[#462130]">
                A Private World
                <br />
                For Two ♡
              </p>
            </div>

            {/* Leave sunlit couple embracing clearly visible in center */}
            <div className="flex-1 min-h-[100px] sm:min-h-[140px]" />

            {/* All 3 CTAs cleanly visible in first viewport */}
            <LandingHeroActions />
          </div>

          {/* Gentle convex transition arc into scroll section */}
          <div
            className="relative z-10 w-full h-5 sm:h-7 rounded-t-[100%] bg-[#471F2E] -mt-2 pointer-events-none"
            aria-hidden="true"
          />
        </section>

        {/* Scroll-Down Introduction Section */}
        <section id="intro" className="w-full max-w-2xl mx-auto px-6 pt-3 pb-7 sm:pt-5 sm:pb-9 text-center">
          <h2 className="text-[28px] sm:text-4xl font-bold text-[#FDF7F2] tracking-tight leading-tight">
            A private space
            <br />
            just for two
          </h2>
          <p className="text-[13px] sm:text-base text-[#EACFC2]/90 mt-3 leading-relaxed max-w-sm mx-auto">
            Chat, share notes, photos and more with your special one — safely and privately.
          </p>
        </section>

        {/* Clean Stacked Feature List matching reference */}
        <section id="features" className="w-full max-w-md lg:max-w-4xl mx-auto px-6 pb-8 sm:pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-7">
            {features.map((feat) => {
              const Icon = feat.icon;
              return (
                <div key={feat.title} className="flex items-start lg:flex-col gap-4 lg:gap-3">
                  <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/20 text-[#F4E4E7] flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5 stroke-[1.9]" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-[15px] sm:text-base font-bold text-[#FDF7F2] leading-snug">
                      {feat.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-[#EACFC2]/85 mt-0.5 leading-relaxed">
                      {feat.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Premium Conversation Preview Mockup */}
        <section className="w-full max-w-xl mx-auto px-4 sm:px-6 pt-1 flex-1 flex items-end justify-center overflow-hidden">
          <div
            className="w-full max-w-[300px] sm:max-w-[325px] rounded-t-[36px] border-t-[5px] border-x-[5px] border-[#78485A]/75 shadow-2xl overflow-hidden translate-y-2"
            style={{ background: 'linear-gradient(180deg, #542838 0%, #6A374A 100%)' }}
          >
            {/* Status Bar */}
            <div className="px-5 pt-2.5 pb-1.5 flex items-center justify-between text-[10px] font-semibold text-white/90">
              <span>8:29</span>
              <div className="w-16 h-3.5 rounded-full bg-[#2B141D]" aria-hidden="true" />
              <div className="flex items-center gap-1">
                <span className="inline-block w-3.5 h-2 border border-white/85 rounded-[2px] bg-white/80" />
              </div>
            </div>

            {/* Chat Header */}
            <div className="px-3 py-2.5 flex items-center justify-between gap-2 text-white border-b border-white/10">
              <div className="flex items-center gap-2 min-w-0">
                <ArrowLeft className="w-4 h-4 text-white/90 shrink-0" />
                <div className="w-7 h-7 rounded-full bg-[#D9A1AC]/25 border border-[#D9A1AC]/55 flex items-center justify-center text-[11px] font-bold text-[#FDF7F2] shrink-0">
                  M
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate leading-tight">My Love ♡</div>
                  <div className="text-[10px] text-[#4ADE80] flex items-center gap-1 font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#21C063] inline-block" />
                    <span>Online</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2.5 text-white/85 shrink-0">
                <Video className="w-3.5 h-3.5" />
                <Phone className="w-3.5 h-3.5" />
                <MoreVertical className="w-3.5 h-3.5" />
              </div>
            </div>

            {/* Sample Chat Bubbles */}
            <div className="px-3.5 pt-4 pb-8 space-y-3">
              <div className="flex justify-start">
                <div className="max-w-[82%] bg-[#F4E4E7] text-[#30242B] px-3.5 py-2 rounded-2xl rounded-tl-sm shadow-sm">
                  <div className="flex items-end gap-2">
                    <span className="text-xs sm:text-[13px] font-medium">Heyy ❤️</span>
                    <span className="text-[9px] text-[#7B636F] flex items-center gap-0.5 shrink-0">
                      8:20 PM
                      <CheckCheck className="w-3 h-3 text-[#34B7F1]" />
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <div className="max-w-[84%] bg-[#F4E4E7] text-[#30242B] px-3.5 py-2 rounded-2xl rounded-tr-sm shadow-sm">
                  <div className="flex items-end gap-2">
                    <span className="text-xs sm:text-[13px] font-medium">Miss you... ❤️</span>
                    <span className="text-[9px] text-[#7B636F] flex items-center gap-0.5 shrink-0">
                      8:21 PM
                      <CheckCheck className="w-3 h-3 text-[#34B7F1]" />
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Rounded Rosewood Footer */}
        <footer className="relative z-10 w-full rounded-t-[28px] bg-[#4E2434]/95 border-t border-white/10 text-white py-9 sm:py-11 px-4 sm:px-6 safe-bottom">
          <div className="max-w-4xl mx-auto flex flex-col items-center text-center">
            <Logo size="md" href="/" textClassName="!text-white" />

            <p className="text-xs sm:text-sm text-[#EACFC2]/90 mt-2.5 flex items-center justify-center gap-1.5">
              <span>Your private space for two.</span>
              <Heart className="w-3.5 h-3.5 text-[#EACFC2]/90" />
            </p>

            <LandingFooterLinks />
          </div>
        </footer>
      </div>
    </LandingProvider>
  );
}
