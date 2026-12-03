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
      <div className="min-h-[100dvh] w-full max-w-full overflow-x-clip bg-zono-midnight text-zono-ink flex flex-col">
        {/* Sticky Minimal Header */}
        <header className="sticky top-0 z-30 w-full bg-zono-midnight/95 backdrop-blur-md border-b border-zono-border/40 safe-top">
          <nav className="max-w-6xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <LandingMenuButton />
              <Logo size="sm" href="/" />
            </div>

            <LandingDesktopNavTopics />

            <LandingHeaderActions />
          </nav>

          {/* Outside-touch Dismissible Hamburger Drawer */}
          <LandingNavDrawer />
        </header>

        {/* Hero Section */}
        <section id="hero" className="w-full max-w-6xl mx-auto px-3 sm:px-6 pt-2 pb-8 sm:pt-4 sm:pb-12">
          <div className="relative w-full rounded-[26px] sm:rounded-[32px] overflow-hidden min-h-[370px] min-[400px]:min-h-[410px] sm:min-h-[470px] lg:min-h-[510px] flex items-end sm:items-center shadow-sm">
            <picture className="contents">
              <source
                type="image/avif"
                srcSet="/images/hero-couple-640.avif 640w, /images/hero-couple-1024.avif 1024w, /images/hero-couple-1440.avif 1440w"
                sizes="(max-width: 640px) calc(100vw - 24px), (max-width: 1152px) calc(100vw - 48px), 1104px"
              />
              <source
                type="image/webp"
                srcSet="/images/hero-couple-640.webp 640w, /images/hero-couple-1024.webp 1024w, /images/hero-couple-1440.webp 1440w"
                sizes="(max-width: 640px) calc(100vw - 24px), (max-width: 1152px) calc(100vw - 48px), 1104px"
              />
              <img
                src="/images/hero-couple.jpg"
                alt="Happy couple sharing messages together on ZONO"
                width={1264}
                height={848}
                fetchPriority="high"
                decoding="async"
                className="absolute inset-0 w-full h-full object-cover object-[72%_center] sm:object-center"
              />
            </picture>

            {/* Subtle clean dark gradient scrim for crisp white typography readability */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(95deg, rgba(6, 43, 34, 0.86) 0%, rgba(6, 43, 34, 0.56) 46%, rgba(6, 43, 34, 0.14) 100%), linear-gradient(180deg, rgba(6, 43, 34, 0.12) 0%, rgba(6, 43, 34, 0.52) 100%)',
              }}
            />

            <div className="relative z-10 w-full max-w-xl p-5 sm:p-10 lg:p-14 space-y-4">
              <h1 className="text-[36px] min-[380px]:text-[42px] sm:text-5xl lg:text-[56px] font-bold text-white tracking-tight leading-[1.06]">
                Message
                <br />
                privately
              </h1>

              <p className="text-sm sm:text-base text-white/90 max-w-[300px] sm:max-w-sm leading-relaxed font-normal">
                Simple, reliable, private messaging for two — with the person who matters most.
              </p>

              <LandingHeroActions />
            </div>
          </div>
        </section>

        {/* Introduction Section */}
        <section id="intro" className="w-full max-w-2xl mx-auto px-5 sm:px-6 pt-3 pb-7 sm:pt-4 sm:pb-10 text-center">
          <h2 className="text-[28px] sm:text-4xl font-bold text-zono-ink tracking-tight leading-tight">
            A private space
            <br className="sm:hidden" /> just for two
          </h2>
          <p className="text-sm sm:text-base text-zono-muted mt-3 leading-relaxed max-w-md mx-auto">
            Chat, share notes, photos and more with your special one — safely and privately.
          </p>
        </section>

        {/* Clean Minimal Features Section (No Boxed Cards or Clutter) */}
        <section id="features" className="w-full max-w-xl lg:max-w-4xl mx-auto px-5 sm:px-6 pb-10 sm:pb-14">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-8">
            {features.map((feat) => {
              const Icon = feat.icon;
              return (
                <div key={feat.title} className="flex items-start lg:flex-col gap-4 lg:gap-3">
                  <div className="w-11 h-11 rounded-xl bg-[#DCF3E3] dark:bg-[#0B4D3B] text-[#073D2E] dark:text-[#00D563] flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5 stroke-[1.9]" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-bold text-zono-ink leading-snug">
                      {feat.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-zono-muted mt-0.5 leading-relaxed">
                      {feat.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Realistic Smartphone Chat Preview */}
        <section className="w-full max-w-xl mx-auto px-3 sm:px-6 pt-2 flex-1 flex items-end justify-center overflow-hidden">
          <div className="w-full rounded-t-[150px] sm:rounded-t-[190px] bg-[#DCF3E3]/75 dark:bg-[#073D2E]/55 pt-8 sm:pt-10 px-6 sm:px-12 flex justify-center overflow-hidden">
            <div className="w-full max-w-[295px] sm:max-w-[320px] bg-[#062B22] rounded-t-[34px] border-t-[6px] border-x-[6px] border-[#101820] shadow-xl -rotate-2 translate-y-2 overflow-hidden">
              {/* Mock Phone Status Bar */}
              <div className="bg-[#073D2E] px-5 pt-2.5 pb-1.5 flex items-center justify-between text-[10px] font-semibold text-white/90">
                <span>8:29</span>
                <div className="w-16 h-3.5 rounded-full bg-[#101820]" aria-hidden="true" />
                <div className="flex items-center gap-1">
                  <span className="inline-block w-3 h-2 border border-white/80 rounded-[2px]" />
                </div>
              </div>

              {/* Deep Forest Green Chat Header */}
              <div className="bg-[#073D2E] px-3 py-2.5 flex items-center justify-between gap-2 text-white border-b border-white/10">
                <div className="flex items-center gap-2 min-w-0">
                  <ArrowLeft className="w-4 h-4 text-white/90 shrink-0" />
                  <div className="w-7 h-7 rounded-full bg-[#00D563]/20 border border-[#00D563]/50 flex items-center justify-center text-[11px] font-bold text-[#DCF3E3] shrink-0">
                    M
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate leading-tight">My Love ❤️</div>
                    <div className="text-[10px] text-[#00D563] flex items-center gap-1 font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#00D563] inline-block" />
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

              {/* Sample Dark-Green WhatsApp-Style Chat Stream */}
              <div className="bg-[#062B22] px-3.5 pt-5 pb-9 space-y-3">
                <div className="flex justify-start">
                  <div className="max-w-[82%] bg-[#0D4A3A] text-white px-3 py-2 rounded-2xl rounded-tl-sm shadow-sm">
                    <div className="flex items-end gap-2">
                      <span className="text-xs sm:text-[13px]">Heyy ❤️</span>
                      <span className="text-[9px] text-white/70 flex items-center gap-0.5 shrink-0">
                        8:20 PM
                        <CheckCheck className="w-3 h-3 text-[#34B7F1]" />
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <div className="max-w-[84%] bg-[#DCF3E3] text-[#101820] px-3 py-2 rounded-2xl rounded-tr-sm shadow-sm">
                    <div className="flex items-end gap-2">
                      <span className="text-xs sm:text-[13px] font-medium">Miss you... 💕</span>
                      <span className="text-[9px] text-[#4C5C55] flex items-center gap-0.5 shrink-0">
                        8:21 PM
                        <CheckCheck className="w-3 h-3 text-[#34B7F1]" />
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Deep Forest Green Footer */}
        <footer className="w-full bg-[#073D2E] text-white py-10 sm:py-12 px-4 sm:px-6 safe-bottom">
          <div className="max-w-4xl mx-auto flex flex-col items-center text-center">
            <Logo size="md" href="/" textClassName="!text-white" />

            <p className="text-xs sm:text-sm text-white/90 mt-2.5 flex items-center justify-center gap-1.5">
              <span>Your private space for two.</span>
              <Heart className="w-3.5 h-3.5 text-white/85" />
            </p>

            <LandingFooterLinks />
          </div>
        </footer>
      </div>
    </LandingProvider>
  );
}
