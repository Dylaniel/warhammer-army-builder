import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import '../styles/globals.css';
import { ThemeProvider } from '../components/ThemeContext';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'OpenForge — Warhammer Army Builder',
  description: 'OpenForge: Build, manage, and battle-plan your Warhammer 40,000 armies.',
};

// Runs before the first paint, so `dark:` variants are right from the first frame instead of
// after `ThemeProvider`'s effect. It only READS the `theme` key (`ThemeContext` is its one writer)
// and sets the same class the provider sets later. Blocked storage throws on access, so the dark
// default is used then, as in the provider.
const THEME_INIT_SCRIPT = `try{var t=localStorage.getItem('theme');var c=document.documentElement.classList;c.remove('light','dark');c.add(t==='light'?'light':'dark')}catch(e){var c=document.documentElement.classList;c.remove('light','dark');c.add('dark')}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The script changes <html>'s class before React hydrates it, so the server's markup differs.
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className={inter.className}>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
