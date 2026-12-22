import type { ReactNode } from 'react';

interface PhoneShellProps {
  header: ReactNode;
  navigation: ReactNode;
  /** The active tab; scrolls inside the frame. */
  children: ReactNode;
}

/** The fixed 390x844 phone frame: banner, header, scrolling content and bottom navigation. */
export default function PhoneShell({ header, navigation, children }: PhoneShellProps) {
  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-zinc-300 dark:bg-black">
      <div
        className={
          'font-sans w-[390px] h-[844px] shadow-lg grid overflow-hidden bg-of-canvas text-of-ink dark:bg-of-canvas-dark dark:text-of-ink-dark'
        }
        style={{
          borderRadius: '1.5rem',
          boxShadow: '0 0 0 1px #222',
          display: 'grid',
          gridTemplateRows: '20px 40px 1fr 64px',
          gridTemplateAreas: `
            "banner"
            "header"
            "content"
            "navigation"
          `,
        }}
      >
        {/* Spacer Banner - Row 1: Fixed height */}
        <div
          className="bg-of-banner dark:bg-of-banner-dark flex items-center justify-center"
          style={{ gridArea: 'banner' }}
        ></div>

        {/* App Bar - Row 2: Fixed height */}
        <div style={{ gridArea: 'header', height: '40px' }}>{header}</div>

        {/* Main Content Area - Row 3: Fixed height, scrollable */}
        <div style={{ gridArea: 'content', position: 'relative', minHeight: 0, zIndex: 1 }}>
          <main className="no-scrollbar overflow-y-auto absolute inset-0 h-full w-full z-[1]">
            {children}
          </main>
        </div>

        {/* Bottom Navigation - Row 4: Fixed height, anchored to bottom */}
        <div style={{ gridArea: 'navigation', height: '64px', zIndex: 2 }}>{navigation}</div>
      </div>
    </div>
  );
}
